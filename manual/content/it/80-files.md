## File

Ci sono due cose diverse che puoi salvare, ed è importante scegliere quella
giusta.

**Un progetto** conserva il lavoro come l’hai lasciato: ogni livello, la
tavolozza, la modalità schermo, i tuoi strumenti e le loro impostazioni,
l’immagine di riferimento e il punto che stavi guardando. È un file `.pixula`,
scritto da **File > Salva progetto**, ed è quello da usare finché un’immagine è
in lavorazione.

Un progetto che contiene un’animazione viene salvato in un modo più recente che comprime ogni fotogramma una sola volta, quindi non si apre in PixULA 0.1.0-beta.2 o precedenti. Un progetto senza animazione si apre in ogni versione.

**Un’immagine** è un solo schermo appiattito in un formato che un altro
programma comprende: un `.scr` per un emulatore, un `.png` da mostrare, un
`.tap` da caricare sull’hardware reale. Li scrive **File > Salva immagine con
nome**. Contengono l’immagine e nient’altro, che è ciò che vuoi quando consegni
il risultato, e non ciò che vuoi se intendi continuare a lavorarci. L'ultimo formato usato è il primo di quell'elenco.

Un formato in cui la modalità schermo attuale non si può salvare è in grigio in
quell’elenco. Puntalo, o toccalo su uno schermo touch, e indica le modalità
schermo in cui si può salvare.

### Importare un'immagine

Aprendo una foto o un'altra immagine (PNG, JPG, GIF, BMP) si vedono affiancate tre conversioni - Nitida, Morbida e Piatta - e si clicca su quella che piace. Quella scelta è mostrata in grande accanto. La Morbida è quella che trasforma le sfumature in pixel d'inchiostro e di carta, e l'elenco **Dithering** sotto le anteprime sceglie come: il predefinito è il Floyd-Steinberg proprio dell'importazione, e l'elenco offre anche gli altri 30 metodi di ZX Paintbrush - soglie, diffusione dell'errore, matrici di Bayer, punti raggruppati e supercelle. Scegliere un metodo ridisegna Morbida, e anche Nitida una volta scelto un metodo (Piatta non fa mai dithering). Per abbinare i colori direttamente, senza alcun motivo, scegli **Nessun dithering** in cima all'elenco: ogni pixel prende semplicemente il colore consentito più vicino, in Morbida e in Nitida. I metodi ordinati proseguono attraverso le celle di attributi, così il motivo corre su tutta l'immagine; la diffusione dell'errore resta dentro ogni cella, perché ogni cella ha i suoi due colori. Nelle modalità Layer 2 e LoRes l'elenco funziona anch'esso: ogni pixel è messo tra i suoi due colori di tavolozza più vicini e tutta l'immagine è un unico blocco, quindi la diffusione dell'errore corre su tutta l'immagine.

I controlli **Posizionamento** accanto stabiliscono dove sta l'immagine sullo schermo: sono gli stessi del pannello Riferimento. **Adatta** la mostra tutta con bande nere, **Riempi** copre lo schermo e taglia ciò che avanza, **Estendi** la porta alla dimensione esatta dello schermo qualunque sia la sua forma e **Centra** la rimette al centro. **Scala** la ingrandisce attorno al suo centro (sotto zero è specchiata), **Rotazione** la ruota, i campi **Spostamento** e il pad direzionale la muovono di un pixel alla volta, e **Capovolgi H** e **Capovolgi V** la specchiano. Le anteprime seguono ogni modifica, e ciò che l'immagine lascia scoperto diventa nero. Se è caricata un'immagine di riferimento, **Usa il posizionamento del riferimento** mette l'importazione esattamente dove si trova il riferimento: prima allinea una foto sopra il disegno come riferimento, poi importala in quel punto.

### Immagini e animazioni GIF

Una GIF con più di un fotogramma aggiunge una riga sotto le anteprime. **Tutti i fotogrammi** crea un'animazione dello schermo sul livello corrente, con ogni fotogramma visibile quanto nella GIF, con la precisione di 1/50 s. **Solo questo fotogramma** apre il fotogramma mostrato come immagine fissa: sceglilo con il cursore e le anteprime lo seguono.

La conversione, il dithering, il posizionamento e le altre impostazioni valgono per tutti i fotogrammi, e nelle modalità con una propria tavolozza se ne crea una sola per tutti. Il numero di fotogrammi non ha limiti; una GIF lunga richiede solo più tempo, e **Annulla** la ferma lasciando intatta la tua immagine. Gli altri livelli restano come sono e appaiono uguali in ogni fotogramma. Un solo Annulla toglie l'intera animazione.

