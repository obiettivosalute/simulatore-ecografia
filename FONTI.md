# Fonti delle clip ecografiche (cartella `clip/`)

Le clip sono copiate dal progetto ALS_IRC (`../ALS_IRC/programma/assets/esami/eco/`), dove la licenza è stata verificata file per file il 21/11/2026 (pagina del file su Wikimedia Commons, campi `UsageTerms`/`LicenseShortName`; per The POCUS Atlas la licenza dichiarata dal sito). Registro completo e candidati non ancora scaricati: `../ALS_IRC/programma/assets/esami/FONTI.md`.

**Regole d'uso**
- CC BY e CC BY-SA: citare a schermo autore e licenza (il simulatore lo fa sotto ogni clip e nella pagina `#crediti`). CC BY-SA: le versioni modificate vanno ridistribuite con la stessa licenza.
- CC BY-NC 4.0 (The POCUS Atlas): solo uso non commerciale. Il corso è gratuito e senza scopo di lucro, quindi è ammesso; se diventasse a pagamento o sponsorizzato queste clip vanno tolte o sostituite.
- Le clip degli archivi non sono del paziente dei casi: sono esempi didattici (fanno eccezione le immagini dei docenti, vedi sotto). Reperti da validare con la docente.
- Le clip sono state guardate nel progetto ALS_IRC: nessun dato identificativo di pazienti (alcune riportano loghi, data dell'esame, ringraziamenti dell'autore).

**Modifica dichiarata (12/12/2026)**: tutte le clip in movimento (in origine WebM o GIF) sono state convertite in MP4 H.264 con ffmpeg 9.1 (`-an -c:v libx264 -profile:v main -pix_fmt yuv420p -crf 25 -preset slow -movflags +faststart`; lati resi pari), senza tagli né ritocchi al contenuto, perché si aprano anche su iPhone. Le versioni convertite restano sotto la stessa licenza dell'originale. Gli originali sono in `../ALS_IRC/programma/assets/esami/eco/`. Le immagini fisse JPG non sono state toccate.

