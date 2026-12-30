## Muster und Rastern

Eine Zelle mit zwei Farben hat keinen Zwischenton. Um einen anzudeuten,
verschränken Sie die beiden vorhandenen Farben und lassen das Auge sie mischen –
und die Musterbibliothek liefert dafür Kacheln in bekannter Stärke.

Um eine zu verwenden, schalten Sie **Muster verwenden** in einem Werkzeug ein,
das es anbietet – Füllen und der Pinsel tun es beide –, und wählen eine Kachel
aus dem Musterbereich. Das Werkzeug Muster zeichnet immer mit einem Muster. Der
Bereich ist geöffnet, solange die Option eingeschaltet ist. Auch das Werkzeug
Verlauf kann ein Muster auslaufen lassen: Stellen Sie seinen **Verlaufspinsel**
auf Muster.

**Muster verwenden beim Pinsel.** Der runde und der quadratische Pinsel können ein Muster freilegen, statt deckend zu malen. Schalten Sie in den Optionen **Muster verwenden** ein, und der Bereich Musterbibliothek öffnet sich. Das Muster ist fest mit dem Bild verbunden, als läge es schon darunter, daher schließen getrennte und überlappende Striche nahtlos aneinander an. Es ersetzt, was dort war, außer in den XOR-Modi, die die Lücken des Musters unberührt lassen. Die rechte Taste löscht wie gewohnt. Solange keine Kachel gewählt ist, malt der Pinsel deckend.

**Hintergrund behalten.** Solange ein Werkzeug mit einem Muster zeichnet, bieten seine Optionen auch **Hintergrund behalten**. Schalten Sie es ein, und das Muster wird über Ihr Bild gezeichnet: Nur seine Tintenpixel kommen hinzu, die Lücken lassen das Vorhandene unberührt. Es ist eine gemeinsame Einstellung für Pinsel, Muster, Verlauf und Füllen sowie für das Anwenden auf die ganze Leinwand. Jede Zelle behält ihr eigenes Papier, Hell und Blinken. Eine Zelle kann aber nur eine Tintenfarbe haben, daher nimmt vorhandene Tinte in einer berührten Zelle die Tintenfarbe des Musters an, und das Muster übernimmt die Hell-Einstellung dieser Zelle. Modi mit einer eigenen Farbe je Pixel haben diese Grenze nicht.

Die Kacheln namens `density-NN` sind erzeugt, und die Zahl ist der tatsächliche
Anteil an Tintenpixeln in der Kachel: `density-25` hat Tinte in einem Viertel seiner Pixel. Die Familien
Raster und Rauschen decken denselben Graubereich mit anderer Struktur ab, sodass
Sie das Aussehen eines Tons ändern können, ohne seine Helligkeit zu ändern.

Sie können auch eigene Kacheln im Muster-Editor zeichnen und sie in Ihrer
eigenen Bibliothek neben diesen aufbewahren.

**Aus Bild.** Die Schaltfläche **Aus Bild...** im Musterfeld macht aus einer Bilddatei (PNG, JPG, GIF oder BMP) eine Füllung. Ein Dialog zeigt die Kachel, wie sie sich wiederholt, und bietet Helligkeit, Kontrast, Skalierung, Kachelgröße (8, 16 oder 32 Pixel im Quadrat) und dieselben 31 Dithering-Verfahren wie der Import; Standard ist Floyd-Steinberg. **Kein Dithering** oben in der Liste trennt nur in Schwarz und Weiß, ohne Punkte. Die dunklen Teile des Bildes werden zu Tintenpixeln. OK legt die Kachel unter dem Dateinamen in Ihrer eigenen Bibliothek ab - eine zweite Datei mit gleichem Namen wird zu "Name 2" und ersetzt die erste nie - und macht sie zum aktuellen Muster, bereit für Füllen und Musterpinsel.

{{patterns}}
