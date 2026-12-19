// Optional Dropbox sync, the way ribbons.guide does it: each visitor links their own
// Dropbox, and the save lives in this app's folder there (Dropbox/Apps/<app name>/
// msm-save.json). The site has no accounts and stores nothing: the browser talks to
// Dropbox directly, signing in with OAuth PKCE, so no secret is needed.
// Paste the App key from the Dropbox App Console here. It is public, unlike the App secret.
const dropboxAppKey = "970yhefvkdbzipo";
const cloudStoreKey = "msm.dropbox.v1";
const cloudFile = "/msm-save.json";
const cloudRedirect = new URL("./", location.href).href;
// refresh/access/expires: tokens. name: Dropbox account name. rev: the Dropbox revision
// last synced. base: that save, so either side's later changes can be told apart and merged.
let cloud = {};
try {
  cloud = JSON.parse(localStorage.getItem(cloudStoreKey)) || {};
} catch {}
let cloudBusy = false,
  cloudAgain = false,
  cloudQuiet = false,
  cloudTimer = 0,
  cloudChecked = 0,
  cloudState = "",
  cloudError = "";
const cloudOn = () =>
  !!dropboxAppKey && location.protocol !== "file:" && !!cloud.refresh;
function keepCloud() {
  localStorage.setItem(cloudStoreKey, JSON.stringify(cloud));
}

// Same data, same text: key order doesn't matter.
function canon(v) {
  if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
  if (v && typeof v === "object")
    return (
      "{" +
      Object.keys(v)
        .filter((k) => v[k] !== undefined)
        .sort()
        .map((k) => JSON.stringify(k) + ":" + canon(v[k]))
        .join(",") +
      "}"
    );
  return JSON.stringify(v);
}
const b64url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
const randomKey = () => b64url(crypto.getRandomValues(new Uint8Array(32)));
const failure = (message, extra) => Object.assign(Error(message), extra);

