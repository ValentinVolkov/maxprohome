FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY main.py .
ENV PORT=8080
RUN useradd --system --uid 10001 apiuser
USER apiuser
CMD exec gunicorn --bind :${PORT} --workers 1 --threads 4 --timeout 90 main:app
