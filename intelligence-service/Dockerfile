FROM python:3.12-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends gcc libpq-dev && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
ENV PORT=8000
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=5 \
  CMD sh -c 'python -c "import urllib.request,sys,os; sys.exit(0) if urllib.request.urlopen(\"http://localhost:\" + os.environ.get(\"PORT\",\"8000\") + \"/healthz\").status==200 else sys.exit(1)"'
CMD sh -c 'uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}'