| codice (campo `clip`) | file | reperto | autore | licenza | pagina di origine |
|---|---|---|---|---|---|
| polmone-sliding | polmone_normale_scivolamento.mp4 | Sliding pleurico presente | The POCUS Atlas | CC BY-NC 4.0 | https://www.thepocusatlas.com («Lung Slide») |
| polmone-mmode-normale | polmone_m-mode_riva-del-mare.jpg | M-mode, riva del mare (fissa) | Tinss | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Sea_shore_sign_on_a_lung_ultrasound.jpg |
| polmone-linee-b | polmone_linee-b_edema-polmonare.mp4 | Linee B multiple (edema) | Ben Smith (Ultrasound of the Week) | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:UOTW_48_-_Ultrasound_of_the_Week_3.webm |
| polmone-pnx | polmone_pnx.mp4 | Sliding assente (PNX) | Ben Smith | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:UOTW_6_-_Ultrasound_of_the_Week_1.webm |
| polmone-consolidamento | polmone_polmonite.mp4 | Consolidamento (polmonite) | Ben Smith | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:UOTW_34_-_Ultrasound_of_the_Week_1.webm |
| polmone-versamento | polmone_versamento-pleurico_dietro-il-cuore.mp4 | Versamento pleurico | Ben Smith | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:UOTW_23_-_Ultrasound_of_the_Week_1.webm |
| qsd-normale | fast_morison_normale.mp4 | Morison senza liquido | Ben Smith | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:UOTW_18_-_Ultrasound_of_the_Week_1.webm |
| qsd-liquido | fast_morison_liquido-libero.jpg | Morison con liquido libero (fissa) | Ben Smith | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:UOTW_9_-_Ultrasound_of_the_Week_2.jpg |
| qss-normale | fast_perisplenico_normale.jpg | Spleno-renale normale (fissa, scritta «SPLEEN») | Ptrump16 | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Abdominal_Ultrasound_Full_Exam_55.jpg |
| qss-liquido | fast_perisplenico_liquido-libero.mp4 | Spleno-renale con liquido libero | Ben Smith | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:UOTW_46_-_Ultrasound_of_the_Week_3.webm |
| pelvi-normale | fast_pelvi_normale_senza-scritta.mp4 | Pelvi senza liquido (MODIFICATA: coperta la scritta «Left», GIF→WebM) | The POCUS Atlas | CC BY-NC 4.0 | https://www.thepocusatlas.com («Normal FAST - Pelvis - Transverse») |
| pelvi-liquido | fast_pelvi_liquido-libero.mp4 | Pelvi con liquido libero | The POCUS Atlas | CC BY-NC 4.0 | https://www.thepocusatlas.com («Positive FAST - Pelvis Transverse») |
| cuore-normale | cuore_normale_sottocostale.mp4 | Sottocostale normale | I.A.C. van der Bilt, CardioNetworks ECHOpedia | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Subcostal_normal_(CardioNetworks_ECHOpedia).webm |
| cuore-versamento | cuore_versamento-pericardico_sottocostale.mp4 | Versamento pericardico | CardioNetworks ECHOpedia | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Pericardial_effusion_E00675_(CardioNetworks_ECHOpedia).webm |
| cuore-tamponamento | cuore_tamponamento_echopedia.mp4 | Tamponamento | AMC Echolab, CardioNetworks ECHOpedia | CC BY-SA 3.0 | https://commons.wikimedia.org/wiki/File:Tamponade_E00167_(CardioNetworks_ECHOpedia).webm |
| cuore-ipercinetico | cuore_ipercinetico.mp4 | Cuore ipercinetico (PLAX) | The POCUS Atlas | CC BY-NC 4.0 | https://www.thepocusatlas.com («Hyperdynamic State (Long)») |
| vci-normale | vci_normale_variabilita-respiratoria.mp4 | VCI normale | Tinss | CC BY-SA 4.0 | https://commons.wikimedia.org/wiki/File:Inferior_vena_cava_ultrasound.gif |
| vci-collassata | vci_collassa_ipovolemia.mp4 | VCI collassabile (ipovolemia) | Gillman L, Ball C, Panebianco N, Al-Kadi A, Kirkpatrick A | CC BY 2.0 | https://commons.wikimedia.org/wiki/File:Clinician-performed-resuscitative-ultrasonography-for-the-initial-evaluation-and-resuscitation-of-1757-7241-17-34-S8.ogv |
| vci-dilatata | vci_dilatata_non-collassa_tamponamento.mp4 | VCI dilatata (tamponamento) | Ben Smith | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:UltrasoundCardiacTamponade.webm |
| base-dx-versamento | polmone_base-dx_versamento.mp4 | Base destra: versamento pleurico anecogeno sopra il diaframma, fegato, segno della colonna, polmone che fluttua (scritte: «R», data esame 2018Aug03; GIF→MP4, nessun taglio) | Nathan Kabariti, Charles Murchison, John Riggins, Donald Doukas (Kings County Emergency Medicine), The POCUS Atlas | CC BY-NC 4.0 | https://www.thepocusatlas.com/lung («Spine Sign») |
| base-sx-versamento | polmone_base-sx_versamento.mp4 | Base sinistra: versamento pleurico con polmone che fluttua, diaframma, milza (scritta «LEFT BASE»; GIF→MP4, nessun taglio) | Justin Bowra et al., The POCUS Atlas | CC BY-NC 4.0 | https://www.thepocusatlas.com/lung («Large Pleural Effusion») |
| base-dx-normale | polmone_base-dx_normale.mp4 | Base destra normale: segno della tendina sul fegato, nessun liquido (GIF→MP4, tolto il primo fotogramma nero) | Gordon Johnson, The POCUS Atlas | CC BY-NC 4.0 | https://www.thepocusatlas.com/lung («Lung Curtain») |
| base-sx-normale | polmone_base-sx_normale.mp4 | Base sinistra normale: seno costofrenico, in inspirazione il polmone copre la milza (segno della tendina) (OGV→MP4, ridotta da 800 a 640 px, nessun taglio) | Gargani L, Volpicelli G (Cardiovasc Ultrasound 2014;12:25, Additional file 3) | CC BY 4.0 | https://commons.wikimedia.org/wiki/File:How-I-do-it-Lung-ultrasound-1476-7120-12-25-S3.ogv |

## Materiale fornito dai docenti (cardiologia)
Caso 4 (`caso-4`), dalla presentazione del cardiologo «Embolia_polmonare_PS» (cartella locale non pubblicata). Pubblicato il 22/12/2026 con l'autorizzazione del cardiologo, riferita dal responsabile del progetto. Controllo del 22/12/2026: nessun nome, data o codice visibile; metadati dei filmati rimossi.

| codice | file | contenuto | modifiche |
|---|---|---|---|
| cardio1-plax | cardio1_plax.mp4 | Parasternale asse lungo | 1536→1152 px, 30 fps, H.264 crf 26 |
| cardio1-psax | cardio1_psax.mp4 | Parasternale asse corto | come sopra |
| cardio1-a4c | cardio1_a4c.mp4 | Apicale 4 camere | come sopra |
| cardio1-color | cardio1_a4c-color.mp4 | Apicale 4 camere, color Doppler | come sopra |
| cardio1-cw | cardio1_a4c-cw.jpg | Doppler continuo sulla tricuspide (fissa) | ricompressa; il riquadro rosso è disegnato dalla pagina |
| cardio1-sottocostale | cardio1_sottocostale.mp4 | Sottocostale | come i filmati sopra |
| (approfondimento) | cardio1_quadro1-4.jpg, cardio1_fermo-asse-corto.jpg, cardio1_fermo-apicale.jpg | Fermi immagine delle diapositive 11-13 | ridotti e ricompressi |
| (esami) | img/caso-4-ecg.png, img/caso-4-rx.jpg | ECG e radiografia del torace | ECG ritagliato come nella diapositiva; RX: tolto il bordo e sfumata una scritta dello strumento di cattura, fuori dal torace |