Un'immagine salvata come GIF resta come la vedi: il Flash lampeggia e un'immagine GigaScreen alterna i suoi due schermi. Per salvare un'animazione scegli **Animazione > Esporta animazione > GIF animata**.

### Incollare un'immagine da un altro programma

Copia un'immagine in un altro programma, o cattura lo schermo, poi premi Ctrl+V o scegli **Modifica > Incolla**. Ciò che hai copiato dentro PixULA viene incollato per primo. Si apre la stessa finestra di quando si apre un'immagine, con le stesse scelte, compreso **Nessun dithering**. L'immagine parte alla propria dimensione, nella selezione o nell'angolo in alto a sinistra; se è più grande dello schermo, viene adattata. Quando accetti diventa un timbro fluttuante con i propri attributi: trascinalo dove vuoi e posalo. Le parti trasparenti, e tutto ciò che l'immagine non copre, lasciano intatto il disegno. Imposta dimensione e rotazione nella finestra, perché un timbro con attributi propri non si può più ridimensionare né ruotare.

Un'immagine incollata usa la tavolozza che lo schermo ha già, e in Timex Hi-res i due colori dello schermo. Per dare a un'immagine una tavolozza propria, aprila invece come file. Per un timbro di un solo colore, imposta **Attributi** nel pannello Trasformazione su Solo pixel. Per far vedere il disegno tra i pixel d'inchiostro, imposta **Pixel di carta** su Lascia lo sfondo.

### Salvare una parte di un'immagine

**File > Salva selezione come** elenca gli stessi formati di Salva immagine come, ciascuno aperto solo se la selezione gli si addice. PNG, BMP, GIF e JPEG accettano qualunque rettangolo. ZXP, SEV, ZED, ASM, C, BIN e ATR accettano celle di attributi intere: la selezione viene prima adattata alle celle e la barra di stato lo dice. ColorTiles accetta tessere intere da 16x16. I formati che sono un dump di uno schermo intero (SCR, nastri, MLT e simili) sono aperti solo quando la selezione è lo schermo intero. ASM, C, BIN e ATR scrivono la parte riga per riga: la bitmap come blocco di byte per riga, dall'alto in basso, e gli attributi un byte per cella; lo fanno nelle modalità classica, multicolor e ULAplus. Una selezione a mano libera o ellittica salva il suo rettangolo di contenimento. Un formato chiuso dice perché quando lo indichi. Salva immagine come salva l'immagine intera e ignora la selezione.

### Una nuova immagine da una selezione

**Modifica > Nuova immagine dalla selezione** trasforma la selezione nell'immagine intera. La selezione viene prima adattata a celle intere. Chiede prima di fare qualcosa, e Ctrl+Z restituisce la vecchia immagine. Tutti i livelli restano, ritagliati a quel blocco, che passa in alto a sinistra; il resto è vuoto, e lo sfondo lì è Carta bianca. La modalità schermo resta la stessa e l'immagine diventa senza titolo, così il Salva successivo chiede un nome.

### Salvataggio automatico e backup

PixULA può salvare il lavoro nella memoria del browser ogni pochi minuti e
riproportelo se una sessione finisce male. È disattivato finché non scegli la
frequenza: imposta **Salvataggio automatico ogni (minuti, 0 = disattivato)**
nelle Preferenze, sotto Generale.
Dopo ogni salvataggio automatico la riga in alto dice **Salvato autom.** e l'ora; se non è riuscito, dice **Non salvato**.

Puoi anche scegliere una cartella sul disco, e ogni salvataggio automatico vi
scriverà una versione numerata: `picture V1.pixula`, `picture V2.pixula` e così
via. La numerazione viene riletta dalla cartella ogni volta, quindi riaprire
un’immagine continua la sequenza invece di ripartire da V1, e due sessioni
sulla stessa immagine condividono un’unica serie di versioni. Imposta quante
conservarne nelle Preferenze; il valore predefinito è 20.

Una cosa da sapere. Un browser non riapre una cartella scelta in una sessione
precedente senza la tua conferma, e il timer del salvataggio automatico non può
chiederla al posto tuo. Quindi il primo backup dopo un ricaricamento si ferma e
ti aspetta. Le Preferenze hanno un pulsante **Riprendi i backup**, e premerlo è
la conferma che il browser aspetta.

{{formats}}
