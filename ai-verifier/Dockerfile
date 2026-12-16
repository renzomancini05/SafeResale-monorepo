FROM python:3.11-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

COPY requirements.txt requirements-lightglue.txt ./
RUN pip install --no-cache-dir -r requirements.txt \
    && pip install --no-cache-dir --no-deps -r requirements-lightglue.txt

COPY app ./app

# scarica i pesi di SuperPoint, LightGlue, rembg, OCR e DINOv2 durante la build, non alla prima verifica
RUN python -c "from app.pipeline.matcher import modelli; modelli()" \
    && python -c "from app.pipeline.segmentation import sessione; sessione()" \
    && python -c "from app.pipeline.ocr import lettore; lettore()" \
    && python -c "from app.pipeline.global_check import rete; rete()"

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
