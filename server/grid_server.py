"""
Island grid optimizer service for the MSM tracker (msm/ -> "Island grid").

Runs the MSM OIG solver (https://github.com/MysticFuego/MSM-OIG) behind a
small JSON API. A solve takes minutes, so it runs as a job: the page starts
one, polls its log and gets the layout when it is done. One island is solved
at a time (the solver already keeps every core busy); the rest wait in line.

    GET    /api/grid/info                masks, cores, queue
    POST   /api/grid/jobs                {"island", "settings", "options"} -> {"id"}
    GET    /api/grid/jobs/<id>?since=N   state, log lines from N on, layout when done
    DELETE /api/grid/jobs/<id>           stop it, or take it out of the line

Without Docker:  double-click server/start-solver.cmd (Windows), or
                 python server/grid_server.py
Environment: OIG_PATH (defaults to server/oig with islands.json, CSVs and msm),
GRID_PORT (8000), GRID_ORIGINS (other sites whose pages may call it, comma
separated; "null" = pages opened from a file), GRID_WORKERS (solver workers,
default automatic), GRID_MAX_SECONDS (a job is stopped after this, 3600).
"""

from __future__ import annotations

import io
import json
import os
import re
import secrets
import signal
import sys
import threading
import time
import traceback
import warnings
from collections import deque
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

OIG = Path(os.environ.get("OIG_PATH", Path(__file__).resolve().parent / "oig")).resolve()
sys.path.insert(0, str(OIG))
import msm as oig  # noqa: E402  (the MSM OIG package)
from msm import solver as oig_solver  # noqa: E402
from msm.grid import load_grid  # noqa: E402

HOST = os.environ.get("GRID_HOST", "0.0.0.0")
PORT = int(os.environ.get("GRID_PORT", "8000"))
ORIGINS = {o.strip().rstrip("/") for o in os.environ.get("GRID_ORIGINS", "https://mysticfuego.github.io").split(",")
           if o.strip()}
WORKERS = int(os.environ["GRID_WORKERS"]) if os.environ.get("GRID_WORKERS", "").strip() else None
MAX_SECONDS = float(os.environ.get("GRID_MAX_SECONDS") or 3600)
PREFIX = "/api/grid"
MAX_WAITING = 10          # jobs in line, not counting the running one
KEEP_SECONDS = 6 * 3600   # finished jobs are forgotten after this ...
KEEP_JOBS = 40            # ... or when there are more than this many
MAX_BODY = 256 * 1024
ISLANDS = json.loads((OIG / "islands.json").read_text(encoding="utf8"))
MASKS = {p.stem: p for p in sorted(OIG.glob("*.csv"))}


class BadRequest(ValueError):
    pass


# --------------------------------------------------------------------------- #
# jobs
# --------------------------------------------------------------------------- #
class Job:
    def __init__(self, island: str, settings: dict, options: dict, mask: str):
        self.id = secrets.token_urlsafe(9)
        self.island, self.settings, self.options, self.mask = island, settings, options, mask
        self.state = "queued"  # queued | running | done | failed | stopped
        self.log: list[list] = []  # [seconds since start, message]
        self.partial = ""
        self.created, self.started, self.finished = time.time(), None, None
        self.error = None
        self.result = None
        self.timed_out = False

    def note(self, line: str):
        line = line.rstrip()
        m = re.match(r"\[\d\d:\d\d:\d\d\] ", line)
        if m:  # the solver's own "[12:00:00] Plant: ..." prefix
            line = line[m.end():]
            if line.startswith(self.island + ": "):
                line = line[len(self.island) + 2:]
        if line.strip():
            self.log.append([round(time.time() - (self.started or self.created), 1), line])

    def view(self, since: int = 0, with_result: bool = True) -> dict:
        out = {"id": self.id, "island": self.island, "state": self.state, "error": self.error,
               "log": self.log[since:], "next": len(self.log),
               "elapsed": round((self.finished or time.time()) - self.started, 1) if self.started else 0,
               "position": waiting.index(self) + 1 if self in waiting else 0}
        if with_result and self.result is not None:
            out["result"] = self.result
        return out


lock = threading.Condition()
jobs: dict[str, Job] = {}
waiting: deque[Job] = deque()
current: Job | None = None