Immagini generate con Figma AI e Figma Weave, Nano Banana 2.1 (persone inventate): `img/paziente-donna-87.jpg`, `img/caso-4-ingresso.jpg`, `img/paziente-donna-35.jpg`, `img/caso-5-ingresso.jpg`, `img/paziente-uomo-42.jpg`, `img/caso-6-ingresso.jpg`, `img/paziente-donna-73.jpg`, `img/caso-7-ingresso.jpg`.

Caso 5 (`caso-5`), dalla presentazione del cardiologo «Tamponamento_cardiaco_PS» (cartella locale non pubblicata). Pubblicato il 22/12/2026 su indicazione del responsabile del progetto. Data e ora dell'esame, impresse su filmati e immagini, sono state coperte; metadati rimossi.

| ID | File | Contenuto | Autore, licenza, modifiche |
|---|---|---|---|
| cardio2-plax, -psax, -a4c, -sottocostale, -diaframma, -vci | cardio2_*.mp4 | Filmati del caso | Docenti del corso (cardiologia); H.264 crf 25, data coperta |
| cardio2-doppler, -misure | cardio2_doppler-mitrale.jpg, cardio2_misure.jpg | Doppler mitralico, misura della falda | Docenti del corso (cardiologia); data coperta |
| (esami) | img/caso-5-ecg.jpg | ECG: alternanza elettrica, tachicardia, bassi voltaggi | James Heilman, MD, CC BY-SA 3.0, https://commons.wikimedia.org/wiki/File:Electrical_Alternans.JPG (ridimensionata). Sostituisce quello della diapositiva (NZ Med J 2020), senza licenza libera trovata |
| (esami) | img/caso-5-rx.jpg | RX torace, versamento pleurico | Doppalapudi S et al., Cureus 2024;16(1):e53344, fig. 1, CC BY 4.0, https://doi.org/10.7759/cureus.53344 (ridimensionata) |
| (approfondimento) | cardio2_pericardico-pleurico.jpg | Versamento pericardico e pleurico in PLAX | Goodman A et al., J Emerg Trauma Shock 2012;5:72-75, fig. 6, CC BY-NC-SA, https://doi.org/10.4103/0974-2700.93118 |
| (approfondimento) | cardio2_segno-atrio.jpg, -ventricolo, -setto, cardio2_flusso-mitrale.jpg, -tricuspide, cardio2_sovraepatiche.jpg | Segni di tamponamento, Doppler | Pérez-Casares A et al., Front Pediatr 2017;5:79, CC BY 4.0, https://doi.org/10.3389/fped.2017.00079 (ritagliate; per le sovraepatiche provenienza dedotta dalla bibliografia della diapositiva) |

Casi 6 e 7 (`caso-6`, `caso-7`), dalle presentazioni del cardiologo «Caso_clinico_Dissezione» e «Caso_clinico_DIV» (cartella locale non pubblicata). Controllo del 22/12/2026: nessun nome o codice visibile; metadati rimossi. Ogni filmato dura un battito ed è ripetuto cinque volte nello stesso file, per una riproduzione continua.

| ID | File | Contenuto | Autore, modifiche |
|---|---|---|---|
| cardio3-* | cardio3_*.mp4, cardio3_cw.jpg, cardio3_fermo-*.jpg | Dissezione aortica: filmati, Doppler continuo, fermi immagine | Docenti del corso (cardiologia); H.264 crf 25 |
| cardio4-* | cardio4_*.mp4, cardio4_cw-*.jpg, cardio4_tapse.jpg, cardio4_paps.jpg, cardio4_fermo-*.jpg | DIV postinfartuale: filmati, Doppler, TAPSE, PAPs, fermi immagine | Docenti del corso (cardiologia); H.264 crf 25; coperto un residuo di etichetta nei due Doppler continui |
| (approfondimento) | cardio4_papillare.mp4, cardio4_papillare-color.mp4 (e fermi .jpg, usati solo dai game archiviati prima del 24/12/2026) | Rottura papillare, altro paziente | Docenti del corso (cardiologia); H.264 crf 25, data e ora coperte |
| (esami) | img/caso-6-ecg.png, img/caso-7-ecg.jpg | Elettrocardiogrammi | Docenti del corso (cardiologia); il secondo ingrandito, tolto il puntatore |

