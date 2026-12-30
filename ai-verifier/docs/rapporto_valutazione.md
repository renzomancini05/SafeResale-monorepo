# Rapporto di valutazione della verifica visiva

Progetto SafeResale, Gruppo 65. Risultati misurati il 25/12/2026.
Riferimenti SRS: §3.7.1 (RNF-ACR-01..04) e RNF-PRE-01.

## 1. Risultati in breve

| Requisito | Obiettivo | Misurato sul test | Esito |
|---|---|---|---|
| RNF-ACR-01: gemella giudicata CONFORME | al più 1% | **0/32 = 0%** (IC 95%: 0–11%) | rispettato nel campione, non dimostrabile con 32 casi |
| RNF-ACR-02: scarpa vera giudicata NON CONFORME | al più 10% | **1/32 = 3%** (0–16%) | rispettato nel campione |
| RNF-ACR-03: codice dell'etichetta letto | almeno 90% | **28/32 = 88%** (71–96%) | **non raggiunto** sul test |
| RNF-ACR-04: ROC e AUC per angolazione | da riportare | AUC da 0,974 a 0,994 | riportate (§5) |
| RNF-PRE-01: verdetto entro 2 minuti | 90% dei casi | **50/50**, il 90% entro 24,1 s | rispettato |

- Una scarpa vera riceve CONFORME in **25 casi su 32 (78%)**; in altri 6 il servizio risponde INCERTO.
- Nel caso più difficile, una gemella con il **codice clonato**, il servizio ne accetta **1 su 32 (3%)**.
- Tutte le 64 scarpe di un altro modello sono riconosciute come NON CONFORMI.

## 2. Dataset

Otto scarpe del gruppo. Ogni scarpa è un esemplare a sé: la destra non si confronta mai con la sinistra.

| Scarpe | Coppie | Differenze tra le due |
|---|---|---|
| Nike Air Force 1: un paio usato e uno nuovo | 2, stesso modello | usura, codice sull'etichetta |
| Timberland: paio A e paio B | 2, quasi gemelle | taglia (7M e 8M), colore leggermente diverso |

Nel resto del documento "gemella" indica entrambi i casi.

- **5 angolazioni:** lato esterno, tallone, etichetta, primo piano della punta, primo piano delle cuciture.
- **5 sessioni:** R è il riferimento, come le foto dell'emittente (1 scatto per angolazione); V1–V4 sono le foto "del compratore" (2 scatti), con luce e sfondo diversi.
- **360 foto** in tutto, 45 per scarpa.
- Per il controllo di qualità ci sono anche 60 foto sbagliate apposta (20 mosse, 20 scure, 20 bruciate) e 11 foto accettabili con luce non perfetta.

Le foto non sono nel repository.

## 3. Metodo

Una verifica confronta le 5 foto nuove con le 5 di riferimento:

1. **Qualità:** le foto mosse, scure o bruciate vanno rifatte.
2. **Sfondo:** rembg lo toglie da tutte le viste, tranne l'etichetta.
3. **Modello:** DINOv2 misura quanto si somigliano le due scarpe nell'insieme.
4. **Codice:** RapidOCR legge l'etichetta.
5. **Dettagli:** SuperPoint e LightGlue trovano i punti che corrispondono. Il punteggio è il numero di **inlier**, cioè le corrispondenze coerenti con uno stesso spostamento.

Il verdetto segue RS-5.6–5.8 e per i dettagli conta l'**angolazione peggiore**:

| Verdetto | Quando |
|---|---|
| CONFORME | codice uguale, somiglianza ≥ 0,74, almeno 80 inlier in ogni vista |
| NON CONFORME | codice diverso, oppure somiglianza < 0,67, oppure meno di 60 inlier in una vista |
| INCERTO | tutti gli altri casi, compreso il codice illeggibile |

**Come si misura**

- Le soglie si scelgono su **V1–V2** e i risultati si misurano su **V3–V4**, sempre contro R.
- Ogni gruppo ha 128 verifiche: 32 con la stessa scarpa, 32 con la gemella, 64 con un altro modello.
- Le 32 verifiche con la gemella si ripetono fingendo che il **codice sia clonato**: così la decisione resta alle sole immagini.
- Gli intervalli di confidenza (IC) sono al 95%, con il metodo di Clopper-Pearson.
- Le curve ROC usano 6.140 coppie di foto di tutte le sessioni: 1.280 della stessa scarpa, 1.620 di gemelle, 3.240 di altri modelli.

## 4. Scelta delle soglie (V1–V2)

La regola era decisa prima di guardare i risultati: nessuna gemella CONFORME e nessuna scarpa vera NON CONFORME, con un margine del 10%.

