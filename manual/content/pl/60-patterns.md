## Wzory i dithering

Komórka z dwoma kolorami nie ma półtonu. Aby go zasugerować, przeplata się dwa
dostępne kolory i pozwala oku je zmieszać, a biblioteka wzorów daje kafle, które
robią to ze znaną intensywnością.

Aby użyć kafla, włącz **Użyj wzoru** w narzędziu, które to oferuje – robią to
wypełnienie i pędzel – i wybierz kafel w panelu wzorów. Narzędzie Wzór zawsze
rysuje wzorem. Panel jest otwarty, dopóki opcja jest włączona. Narzędzie
Zanikanie też może rysować wzorem: ustaw jego **Pędzel zanikający** na Wzór.

**Użyj wzoru w pędzlu.** Okrągły i kwadratowy pędzel może odsłaniać wzór zamiast malować pełnym kolorem. Zaznacz **Użyj wzoru** w jego opcjach, a otworzy się panel Biblioteka wzorów. Wzór jest przypięty do obrazu, jakby już pod nim leżał, więc osobne i nakładające się pociągnięcia łączą się bez szwu. Zastępuje to, co tam było, z wyjątkiem trybów XOR, które nie ruszają przerw we wzorze. Prawy przycisk czyści jak zwykle. Dopóki nie wybierzesz kafla, pędzel maluje pełnym kolorem.

**Zachowaj tło.** Gdy narzędzie rysuje wzorem, w jego opcjach jest też **Zachowaj tło**. Zaznacz je, a wzór zostanie narysowany na twoim obrazie: dochodzą tylko jego piksele tuszu, a przerwy nie ruszają tego, co tam jest. To jedno wspólne ustawienie dla pędzla, narzędzi Wzór i Zanikanie, wypełnienia oraz zastosowania wzoru na całym płótnie. Każda komórka zachowuje własny Papier, Jasność i Miganie. Komórka może jednak mieć tylko jeden Tusz, więc tusz, który już jest w dotkniętej komórce, zmienia się na Tusz wzoru, a wzór przejmuje Jasność tej komórki. Tryby z osobnym kolorem każdego piksela nie mają tego ograniczenia.

Kafle o nazwach `density-NN` są generowane, a liczba to rzeczywisty udział
pikseli tuszu w kaflu: `density-25` ma tusz w jednej czwartej swoich pikseli. Rodziny półtonów i szumu
pokrywają ten sam zakres szarości z inną fakturą, więc możesz zmienić wygląd
odcienia bez zmiany jego ciemności.

Możesz też rysować własne kafle w Edytorze wzorów i trzymać je we własnej
bibliotece obok tych.

**Z obrazu.** Przycisk **Z obrazu...** w panelu wzorów tworzy wypełnienie z pliku obrazu (PNG, JPG, GIF lub BMP). Okno pokazuje kafelek tak, jak będzie się powtarzał, i oferuje Jasność, Kontrast, Skalowanie, Rozmiar kafelka (kwadrat 8, 16 lub 32 pikseli) oraz te same 31 metod ditheringu co import; domyślnie Floyd-Steinberg. **Bez ditheringu** na górze listy po prostu dzieli obraz na czerń i biel, bez kropek. Ciemne części obrazu stają się pikselami tuszu. OK dodaje kafelek do twojej biblioteki pod nazwą pliku - drugi plik o tej samej nazwie staje się "nazwa 2" i nigdy nie zastępuje pierwszego - i ustawia go jako bieżący wzór, gotowy do wypełniania i pędzla wzoru.

{{patterns}}
