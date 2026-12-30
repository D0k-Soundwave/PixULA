## Motivi e retinatura

Una cella con due colori non ha toni intermedi. Per suggerirne uno si
intrecciano i due colori disponibili lasciando che l’occhio li fonda, e la
libreria di motivi esiste per darti tessere che lo fanno a intensità note.

Per usarne una, attiva **Usa motivo** in uno strumento che lo offre – il
riempimento e il pennello lo fanno entrambi – e scegli una tessera dal pannello
dei motivi. Lo strumento Motivo disegna sempre con un motivo. Il pannello resta
aperto finché l’opzione è attiva. Anche lo strumento Sfumatura può sfumare un
motivo: imposta il suo **Pennello sfumato** su Motivo.

**Usa motivo con il pennello.** Il pennello tondo e quello quadrato possono scoprire un motivo invece di dipingere in tinta piena. Spunta **Usa motivo** nelle opzioni e si apre il pannello Libreria di motivi. Il motivo resta fisso rispetto all’immagine, come se fosse già sotto, quindi i tratti separati o sovrapposti si uniscono senza giunture. Sostituisce ciò che c’era, tranne nelle modalità XOR, che non toccano gli spazi vuoti del motivo. Il pulsante destro cancella come al solito. Finché non scegli una tessera, il pennello dipinge in tinta piena.

**Mantieni sfondo.** Finché uno strumento disegna con un motivo, le sue opzioni offrono anche **Mantieni sfondo**. Spuntala e il motivo viene disegnato sopra la tua immagine: si aggiungono solo i suoi pixel d’inchiostro e gli spazi vuoti non toccano ciò che c’è. È un’unica impostazione per il pennello, Motivo, Sfumatura e il riempimento, e per l’applicazione a tutta la tela. Ogni cella mantiene i propri valori di Carta, Luminosità e Lampeggio. Una cella però può avere un solo Inchiostro, quindi l’inchiostro già presente in una cella toccata prende l’Inchiostro del motivo, e il motivo prende la Luminosità di quella cella. Le modalità con un colore per ogni pixel non hanno questo limite.

Le tessere chiamate `density-NN` sono generate, e il numero è la proporzione
reale di pixel d’inchiostro nella tessera: `density-25` ha inchiostro in un
quarto dei suoi pixel. Le
famiglie mezzatinta e rumore coprono la stessa gamma di grigi con una texture
diversa, così puoi cambiare l’aspetto di una tonalità senza cambiarne la
scurezza.

Puoi anche disegnare le tue tessere nell’Editor di motivi e tenerle nella tua
libreria accanto a queste.

**Da immagine.** Il pulsante **Da immagine...** nel pannello dei motivi crea un riempimento da un file immagine (PNG, JPG, GIF o BMP). Una finestra mostra la tessera come si ripeterà e offre Luminosità, Contrasto, Scala, Dimensione della tessera (quadrato di 8, 16 o 32 pixel) e gli stessi 31 metodi di dithering dell'importazione; il predefinito è Floyd-Steinberg. **Nessun dithering**, in cima all'elenco, divide semplicemente in bianco e nero, senza punti. Le parti scure dell'immagine diventano pixel d'inchiostro. OK aggiunge la tessera alla tua libreria col nome del file - un secondo file con lo stesso nome diventa "nome 2" e non sostituisce mai il primo - e la imposta come motivo corrente, pronto per il riempimento e il pennello a motivo.

{{patterns}}