async function cloudConnect() {
  const verifier = randomKey(),
    key = randomKey();
  sessionStorage.setItem(
    cloudStoreKey + ".pkce",
    JSON.stringify({ verifier, key }),
  );
  const challenge = b64url(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  );
  location.assign(
    "https://www.dropbox.com/oauth2/authorize?" +
      new URLSearchParams({
        client_id: dropboxAppKey,
        response_type: "code",
        token_access_type: "offline",
        code_challenge: challenge,
        code_challenge_method: "S256",
        redirect_uri: cloudRedirect,
        state: key,
      }),
  );
}
// Dropbox sends the visitor back here with ?code= (or ?error=) after they choose.
async function cloudFinish(params) {
  const pkce = JSON.parse(
    sessionStorage.getItem(cloudStoreKey + ".pkce") || "null",
  );
  sessionStorage.removeItem(cloudStoreKey + ".pkce");
  history.replaceState(null, "", cloudRedirect);
  if (params.has("error")) {
    notice(
      params.get("error") === "access_denied"
        ? "Dropbox wasn't connected."
        : "Dropbox couldn't connect. " +
            (params.get("error_description") || params.get("error")),
    );
    return false;
  }
  if (!pkce || params.get("state") !== pkce.key) {
    notice("That Dropbox sign-in expired. Choose Connect Dropbox again.");
    return false;
  }
  const t = await tokenRequest({
    grant_type: "authorization_code",
    code: params.get("code"),
    code_verifier: pkce.verifier,
    redirect_uri: cloudRedirect,
  });
  cloud = { refresh: t.refresh_token };
  setAccess(t);
  try {
    const me = await dropbox("users/get_current_account");
    cloud.name = (await me.json()).name.display_name;
    keepCloud();
  } catch {}
  notice("Connected to Dropbox.");
  return true;
}
async function tokenRequest(fields) {
  const res = await fetch("https://api.dropboxapi.com/oauth2/token", {
    method: "POST",
    body: new URLSearchParams({ ...fields, client_id: dropboxAppKey }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    throw failure(
      data.error_description || data.error || "Error " + res.status,
      {
        revoked: data.error === "invalid_grant",
      },
    );
  return data;
}
function setAccess(t) {
  cloud.access = t.access_token;
  cloud.expires = Date.now() + (t.expires_in - 120) * 1000;
  keepCloud();
}
async function accessToken(force) {
  if (!force && cloud.access && Date.now() < cloud.expires) return cloud.access;
  try {
    setAccess(
      await tokenRequest({
        grant_type: "refresh_token",
        refresh_token: cloud.refresh,
      }),
    );
  } catch (e) {
    if (e.revoked)
      cloudForget(
        "Dropbox signed this tracker out. Connect Dropbox again to keep syncing.",
      );
    throw e;
  }
  return cloud.access;
}
// One Dropbox API call. RPC calls send JSON; content calls send the argument in a header.
async function dropbox(path, { arg, body, content, keepalive } = {}) {
  for (let retry = 0; ; retry++) {
    const headers = { Authorization: "Bearer " + (await accessToken(retry)) };
    let data;
    if (content) {
      headers["Dropbox-API-Arg"] = JSON.stringify(arg);
      if (body !== undefined) {
        headers["Content-Type"] = "application/octet-stream";
        data = body;
      }
    } else if (arg !== undefined) {
      headers["Content-Type"] = "application/json";
      data = JSON.stringify(arg);
    }
    const res = await fetch(
      (content
        ? "https://content.dropboxapi.com/2/"
        : "https://api.dropboxapi.com/2/") + path,
      { method: "POST", headers, body: data, keepalive },
    );
    if (res.status === 401 && !retry) continue;
    if (res.ok) return res;
    const error = await res.json().catch(() => null);
    throw failure(
      res.status === 429
        ? "Dropbox is busy. Try again in a minute"
        : error?.error_summary || "Dropbox error " + res.status,
      { summary: error?.error_summary || "" },
    );
  }
}
async function cloudMeta() {
  try {
    const res = await dropbox("files/get_metadata", {
      arg: { path: cloudFile },
    });
    return await res.json();
  } catch (e) {
    if (e.summary?.startsWith("path/not_found")) return null;
    throw e;
  }
}
async function cloudDownload(meta) {
  const res = await dropbox("files/download", {
    arg: { path: cloudFile },
    content: true,
  });
  const result = JSON.parse(res.headers.get("Dropbox-API-Result") || "null");
  return {
    text: await res.text(),
    rev: result?.rev || meta.rev,
    modified: result?.server_modified || meta.server_modified,
  };
}
// Upload this browser's save over the Dropbox revision it was based on. If another
// device saved first, Dropbox refuses, and the next round merges both.
async function cloudPush(rev, keepalive) {
  const snapshot = state;
  try {
    const res = await dropbox("files/upload", {
      content: true,
      keepalive,
      body: JSON.stringify(snapshot, null, 2),
      arg: {
        path: cloudFile,
        mode: rev ? { ".tag": "update", update: rev } : { ".tag": "add" },
        autorename: false,
        mute: true,
      },
    });
    cloud.rev = (await res.json()).rev;
  } catch (e) {
    if (!e.summary?.startsWith("path/conflict")) throw e;
    cloudAgain = true;
    return false;
  }
  cloud.base = canon(snapshot);
  cloud.at = Date.now();
  keepCloud();
  return true;
}
function cloudAdopt(rev, save) {
  cloud.rev = rev;
  cloud.base = canon(save);
  cloud.at = Date.now();
  keepCloud();
}
function cloudApply(save, rev, message) {
  cloudAdopt(rev, save);
  cloudQuiet = true;
  update(save, message);
  cloudQuiet = false;
}
const isBlank = (s) => !Object.keys(s.progress).length && !s.plan;

// Three-way merge against the last synced save: each entry takes the side that changed it.
// Returns null when both sides changed the same entry in different ways.
function cloudMerge(base, mine, theirs) {
  const pick = (b, m, t) => {
    const cb = canon(b),
      cm = canon(m),
      ct = canon(t);
    return cm === cb ? [t] : ct === cb || cm === ct ? [m] : null;
  };
  const progress = {};
  for (const k of new Set(
    [base.progress, mine.progress, theirs.progress].flatMap(Object.keys),
  )) {
    const v = pick(base.progress[k], mine.progress[k], theirs.progress[k]);
    if (!v) return null;
    if (v[0] !== undefined) progress[k] = v[0];
  }
  const out = { ...theirs, progress };
  for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
    if (k === "progress" || k === "availability") continue;
    const v = pick(base[k], mine[k], theirs[k]);
    if (!v) return null;
    if (v[0] === undefined) delete out[k];
    else out[k] = v[0];
  }
  // The wiki availability check is a cache: keep the newest one.
  const checks = [mine.availability, theirs.availability].filter(Boolean);
  checks.sort((a, b) => Date.parse(b.checked) - Date.parse(a.checked));
  if (checks.length) out.availability = checks[0];
  else delete out.availability;
  try {
    return validate(out);
  } catch {
    return null;
  }
}

async function cloudRound() {
  const mine = canon(state);
  const meta = await cloudMeta();
  if (!meta || meta.rev === cloud.rev) {
    if (!meta || mine !== cloud.base) {
      if (await cloudPush(meta?.rev)) notice("Synced with Dropbox");
    }
    return;
  }
  const remote = await cloudDownload(meta);
  let save;
  try {
    save = validate(JSON.parse(remote.text));
  } catch (e) {
    if (
      confirm(
        "The save in your Dropbox can't be read (" +
          e.message +
          "). Replace it with this device's progress?",
      )
    ) {
      if (await cloudPush(remote.rev)) notice("Synced with Dropbox");
    } else cloudPause();
    return;
  }
  const theirs = canon(save);
  if (theirs === mine) return cloudAdopt(remote.rev, save);
  // Unchanged here since the last sync, or a fresh device connecting for the first time.
  if (mine === cloud.base || (!cloud.base && isBlank(state)))
    return cloudApply(save, remote.rev, "Loaded your newer save from Dropbox.");
  const merged = cloud.base && cloudMerge(JSON.parse(cloud.base), state, save);
  if (merged) {
    if (canon(merged) === theirs)
      return cloudApply(
        save,
        remote.rev,
        "Loaded your newer save from Dropbox.",
      );
    cloudAdopt(remote.rev, save);
    cloudQuiet = true;
    update(merged, "Combined this device's changes with your Dropbox save.");
    cloudQuiet = false;
    await cloudPush(remote.rev);
    return;
  }
  const choice = await cloudChoose(save, remote);
  if (choice === "cloud")
    return cloudApply(save, remote.rev, "Loaded your Dropbox save.");
  if (choice === "local") {
    if (await cloudPush(remote.rev))
      notice("Saved this device's progress to Dropbox.");
    return;
  }
  cloudPause();
}
function cloudPause() {
  cloudState = "conflict";
  notice(
    "Dropbox sync is paused. Open Manage save and choose Sync now to pick a save.",
  );
}
const cloudWhen = (t) =>
  new Date(t).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
function cloudChoose(save, remote) {
  const owned = (s) => {
    const [n, total] = calculate(
      s.progress,
      s.availability?.events || catalog.events,
    ).totals.Owned;
    return n.toLocaleString() + " of " + total.toLocaleString() + " owned";
  };
  let differences = +(canon(state.plan) !== canon(save.plan));
  for (const k of new Set([
    ...Object.keys(state.progress),
    ...Object.keys(save.progress),
  ]))
    differences += canon(state.progress[k]) !== canon(save.progress[k]);
  $("conflictWhy").textContent =
    (cloud.base
      ? "This device and your Dropbox both changed the same things since they last synced. "
      : "This device and your Dropbox both have progress saved. ") +
    "They differ in " +
    differences +
    (differences === 1 ? " entry." : " entries.");
  $("conflictLocal").textContent =
    owned(state) +
    (cloud.edited ? " · changed " + cloudWhen(cloud.edited) : "");
  $("conflictCloud").textContent =
    owned(save) + " · saved " + cloudWhen(remote.modified);
  const dialog = $("conflict");
  dialog.returnValue = "";
  dialog.showModal();
  return new Promise((done) =>
    dialog.addEventListener("close", () => done(dialog.returnValue), {
      once: true,
    }),
  );
}

async function cloudRun(task) {
  if (cloudBusy) {
    cloudAgain = true;
    return;
  }
  cloudBusy = true;
  clearTimeout(cloudTimer);
  cloudTimer = 0;
  cloudChecked = Date.now();
  cloudState = "syncing";
  renderCloud();
  try {
    await task();
    if (cloudState === "syncing") cloudState = cloudTimer ? "pending" : "";
  } catch (e) {
    if (cloud.refresh) {
      cloudState = "error";
      cloudError =
        e instanceof TypeError ? "Couldn't reach Dropbox" : e.message;
      notice(
        "Dropbox sync failed: " +
          cloudError +
          ". Your progress is still saved in this browser.",
      );
    }
  }
  cloudBusy = false;
  renderCloud();
  const again = cloudAgain && cloudState !== "conflict";
  cloudAgain = false;
  if (again) cloudSync();
}
function cloudSync(manual) {
  if (!cloudOn() || (cloudState === "conflict" && manual !== true)) return;
  return cloudRun(cloudRound);
}
// Called by update() after every saved change: send it to Dropbox a moment later.
function cloudChanged() {
  if (!cloudOn() || cloudQuiet) return;
  cloud.edited = Date.now();
  keepCloud();
  if (cloudState === "conflict") return;
  clearTimeout(cloudTimer);
  cloudTimer = setTimeout(cloudSync, 2000);
  if (!cloudBusy) cloudState = "pending";
  renderCloud();
}
function cloudForget(message) {
  localStorage.removeItem(cloudStoreKey);
  cloud = {};
  cloudState = "";
  clearTimeout(cloudTimer);
  renderCloud();
  notice(message);
}
async function cloudDisconnect() {
  if (
    !confirm(
      "Stop syncing this device with Dropbox? Your progress stays here and in Dropbox.",
    )
  )
    return;
  try {
    await dropbox("auth/token/revoke");
  } catch {}
  cloudForget("Dropbox disconnected on this device.");
}
function ago(t) {
  const minutes = Math.round((Date.now() - t) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return minutes + " min ago";
  return cloudWhen(t);
}
function renderCloud() {
  const on = cloudOn();
  $("cloud").hidden = !dropboxAppKey || location.protocol === "file:";
  $("cloudConnect").hidden = on;
  $("cloudSync").hidden = $("cloudDisconnect").hidden = !on;
  $("cloudSync").disabled = cloudBusy;
  const status = !on
    ? "Sync your progress across devices with your own Dropbox."
    : {
        syncing: "Syncing…",
        pending: "Saving to Dropbox…",
        error: "Not synced: " + cloudError,
        conflict: "Paused: choose which save to keep",
      }[cloudState] || (cloud.at ? "Synced " + ago(cloud.at) : "Connected");
  $("cloudStatus").innerHTML =
    "<b>Dropbox" +
    (on && cloud.name ? " · " + esc(cloud.name) : "") +
    "</b>" +
    esc(status);
}
async function cloudStart() {
  $("cloudConnect").onclick = cloudConnect;
  $("cloudSync").onclick = () => {
    if (cloudState === "conflict") cloudState = "";
    cloudSync(true);
  };
  $("cloudDisconnect").onclick = cloudDisconnect;
  $("saves").addEventListener("toggle", renderCloud);
  renderCloud();
  if (!dropboxAppKey || location.protocol === "file:") return;
  addEventListener("online", () => cloudSync());
  document.addEventListener("visibilitychange", () => {
    if (!cloudOn()) return;
    // Leaving the page: send a waiting change now, in one request that outlives the page.
    if (document.hidden) {
      if (cloudTimer && !cloudBusy && Date.now() < cloud.expires)
        cloudRun(() => cloudPush(cloud.rev, true));
    } else if (Date.now() - cloudChecked > 15000) cloudSync();
  });
  const params = new URLSearchParams(location.search);
  if (params.has("code") || params.has("error"))
    try {
      if (!(await cloudFinish(params))) return renderCloud();
    } catch (e) {
      cloud = {};
      localStorage.removeItem(cloudStoreKey);
      notice(
        "Dropbox couldn't connect. " +
          (e instanceof TypeError ? "Check your connection." : e.message),
      );
      return renderCloud();
    }
  cloudSync();
}