Non usata: l'immagine M-mode della diapositiva 14 della dissezione (proviene da ResearchGate, licenza non indicata).

Caso 8 (`caso-8`) e pagina «Test», dalla presentazione «C'è un virus in giro» della dott.ssa Consoli (cartella locale). Paolo riferisce (29/12/2026) che le immagini sono state create dalla docente. Controllo del 29/12/2026: nessun nome, codice o data visibile; coperti marchio dell'apparecchio e barra dei grigi, lasciata la scala in centimetri; metadati rimossi. H.264 crf 25.

| ID | File | Contenuto | Autore |
|---|---|---|---|
| addome-tenue | addome_tenue-dilatato.mp4 | Anse del tenue dilatate | Docenti del corso (L. Consoli) |
| addome-ernia, addome-ernia-lin | addome_ernia-convex.mp4, addome_ernia-lineare.mp4 | Ansa nel sacco erniario | Docenti del corso (L. Consoli); origine da confermare con la docente |
| addome-ansa-ferma | addome_ansa-ferma.mp4 | Ansa ferma, liquido libero | Docenti del corso (L. Consoli) |
| addome-gas-portale | addome_gas-portale.mp4 | Gas nel sistema portale | Docenti del corso (L. Consoli) |
| (paziente, scena) | img/paziente-donna-78.jpg, img/caso-8-ingresso.jpg | Paziente e arrivo in PS | Generate con IA (Figma Weave, Nano Banana 2.1) |

Non usate, perché portano il marchio di altri ospedali o sembrano figure di altri: clip «ritenzione gastrica» (Medizin 1, Uni Erlangen), pneumatosi (Albertinen-Krankenhaus Hamburg, sonographiebilder.de), pannello A-D sull'ansa ischemica, fegato Samsung RS80A, immagine «Clip 2» dell'ernia (sembra generata con IA).

## Candidati già verificati in ALS_IRC, non ancora copiati qui (utili per i casi)
- FAST positiva Morison **in movimento** (oggi abbiamo solo un'immagine fissa): Gillman et al., CC BY 2.0, https://commons.wikimedia.org/wiki/File:Clinician-performed-resuscitative-ultrasonography-for-the-initial-evaluation-and-resuscitation-of-1757-7241-17-34-S1.ogv
- PNX, doppio lung point: Volpicelli et al., CC BY 2.0, https://commons.wikimedia.org/wiki/File:Unusual-new-signs-of-pneumothorax-at-lung-ultrasound-2036-7902-5-10-S1.ogv
- PNX M-mode codice a barre: pubblico dominio, https://commons.wikimedia.org/wiki/File:Barcode-Zeichen.jpg
- Linee B da contusione: Ami Kurzweil, CC BY 4.0, https://commons.wikimedia.org/wiki/File:B_Lines_on_that_Flail_MV_case_crop-pmcvs_normal_(edited).webm
- Linee B / code di cometa, consolidamento, versamento pleurico: Gillman & Kirkpatrick, CC BY 2.0 (Scand J Trauma Resusc Emerg Med 2012;20:18, filmati S3, S5, S7)
- Tamponamento parasternale / collasso atrio destro: Ben Smith, CC BY 4.0 (`Uotw78.webm`, `Uotw78b_(convert-video-online.com).webm`)
- Basi polmonari (aggiunte il 13/12/2026, licenze verificate lo stesso giorno: per Commons campi `LicenseShortName`/`Artist` della pagina del file; per The POCUS Atlas il link «Content License» del sito, CC BY-NC 4.0; i codici `base-*` sono proposti, da inserire in `LIB`). Alternative non copiate in `clip/`:
  - Versamento pleurico sinistro con milza e tralci di fibrina (312×240, bassa risoluzione): Heller T, Wallrauch C, Goblirsch S, Brunetti E, CC BY 2.0, https://commons.wikimedia.org/wiki/File:Focused-assessment-with-sonography-for-HIV-associated-tuberculosis-(FASH)-a-short-protocol-and-a-2036-7902-4-21-S4.ogv
  - Versamento pleurico sopra il diaframma, lato non dichiarato (data esame 2009May02 visibile): Gillman L, Kirkpatrick A, CC BY 2.0, https://commons.wikimedia.org/wiki/File:Portable-bedside-ultrasound-the-visual-stethoscope-of-the-21st-century-1757-7241-20-18-S7.ogv
  - Polmone che si espande nel versamento, lato non dichiarato: Frank Ackermann, CC BY-SA 3.0, https://commons.wikimedia.org/wiki/File:LungandEffusion.ogv
  - Base destra normale (fegato, diaframma, colonna che si interrompe; scritte «BELLEVUE ED», data): The POCUS Atlas, CC BY-NC 4.0, https://www.thepocusatlas.com/lung («Pleural Space»)
