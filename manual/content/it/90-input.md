## Mouse, penna e tocco

### Mouse

Il tasto sinistro disegna pixel d’inchiostro e il destro pixel di carta. Maiusc e
clic destro aprono il menu dell’area di disegno, che è il modo di raggiungere
taglia, copia e incolla mentre uno strumento usa il tasto destro per disegnare.

Quando c'è una selezione, il menu dell'area di disegno può anche rifletterla, ruotarla e invertirla, cambiarne gli attributi e salvarla. Con lo strumento Selezione basta un clic destro per aprirlo.

Tieni premuto **X** mentre trascini per mantenere pennello, gomma, forma o figura su una linea orizzontale, oppure **Y** per una verticale. La linea passa per il punto in cui hai premuto il pulsante (o il tasto); premi l'altro tasto per voltare angolo e rilascia per disegnare di nuovo liberamente. Un tocco su **X** senza trascinare scambia ancora Inchiostro e Carta, ora quando rilasci il tasto.

Tieni premuto **Alt** e fai clic per prendere i colori sotto il puntatore senza lasciare lo strumento; rilascia Alt e continua a disegnare. Nelle modalità Layer 2 e LoRes il pulsante sinistro prende l'Inchiostro e il destro la Carta. I tasti **[** e **]** rendono più piccoli e più grandi il pennello, la gomma o una linea. Ogni strumento conserva le sue impostazioni, anche dopo aver chiuso PixULA.

### Penna

La punta della penna disegna con lo strumento selezionato e non si può
riassegnare. Tutti gli altri controlli della penna sì, in
**Preferenze > Penna**.

Di serie il pulsante laterale disegna pixel di carta, come il tasto destro del
mouse, e il gommino cancella. L’elenco delle Preferenze offre anche il
contagocce, lo spostamento della vista, annulla, ripeti, lo scambio di Inchiostro e Carta,
il menu dell’area di disegno e il ritorno allo strumento precedente.

La pressione cambia dimensione e flusso del pennello nella misura che imposti.
L’inclinazione viene usata quando la penna la comunica.

![La finestra Preferenze, con la sezione della penna](img/dialog-preferences.png)

*Preferenze. La sezione della penna assegna ogni controllo del tuo stilo; la
prova della penna sotto indica ciò che il browser riceve davvero.*

Se un pulsante sembra non fare nulla, prova la **Prova della penna**. Premi
ogni parte della penna contro il riquadro e si illuminerà ciò che il browser
riceve. I driver delle tavolette variano in ciò che lasciano passare – un
secondo pulsante laterale, in particolare, spesso non arriva affatto al browser
– e questa prova ti dice cosa fa il tuo.

{{pen}}

### Tocco

Un dito può fare tutto ciò che fa un mouse, e puoi disattivare il disegno con il
dito mantenendo il resto. Due dita spostano la vista e zoomano con il pizzico, e
una pressione prolungata apre il menu dell’area di disegno. Appoggiare due dita
non lascia segni sull’immagine e non tocca una selezione.

Tre regole distinte impediscono a una mano appoggiata di rovinare un tratto:

- Un tocco che arriva mentre una penna o un tasto del mouse è già premuto viene
  ignorato. È la mano che regge il dispositivo, non una seconda persona che
  disegna.
- Anche un tocco che arriva poco dopo l’ultimo rilevamento della penna viene
  ignorato. La durata di questa finestra la decidi tu; il valore predefinito è
  mezzo secondo.
- Il disegno al tocco si può disattivare del tutto, lasciando al tocco lo
  spostamento e lo zoom.

Quest’ultima impostazione sta nella barra di stato invece che nelle
Preferenze, perché è quella che più probabilmente vorrai cambiare a metà
disegno. Mostra sempre il suo stato, e un clic lo cambia.

Un tocco rifiutato non fa assolutamente nulla: non sposta nemmeno la vista. Un
palmo vagante che facesse scorrere la vista a metà tratto non sarebbe meglio di
uno che ci disegnasse sopra.
