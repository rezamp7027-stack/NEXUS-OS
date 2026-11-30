FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

RUN addgroup --system nexus && adduser --system --ingroup nexus nexus
COPY pyproject.toml README.md ./
COPY nexus ./nexus
RUN pip install --no-cache-dir .[api]

USER nexus
EXPOSE 8000
CMD ["uvicorn", "nexus.api.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]
