## Maus, Stift und Berührung

### Maus

Die linke Taste zeichnet Tintenpixel, die rechte Papierpixel. Umschalt und
Rechtsklick öffnen das Leinwandmenü – so erreichen Sie Ausschneiden, Kopieren
und Einfügen, während ein Werkzeug die rechte Taste zum Zeichnen verwendet.

Ist etwas ausgewählt, kann das Menü der Zeichenfläche es auch spiegeln, drehen und invertieren, seine Attribute ändern und es speichern. Mit dem Werkzeug Auswahl öffnet ein einfacher Rechtsklick dieses Menü.

Halten Sie beim Ziehen **X**, damit Pinsel, Radierer, Form oder Figur auf einer waagerechten Linie bleiben, oder **Y** für eine senkrechte. Die Linie verläuft durch den Punkt, an dem Sie die Maustaste gedrückt haben (oder die Taste); mit der anderen Taste knicken Sie ab, und nach dem Loslassen zeichnen Sie wieder frei. Ein kurzes Tippen auf **X** ohne Ziehen tauscht weiterhin Tinte und Papier, jetzt beim Loslassen der Taste.

Halten Sie **Alt** und klicken Sie, um die Farben unter dem Zeiger aufzunehmen, ohne Ihr Werkzeug zu verlassen; lassen Sie Alt los und zeichnen Sie weiter. In den Modi Layer 2 und LoRes nimmt die linke Taste die Tinte und die rechte das Papier. Die Tasten **[** und **]** machen Pinsel, Radierer oder Linie kleiner und größer. Jedes Werkzeug behält seine Einstellungen, auch wenn Sie PixULA schließen und wiederkommen.

### Stift

Die Stiftspitze zeichnet mit dem gewählten Werkzeug und lässt sich nicht
umbelegen. Jedes andere Bedienelement des Stifts schon, unter
**Einstellungen > Stift**.

Ab Werk zeichnet die Seitentaste Papierpixel, wie die rechte Maustaste, und das
Radierende radiert. Die Liste in den Einstellungen bietet außerdem Pipette,
Ansicht verschieben, Rückgängig, Wiederholen, Tinte und Papier tauschen, das Leinwandmenü
und die Rückkehr zum vorigen Werkzeug.

Der Druck verändert Pinselgröße und Fluss um ein Maß, das Sie festlegen. Die
Neigung wird genutzt, wo der Stift sie meldet.

![Der Dialog Einstellungen mit dem Stift-Abschnitt](img/dialog-preferences.png)

*Einstellungen. Der Stift-Abschnitt belegt jedes Bedienelement Ihres Stifts;
der Stifttest darunter meldet, was der Browser tatsächlich empfängt.*

Scheint eine Taste nichts zu tun, versuchen Sie den **Stifttest**. Drücken Sie
jeden Teil des Stifts auf das Feld, und es leuchtet auf, was immer der Browser
empfängt. Tablet-Treiber unterscheiden sich darin, was sie durchlassen – vor
allem eine zweite Seitentaste erreicht den Browser oft gar nicht –, und dieser
Test zeigt Ihnen, was Ihrer tut.

{{pen}}

### Berührung

Ein Finger kann alles, was eine Maus kann, und Sie können das Zeichnen damit
abschalten und den Rest behalten. Zwei Finger verschieben die Ansicht und zoomen
mit der Pinch-Geste, und langes Drücken öffnet das Leinwandmenü. Zwei
aufgesetzte Finger hinterlassen keine Spur im Bild und lassen eine Auswahl
unberührt.

Drei getrennte Regeln verhindern, dass eine aufliegende Hand einen Strich
verdirbt:

- Eine Berührung, während bereits ein Stift oder eine Maustaste gedrückt ist,
  wird ignoriert. Das ist die Hand, die das Gerät hält, nicht eine zweite
  Person, die zeichnet.
- Eine Berührung kurz nachdem der Stift zuletzt erkannt wurde, wird ebenfalls
  ignoriert. Die Länge dieses Fensters legen Sie fest; Standard ist eine halbe
  Sekunde.
- Zeichnen per Berührung lässt sich ganz abschalten; Verschieben und Zoomen
  bleiben dann erhalten.

Die letzte Einstellung liegt in der Statusleiste statt in den Einstellungen,
weil man sie am ehesten mitten im Bild ändern will. Sie zeigt ihren Zustand
jederzeit an, und ein Klick ändert ihn.

Eine abgewiesene Berührung bewirkt gar nichts – sie verschiebt auch nicht die
Ansicht. Ein verirrter Handballen, der mitten im Strich die Ansicht verschiebt,
wäre nicht besser als einer, der darauf zeichnet.