class Tee(io.TextIOBase):
    """Stdout that also copies the solver's log lines into the running job."""

    def __init__(self, real):
        self.real, self.job, self.guard = real, None, threading.Lock()

    def write(self, s):
        self.real.write(s)
        job = self.job
        if job is not None:
            with self.guard:
                *lines, job.partial = (job.partial + s).split("\n")
                for line in lines:
                    job.note(line)
        return len(s)

    def flush(self):
        self.real.flush()


tee = Tee(sys.stdout)
sys.stdout = tee


def say(message: str):
    """Server messages: to the real stdout, never into a job's log."""
    tee.real.write(f"[grid] {message}\n")
    tee.real.flush()


def worker():
    global current
    while True:
        with lock:
            while not waiting:
                lock.wait()
            job = waiting.popleft()
            current, job.state, job.started = job, "running", time.time()
        try:
            run(job)
        finally:
            with lock:
                current, job.finished = None, time.time()
                prune()


def run(job: Job):
    oig_solver._reset_cancel()
    tee.job = job
    try:
        island = oig.Island.from_dict(job.island, job.settings)
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            layout = oig.solve(island, log=True, workers=WORKERS, **job.options)
        for w in caught:
            job.note(f"Note: {w.message}")
        island.csv = job.mask + ".csv"  # the report shows the shape's name, not the server's path
        job.result, job.state = to_json(layout, job.mask), "done"
    except oig_solver.Cancelled:
        job.state = "stopped"
        job.error = (f"Stopped after the server's limit of {MAX_SECONDS:.0f}s." if job.timed_out
                     else "Stopped.")
    except (ValueError, RuntimeError) as exc:
        job.state, job.error = "failed", str(exc)
    except Exception as exc:  # a solver bug: report it, keep serving
        traceback.print_exc()
        job.state, job.error = "failed", f"{type(exc).__name__}: {exc}"
    finally:
        if job.partial:
            job.note(job.partial)
            job.partial = ""
        tee.job = None
        say(f"{job.island}: {job.state}")


def watchdog():
    """Stops a job that runs longer than MAX_SECONDS."""
    while True:
        time.sleep(5)
        with lock:
            if current and current.started and time.time() - current.started > MAX_SECONDS:
                current.timed_out = True
                oig_solver.cancel()


def prune():
    done = sorted((j for j in jobs.values() if j.finished), key=lambda j: j.finished)
    now = time.time()
    for i, j in enumerate(done):
        if now - j.finished > KEEP_SECONDS or i < len(done) - KEEP_JOBS:
            del jobs[j.id]


def stop(job: Job):
    with lock:
        if job in waiting:
            waiting.remove(job)
            job.state, job.error, job.finished = "stopped", "Taken out of the line.", time.time()
        elif job is current:
            oig_solver.cancel()


# --------------------------------------------------------------------------- #
# requests
# --------------------------------------------------------------------------- #
def prepare(body) -> Job:
    """A job from the page's request, with its settings checked now (clear errors before waiting in line)."""
    if not isinstance(body, dict):
        raise BadRequest("Send a JSON object.")
    name, settings, options = body.get("island"), body.get("settings"), body.get("options") or {}
    if not isinstance(name, str) or not 0 < len(name.strip()) <= 40:
        raise BadRequest("Give the island a name (up to 40 characters).")
    name = name.strip()
    if not isinstance(settings, dict) or not isinstance(options, dict):
        raise BadRequest("settings and options must be objects.")
    settings = dict(settings)
    mask = ISLANDS.get(name)
    if mask is None:
        raise BadRequest("Unknown island.")
    if str(settings.pop("csv", mask)).removesuffix(".csv") != mask:
        raise BadRequest("Island grid changed. Refresh the tracker.")
    if mask not in MASKS:
        raise BadRequest(f"Unknown island shape {mask!r}. Shapes: {', '.join(MASKS)}.")
    settings.pop("excel", None)
    settings["csv"] = str(MASKS[mask])
    if "back" in settings and "back" not in oig.Island.__dataclass_fields__:
        # an older MSM OIG: fine while the page asks for its default (4x4s at the back)
        if sorted(settings["back"] or []) not in ([], [4]):
            raise BadRequest("This server's MSM OIG is too old to move other sizes to the back."
                             " Rebuild the grid service with the current solver.")
        del settings["back"]

    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        island = oig.Island.from_dict(name, settings)
        grid = load_grid(island.csv)
        kinds = island.kinds(int(grid.sum()))
        oig_solver._check_locks(name, grid, kinds, island.locks(kinds))
    # On asymmetric islands the strongest symmetry can run across the screen.
    opts = solve_options(options)
    opts["orientation"] = "anti" if mask in {"Original", "Dotless", "Haven"} else "main"
    return Job(name, settings, opts, mask)


