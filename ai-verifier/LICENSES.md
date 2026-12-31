# Licenze di librerie e modelli

Componenti di terze parti usati da `ai-verifier` (SRS EST-03). Verificate il 30/12/2026.

> **Uso non commerciale.** I pesi e il codice di SuperPoint sono concessi solo per ricerca
> non commerciale, senza ridistribuzione. Vanno bene per questo progetto universitario, ma per un prodotto vero
> servirebbe un accordo con Magic Leap oppure un altro estrattore, con le soglie da tarare di nuovo.

## Modelli

I pesi non sono nel repository: si scaricano dalle fonti ufficiali.

| Modello | A cosa serve | Licenza |
|---|---|---|
| **SuperPoint** | punti caratteristici | [Magic Leap, solo ricerca non commerciale](https://github.com/magicleap/SuperPointPretrainedNetwork/blob/master/LICENSE) |
| LightGlue | confronto dei punti | [Apache 2.0](https://github.com/cvg/LightGlue/blob/main/LICENSE) |
| DINOv2 ViT-S/14 | somiglianza del modello | [Apache 2.0](https://github.com/facebookresearch/dinov2#license) |
| U²-Net | rimozione dello sfondo | [Apache 2.0](https://github.com/xuebinqin/U-2-Net/blob/master/LICENSE) |
| PP-OCR (PaddleOCR) | lettura dell'etichetta | [Apache 2.0](https://github.com/PaddlePaddle/PaddleOCR/blob/main/LICENSE) |

## Librerie del servizio

| Licenza | Librerie |
|---|---|
| MIT | FastAPI, pydantic-settings, PyYAML, rembg, ONNX Runtime, eth-account |
| Apache 2.0 | OpenCV, Kornia, timm, RapidOCR, python-multipart, MinIO (client Python) |
| BSD | Uvicorn, PyTorch, torchvision, NumPy, scikit-image |

## Librerie per sviluppo e valutazione

| Licenza | Librerie |
|---|---|
| MIT | pytest, Ruff |
| MIT-CMU | Pillow |
| BSD | HTTPX, SciPy |
| Matplotlib (simile a BSD) | Matplotlib |

Ogni libreria installa anche le proprie dipendenze, ciascuna con la sua licenza.
