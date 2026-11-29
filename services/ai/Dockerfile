# StudyPilot AI service. Build from services/ai:  docker build -t studypilot-ai .
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /srv

# Tesseract OCR engine (English) for scanned papers and photos.
RUN apt-get update \
    && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-eng \
    && rm -rf /var/lib/apt/lists/*

# WITH_EMBEDDINGS=true adds sentence-transformers (+ PyTorch). Off by default to fit
# small free-tier machines; the tagger then uses keywords + TF-IDF only.
ARG WITH_EMBEDDINGS=false
COPY requirements.txt requirements-ml.txt ./
RUN if [ "$WITH_EMBEDDINGS" = "true" ]; then \
      pip install -r requirements-ml.txt --extra-index-url https://download.pytorch.org/whl/cpu; \
    else pip install -r requirements.txt; fi
ENV EMBEDDINGS=${WITH_EMBEDDINGS}
# "false" switches the embedder off (see app/tagging/embedder.py)

COPY app ./app

# Run as a non-root user.
RUN useradd --create-home appuser
USER appuser

# Render (and most hosts) pass the port in $PORT.
ENV PORT=8000
EXPOSE 8000
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT}"]