def solve_options(o: dict) -> dict:
    def seconds(key, default, low, high):
        v = o.get(key, default)
        if v is None:
            return None
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not low <= v <= high:
            raise BadRequest(f"{key} must be a number of seconds from {low} to {high:.0f}.")
        return float(v)

    gap = o.get("trio_gap", 1)
    if isinstance(gap, bool) or not isinstance(gap, int) or not 0 <= gap <= 5:
        raise BadRequest("trio_gap must be a whole number from 0 to 5.")
    return dict(time_limit=seconds("time_limit", None, 5, MAX_SECONDS),
                arrange_time_limit=seconds("arrange_time_limit", 160, 5, MAX_SECONDS) or 160,
                symmetry=bool(o.get("symmetry", True)), trio_gap=gap)


def mask_rows(path: Path) -> list[str]:
    return ["".join("." if v else "#" for v in row) for row in load_grid(str(path)).tolist()]


def number(x):
    if x is None:
        return None
    x = float(x)
    return int(x) if x.is_integer() else x


def to_json(layout, mask: str) -> dict:
    """Everything the page draws: the mask, every piece, the mirror axis and the numbers."""
    isl, grid = layout.island, layout.grid
    try:
        rows = [[str(k), str(v)] for k, v in oig.output._summary_rows(layout)]
    except Exception:  # an older or newer solver without it
        rows = []
    return {
        "island": isl.name, "mask": mask, "grid": mask_rows(Path(MASKS[mask])),
        "mode": "income" if isl.income_mode else "fill", "fill_size": isl.fill,
        "axis": {"kind": layout.axis.kind, "c": int(layout.axis.c),
                 "matched": int(layout.axis.matched), "total": int(layout.axis.total)},
        "top": [int(v) for v in layout.height.top_cell(grid)],
        "up": [float(v) for v in layout.height.up_vector()],
        "kinds": [{"name": k.name, "group": k.group, "size": k.size, "count": k.count,
                   "income": number(k.income), "beds": k.beds} for k in layout.kinds],
        "placements": [{"x": int(p.x), "y": int(p.y), "s": int(p.s), "kind": p.kind, "group": p.group,
                        "locked": bool(p.locked), "trio": int(p.trio)} for p in layout.placements],
        "income": number(layout.income), "income_bound": number(layout.income_bound),
        "fill": layout.fill, "fill_bound": layout.fill_bound,
        "packing_optimal": layout.packing_optimal,
        "mirrored": layout.mirrored, "same_type": layout.same_type,
        "mirrored_bound": layout.mirrored_bound, "symmetry_optimal": layout.symmetry_optimal,
        "structures_total": layout.structures_total,
        "arrange_gap": layout.arrange_gap,
        "trios": {str(s): list(v) for s, v in layout.trios.items()}, "trio_gap": layout.trio_gap,
        "beds": isl.beds, "beds_used": layout.beds_used, "mix": layout.mix,
        "free_cells": int(layout.free_cells),
        "seconds": {k: round(v, 1) for k, v in layout.seconds.items()},
        "summary": rows,
    }


