# Fast API image. Docling/torch is opt-in; the app falls back to python-docx / pypdf.
#
#   docker build -t scout-backend:latest backend
#   docker build --build-arg INSTALL_DOCLING=true -t scout-backend:ocr backend
#
# syntax=docker/dockerfile:1
FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

COPY requirements.txt requirements-docling.txt ./
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install -r requirements.txt

ARG INSTALL_DOCLING=false
RUN --mount=type=cache,target=/root/.cache/pip \
    if [ "$INSTALL_DOCLING" = "true" ]; then \
      apt-get update && apt-get install -y --no-install-recommends \
        build-essential poppler-utils tesseract-ocr libgl1 libglib2.0-0 \
      && rm -rf /var/lib/apt/lists/* \
      && pip install -r requirements-docling.txt \
      || echo "WARN: docling install failed, using fallback extractors"; \
    fi

COPY app ./app

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