![Punteggio dell'angolazione peggiore nelle verifiche di taratura](img/taratura_verdetto.png)

| Verifiche su V1–V2 | CONFORME | INCERTO | NON CONFORME |
|---|---|---|---|
| Stessa scarpa | 30 | 2 | 0 |
| Gemella | 0 | 3 | 29 |
| Gemella, codice clonato | 0 | 3 | 29 |
| Altro modello | 0 | 0 | 64 |

**Controllo di stabilità.** Togliendo una scarpa alla volta e tarando sulle altre, le gemelle con codice clonato accettate salgono a 3 su 32. Con così poche scarpe le soglie dipendono ancora da quali si usano.

## 5. Risultati sul test (V3–V4)

![Verdetti sul test](img/valutazione_finale.png)

| Verifiche su V3–V4 | CONFORME | INCERTO | NON CONFORME |
|---|---|---|---|
| Stessa scarpa | 25 | 6 | 1 |
| Gemella | 0 | 2 | 30 |
| Gemella, codice clonato | 1 | 3 | 28 |
| Altro modello | 0 | 0 | 64 |

**Le Timberland sono più difficili delle Air Force 1**

| | Air Force 1 | Timberland |
|---|---|---|
| Stessa scarpa CONFORME | 15/16 | 10/16 |
| Stessa scarpa NON CONFORME | 0/16 | 1/16 |
| Gemella con codice clonato CONFORME | 0/16 | 1/16 |
| Codice letto | 16/16 | 12/16 |

**Dove sbaglia**

- **Scarpa vera bocciata (1):** una Timberland, con 55 inlier sulla punta (ne servono almeno 60 per non essere bocciata).
- **Gemella clonata accettata (1):** una Timberland, con 81 inlier nella vista peggiore (soglia 80).
- **Casi incerti (6):** 4 per il codice illeggibile, 2 per pochi inlier sulla punta.

In tutti e otto i casi la vista peggiore è la **punta**: è liscia e offre pochi dettagli.

**ROC e AUC per angolazione**

L'AUC è la probabilità che una coppia della stessa scarpa abbia più inlier di una coppia di gemelle: 0,5 è il caso, 1 la separazione perfetta.

![Curve ROC per angolazione, tutte le sessioni](img/roc_per_angolazione.png)

| Angolazione | AUC sul test (32 + 32 verifiche) | AUC su tutte le coppie |
|---|---|---|
| Cuciture | 0,994 | 0,977 |
| Lato esterno | 0,992 | 0,981 |
| Tallone | 0,985 | 0,946 |
| Punta | 0,974 | 0,968 |
| Etichetta | non usata | 0,846 |

L'etichetta non entra nel punteggio dei dettagli: due gemelle hanno quasi la stessa stampa, quindi si legge solo il codice.

**Lettura del codice.** Sulle 72 foto di tutte le sessioni l'OCR legge il codice in 66 casi (92%), sul test in 28 su 32. Tutti gli errori sono sulle Timberland, dove il codice è stampato sulla pelle. L'SRS conta solo le foto leggibili a occhio nudo; qui sono contate tutte, perché la leggibilità non è stata annotata.

**Controllo di qualità.** Sul test chiederebbe di rifare 6 foto su 160 (4%). I verdetti qui sopra le comprendono comunque. Sulle foto usate per tararlo rifiuta 45 foto sbagliate su 60 (75%; 43 con il motivo giusto) e accetta 361 foto buone su 371 (97%). Le soglie sono scelte e misurate sulle stesse foto, quindi questa stima è ottimistica.

## 6. Ablazioni

Si cambia un pezzo alla volta e si ritarano le soglie su V1–V2. Numeri sul test, 32 verifiche per colonna.

| Variante | Vera CONFORME | Vera NON CONFORME | Gemella CONFORME | Clonata CONFORME |
|---|---|---|---|---|
| SIFT | 12 | 0 | 0 | 0 |
| SIFT senza sfondo | 12 | 0 | 0 | 0 |
| SuperPoint | 25 | 4 | 0 | 0 |
| **SuperPoint senza sfondo (scelto)** | **25** | **1** | **0** | **1** |
| Scelto, ma senza DINOv2 | 25 | 1 | 0 | 1 |

- **SuperPoint al posto di SIFT** riconosce il doppio delle scarpe vere.
- **Togliere lo sfondo** riduce le scarpe vere bocciate da 4 a 1, ma lascia passare una gemella clonata. Con lo sfondo, due gemelle fotografate sullo stesso piano arrivano a 700 inlier; senza, il massimo sul tallone scende a 157.
- **DINOv2** qui non cambia nessun verdetto: gli altri modelli sono già scoperti dai dettagli. Resta come secondo controllo sul modello.

Le differenze di pochi casi su 32 sono indicative, non prove statistiche.

## 7. Tempi

50 verifiche complete, una alla volta, con il servizio in Docker, le foto di riferimento nello storage cifrato e il rapporto firmato. PC portatile con AMD Ryzen 7 5825U (16 processori logici), senza GPU.

![Tempi di 50 verifiche](img/tempi.png)

| Mediana | 90% entro | Massimo | Memoria |
|---|---|---|---|
| 21,6 s | 24,1 s | 25,0 s | circa 2,7 GB |

- Altre 7 verifiche estratte non sono state cronometrate, perché il servizio chiedeva di rifare una foto.
- Limitando il servizio a 4 processori servono circa 41 s (solo 3 prove).
- La parte più lenta è SuperPoint: circa 10,6 s su 25 (media di 3 prove).
- I 50 verdetti e i 200 punteggi del servizio sono identici a quelli della valutazione.

## 8. Limiti

1. **Poche scarpe.** Le 32 verifiche per tipo vengono da 8 scarpe e 2 modelli, quindi non sono indipendenti: l'incertezza reale è maggiore di quella degli intervalli. Per sostenere "al più 1%" con zero errori servirebbero almeno 300 verifiche indipendenti.
2. **Nessuna coppia nuova e identica.** Le Air Force 1 differiscono per usura e codice, le Timberland per taglia. Due scarpe nuove uguali sarebbero più difficili da distinguere: il risultato sulle gemelle è probabilmente ottimistico.
3. **Sessioni ravvicinate.** Le sessioni V di una scarpa sono dello stesso giorno, spesso a pochi minuti l'una dall'altra e quasi sempre con lo stesso telefono. Per tre scarpe anche R è dello stesso giorno.
4. **Usura nel tempo non misurata.** Il dataset non contiene la stessa scarpa a mesi di distanza. Una scarpa molto usata dopo l'emissione potrebbe risultare INCERTA o NON CONFORME.
5. **Superfici lisce.** La punta, soprattutto delle Timberland, dà pochi punti ed è la causa principale degli errori.
6. **Foto da guidare.** I primi piani sono stati scattati a circa 20–30 cm invece di 8, e il confronto non regge una foto capovolta: l'app deve guidare distanza e orientamento.
7. **Test non del tutto cieco.** Le soglie vengono solo da V1–V2, ma metodo e gestione dello sfondo sono stati scelti guardando le coppie di tutte le sessioni.
8. **Valutazione ripetuta una volta.** Il punteggio cambia secondo quale foto si passa per prima, e nella prima esecuzione l'ordine era diverso da quello del servizio. Corretto l'errore, taratura e test sono stati rifatti con la stessa regola: la soglia NON CONFORME è passata da 45 a 60 inlier e le scarpe vere bocciate da 2 a 1. Le ROC su tutte le coppie usano ancora un ordine misto e servono solo a confrontare i metodi.
9. **Il codice non identifica l'esemplare.** Sull'etichetta si legge il codice del modello, uguale per molte scarpe: a distinguere l'esemplare sono le foto.
10. **Solo la scarpa destra.** Il certificato è del paio, ma si fotografa sempre la destra: una sinistra sostituita non verrebbe scoperta.

## 9. Conclusioni

Sul nostro dataset il servizio non accetta nessuna gemella, boccia una scarpa vera su 32 e risponde in meno di mezzo minuto senza GPU. Quando i dati non bastano risponde INCERTO invece di decidere a caso.

I risultati mostrano che il metodo funziona nel prototipo, non che sia pronto per un uso reale. I passi più utili sarebbero:

- raccogliere più coppie identiche e nuove, con telefoni e giorni diversi;
- rifotografare le stesse scarpe dopo mesi di uso;
- scegliere una zona più ricca di dettagli della punta;
- migliorare la lettura dei codici stampati sulla pelle.

## 10. Come rifare le misure

Da `ai-verifier/`, con il dataset in `data/`:

```bash
python -m eval.build_pairs --data data

# punteggi: ripetere anche con --metodo sift e senza --senza-sfondo, per le ablazioni
python -m eval.score_pairs --coppie data/coppie/coppie_taratura.csv --metodo superpoint --senza-sfondo
python -m eval.score_pairs --coppie data/coppie/coppie_test.csv --metodo superpoint --senza-sfondo
python -m eval.eval_global --coppie data/coppie/coppie_roc.csv
python -m eval.eval_ocr --data data

python -m eval.calibrate   # soglie su V1-V2
python -m eval.evaluate    # risultati su V3-V4

# tempi, con il servizio acceso
python -m eval.timing --prepara
python -m eval.timing
```

I risultati finiscono in `eval/out/`, che non è nel repository.
