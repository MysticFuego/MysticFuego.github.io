# syntax=docker/dockerfile:1
# Island grid optimizer: the MSM OIG solver behind a small API (grid_server.py).
# compose.yaml builds it with this folder as the context and the solver as the
# named context "oig": github.com/MysticFuego/MSM-OIG, or a local folder.
FROM python:3.13-slim
COPY requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt && useradd --system --no-create-home grid
COPY --from=oig msm /opt/oig/msm
COPY --from=oig *.csv /opt/oig/
RUN python -c "import sys; sys.path.insert(0, '/opt/oig'); import msm"
COPY grid_server.py /opt/grid/grid_server.py
ENV OIG_PATH=/opt/oig PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
USER grid
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/grid/info', timeout=4)"
CMD ["python", "/opt/grid/grid_server.py"]
