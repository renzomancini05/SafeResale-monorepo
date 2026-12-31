# Licenze di librerie e modelli (RNF-EST-03)

Elenco delle principali librerie software, componenti infrastrutturali e modelli AI utilizzati nel monorepo **SafeResale** (uso accademico, Gruppo 65 — Politecnico di Bari).

## Librerie principali e infrastruttura

| Componente | Modulo | Versione / Tag | Licenza | Note |
| :--- | :--- | :--- | :--- | :--- |
| **Next.js** | `saferesale-app` | `16.4.6` | MIT | Framework full-stack web e API REST |
| **React** / **React DOM** | `saferesale-app` | `19.3.0` | MIT | Libreria UI |
| **Prisma** / **`@prisma/client`** | `saferesale-app` | `6.19.3` | Apache-2.0 | ORM PostgreSQL |
| **viem** | `saferesale-app`, `blockchain` | `2.58.15` / `2.58.6` | MIT | Interazione Ethereum e firme EIP-712 |
| **Hardhat** | `blockchain` | `3.22.0` | MIT | Compilazione, test e nodo locale |
| **OpenZeppelin Contracts** | `blockchain` | `5.6.1` | MIT | `ERC721`, `ERC721Enumerable`, `AccessControl`, `EIP712` |
| **FastAPI** | `ai-verifier` | *(da `requirements.txt`)* | MIT | Framework API Python del servizio di verifica |
| **PyTorch** (build CPU) | `ai-verifier` | *(da `requirements.txt`)* | BSD-3-Clause | Runtime modelli AI senza GPU |
| **OpenCV** (`opencv-python-headless`) | `ai-verifier` | *(da `requirements.txt`)* | Apache-2.0 | Elaborazione immagini e omografia MAGSAC |
| **SeaweedFS** | `storage` (Docker) | `4.59` | Apache-2.0 | Storage privato S3-compatibile cifrato |
| **Caddy** | `caddy` (Docker) | `2-alpine` | Apache-2.0 | Reverse proxy HTTPS opzionale (profilo `https`) |

Altre dipendenze dirette rilevanti in `saferesale-app` e `blockchain`: `bcryptjs` (BSD-3-Clause), `jose` (MIT), `zod` (MIT), `@scure/bip39` (MIT), `tailwindcss` (MIT), `typescript` (Apache-2.0), `eslint` (MIT), `@nomicfoundation/hardhat-ignition` (MIT), `@nomicfoundation/hardhat-toolbox-viem` (MIT).

Altre dipendenze dirette di `ai-verifier`: `pydantic-settings`, `PyYAML`, `onnxruntime`, `eth-account`, `pytest`, `ruff` (MIT), `kornia`, `timm`, `python-multipart`, `minio` (Apache-2.0), `uvicorn`, `torchvision`, `numpy`, `scikit-image`, `httpx`, `scipy` (BSD), `Pillow` (MIT-CMU), `matplotlib` (licenza Matplotlib, simile a BSD).

> **Nota sulle licenze dei tool di sviluppo:** il pacchetto transitivo `@nomicfoundation/ignition-ui` (`3.2.0`, utilizzato solo come dipendenza di Hardhat Ignition) non dichiara esplicitamente un campo `license` nel proprio `package.json`. Lo smart contract `blockchain/contracts/SafeResale.sol` riporta intestazione SPDX `MIT`.

## Modelli AI utilizzati (`ai-verifier`)

| Modello / Libreria | Ruolo nella pipeline | Licenza | Note |
| :--- | :--- | :--- | :--- |
| **rembg / `u2net`** | Segmentazione dell'oggetto dallo sfondo | MIT (`rembg`) / Apache-2.0 (pesi `u2net`) | Open source |
| **DINOv2** (`vit_small_patch14_dinov2.lvd142m`) | Controllo di similarità globale del modello | Apache-2.0 | Open source (rilasciato da Meta sotto Apache-2.0) |
| **LightGlue** | Matching locale dei descrittori | Apache-2.0 | Codice e pesi LightGlue open source (`cvg/LightGlue`) |
| **RapidOCR** (PaddleOCR ONNX) | Lettura OCR dell'etichetta / codice seriale | Apache-2.0 | Open source |
| **SuperPoint** | Estrazione dei keypoint locali (usato con LightGlue) | **Magic Leap Non-Commercial Research Use Only** | Gratuito per uso accademico e di ricerca **non commerciale**; non è una licenza open source commerciale |

> **Avvertenza:** per un eventuale utilizzo commerciale futuro di SafeResale occorrerebbe sostituire i pesi preaddestrati di **SuperPoint** con un estrattore con licenza permissiva (ad es. ALIKED/DISK o SIFT, già presente come baseline in `ai-verifier/app/pipeline/baseline_sift.py`).