class Handler(BaseHTTPRequestHandler):
    server_version = "MSMGrid/1"

    # ---- plumbing ----------------------------------------------------------- #
    def cors(self):
        origin = self.headers.get("Origin")
        if origin and (origin.rstrip("/") in ORIGINS or "*" in ORIGINS):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")

    def reply(self, status, body=None, *, raw: bytes | None = None, kind="application/json", extra=()):
        data = raw if raw is not None else json.dumps(body, separators=(",", ":")).encode()
        self.send_response(status)
        self.cors()
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        for k, v in extra:
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def fail(self, status, message):
        self.reply(status, {"error": message})

    def route(self):
        parts = urlsplit(self.path)
        path = parts.path.rstrip("/")
        if not (path == PREFIX or path.startswith(PREFIX + "/")):
            return None, None, parts
        rest = path[len(PREFIX):].strip("/").split("/") if path != PREFIX else []
        return rest, parse_qs(parts.query), parts

    def job(self, rest):
        with lock:
            return jobs.get(rest[1]) if len(rest) >= 2 else None

    def log_message(self, fmt, *args):
        if self.command == "GET" and args and str(args[1]).startswith("2"):
            return  # polling: keep the log readable
        say(f"{self.address_string()} {fmt % args}")

    # ---- methods ------------------------------------------------------------ #
    def do_OPTIONS(self):
        self.send_response(HTTPStatus.NO_CONTENT)
        self.cors()
        self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Max-Age", "600")
        if self.headers.get("Access-Control-Request-Private-Network"):
            self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        rest, query, _ = self.route()
        if rest is None:
            return self.fail(404, "Not found.")
        if rest in ([], ["info"]):
            with lock:
                queue = len(waiting) + (current is not None)
            return self.reply(200, {
                "ok": True, "masks": {name: mask_rows(p) for name, p in MASKS.items()},
                "cores": oig_solver.physical_cores(), "workers": WORKERS or oig_solver.auto_workers(),
                "max_seconds": MAX_SECONDS, "queue": queue})
        if rest[0] != "jobs" or len(rest) != 2:
            return self.fail(404, "Not found.")
        job = self.job(rest)
        if job is None:
            return self.fail(404, "That job is gone (the server keeps finished jobs for a few hours).")
        try:
            since = max(0, int(query.get("since", ["0"])[0]))
        except ValueError:
            since = 0
        with lock:
            view = job.view(since, query.get("result", ["1"])[0] != "0")
        return self.reply(200, view)

    def do_HEAD(self):
        self.do_GET()

    def body(self):
        """The request's JSON, or None after replying with the problem."""
        if not self.headers.get("Content-Type", "").startswith("application/json"):
            return self.fail(415, "Send JSON (Content-Type: application/json).")
        try:
            size = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            size = -1
        if not 0 < size <= MAX_BODY:
            return self.fail(413, "Request too large.")
        try:
            data = json.loads(self.rfile.read(size))
        except (json.JSONDecodeError, UnicodeDecodeError):
            return self.fail(400, "That isn't valid JSON.")
        return data if data is not None else self.fail(400, "Send a JSON object.")

    def do_POST(self):
        rest, _, _ = self.route()
        if rest != ["jobs"]:
            return self.fail(404, "Not found.")
        body = self.body()
        if body is None:
            return None
        try:
            job = prepare(body)
        except (BadRequest, ValueError) as exc:
            return self.fail(400, str(exc))
        except (TypeError, AttributeError, KeyError, IndexError) as exc:
            return self.fail(400, f"These settings don't fit the solver: {exc}")
        with lock:
            full = len(waiting) >= MAX_WAITING
            if not full:
                jobs[job.id] = job
                waiting.append(job)
                lock.notify_all()
                view = job.view()
        if full:
            return self.fail(503, f"{MAX_WAITING} islands are already waiting; try again later.")
        say(f"{job.island}: queued ({view['position'] or 'next'} in line)")
        return self.reply(202, view)

    def do_DELETE(self):
        rest, _, _ = self.route()
        job = self.job(rest) if rest else None
        if not rest or rest[0] != "jobs" or len(rest) != 2 or job is None:
            return self.fail(404, "That job is gone.")
        stop(job)
        with lock:
            view = job.view(with_result=False)
        return self.reply(200, view)


def main():
    if not MASKS:
        sys.exit(f"No island CSVs in {OIG}; set OIG_PATH to the MSM OIG folder.")
    threading.Thread(target=worker, daemon=True, name="grid-worker").start()
    threading.Thread(target=watchdog, daemon=True, name="grid-watchdog").start()
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    server.daemon_threads = True
    signal.signal(signal.SIGTERM, lambda *_: (oig_solver.cancel(), sys.exit(0)))
    say(f"MSM OIG from {OIG}; shapes {', '.join(MASKS)}; listening on {HOST}:{PORT}{PREFIX};"
        f" other sites allowed: {', '.join(sorted(ORIGINS)) or 'none'}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        oig_solver.cancel()
        server.server_close()


if __name__ == "__main__":
    main()
