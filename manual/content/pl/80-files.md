## Pliki

Można zapisać dwie różne rzeczy i ważne jest, po którą sięgnąć.

**Projekt** zachowuje pracę tak, jak ją zostawiłeś: każdą warstwę, paletę, tryb
ekranu, narzędzia i ich ustawienia, obraz referencyjny i miejsce, na które
patrzyłeś. To plik `.pixula` zapisywany przez **Plik > Zapisz projekt** i
właśnie jego używaj, dopóki obraz jest w toku.

Projekt z animacją jest zapisywany nowszym sposobem, który pakuje każdą klatkę tylko raz, więc nie otworzy się w PixULA 0.1.0-beta.2 ani starszym. Projekt bez animacji otwiera się w każdej wersji.

**Obraz** to jeden spłaszczony ekran w formacie zrozumiałym dla innego
programu – `.scr` dla emulatora, `.png`, żeby komuś pokazać, `.tap` do
wczytania na prawdziwym sprzęcie. Zapisuje je **Plik > Zapisz obraz jako**.
Zawierają tylko obraz i nic więcej – to, czego chcesz, przekazując wynik, a nie
to, czego chcesz, jeśli zamierzasz dalej nad nim pracować. Ostatnio użyty format jest pierwszy na tej liście.

Format, w którym nie można zapisać bieżącego trybu ekranu, jest na tej liście
wyszarzony. Wskaż go albo dotknij na ekranie dotykowym, a poda tryby ekranu, w
których można go zapisać.

### Importowanie obrazu

Otwarcie zdjęcia lub innego obrazu (PNG, JPG, GIF, BMP) pokazuje obok siebie trzy konwersje - Ostrą, Gładką i Płaską - a ty klikasz tę, która ci się podoba. Wybrana jest pokazana obok w dużym rozmiarze. Gładka zamienia odcienie na piksele tuszu i papieru, a lista **Dithering** pod podglądami wybiera jak: domyślnie jest to własny Floyd-Steinberg importu, a lista oferuje też pozostałe 30 metod ZX Paintbrush - progi, dyfuzję błędu, macierze Bayera, punkty skupione i superkomórki. Wybór metody przerysowuje Gładką, a także Ostrą, gdy już jakąś wybrano (Płaska nigdy nie stosuje ditheringu). Aby dopasować kolory bezpośrednio, bez żadnego wzoru, wybierz **Bez ditheringu** na górze listy: każdy piksel dostaje po prostu najbliższy dozwolony kolor, w konwersji Gładkiej i Ostrej. Metody uporządkowane biegną dalej przez komórki atrybutów, więc wzór przebiega przez cały obraz; dyfuzja błędu zostaje wewnątrz każdej komórki, bo każda komórka ma swoje dwa kolory. W trybach Layer 2 i LoRes lista również działa: każdy piksel trafia między dwa najbliższe kolory palety, a cały obraz jest jednym blokiem, więc dyfuzja błędu biegnie przez cały obraz.

Ustawienia **Rozmieszczenie** obok decydują, gdzie obraz leży na ekranie - to te same ustawienia co w panelu Referencja. **Dopasuj** pokazuje cały obraz z czarnymi pasami, **Wypełnij** zakrywa ekran i obcina nadmiar, **Rozciągnij** dopasowuje go dokładnie do rozmiaru ekranu bez względu na kształt, a **Wyśrodkuj** przywraca go na środek. **Skala** powiększa go wokół środka (poniżej zera jest odbity), **Obrót** go obraca, pola **Przesunięcie** i krzyżak przesuwają go o piksel, a **Odbij poziomo** i **Odbij pionowo** go odbijają. Podglądy nadążają za każdą zmianą, a to, czego obraz nie zakrywa, staje się czarne. Gdy wczytany jest obraz referencyjny, **Użyj rozmieszczenia referencji** umieszcza import dokładnie tam, gdzie leży referencja: najpierw ustaw zdjęcie nad rysunkiem jako referencję, a potem zaimportuj je w tym miejscu.

### Obrazy i animacje GIF

GIF mający więcej niż jedną klatkę dodaje wiersz pod podglądami. **Wszystkie klatki** tworzy na bieżącej warstwie animację ekranu, w której każda klatka jest widoczna tak długo jak w GIF-ie, z dokładnością do 1/50 s. **Tylko ta klatka** otwiera pokazaną klatkę jako nieruchomy obraz: wybierz ją suwakiem, a podglądy za nią podążą.

Konwersja, dithering, położenie i pozostałe ustawienia dotyczą wszystkich klatek, a w trybach z własną paletą powstaje jedna paleta dla wszystkich. Liczba klatek nie jest ograniczona; długi GIF przetwarza się po prostu dłużej, a **Anuluj** przerywa to i zostawia obraz bez zmian. Pozostałe warstwy zostają takie, jakie są, i wyglądają tak samo w każdej klatce. Jedno cofnięcie usuwa całą animację.

Obraz zapisany jako GIF wygląda tak, jak go widzisz: Flash miga, a obraz GigaScreen przełącza się między swoimi dwoma ekranami. Aby zapisać animację, wybierz **Animacja > Eksportuj animację > Animowany GIF**.

### Wklejanie obrazu z innego programu

Skopiuj obraz w innym programie albo zrób zrzut ekranu, a potem naciśnij Ctrl+V lub wybierz **Edycja > Wklej**. To, co skopiowano wewnątrz PixULA, jest wklejane w pierwszej kolejności. Otwiera się to samo okno co przy otwieraniu obrazu, z tymi samymi opcjami, także **Bez ditheringu**. Obraz zaczyna w swoim własnym rozmiarze, w miejscu zaznaczenia albo w lewym górnym rogu; obraz większy od ekranu jest do niego dopasowywany. Po zatwierdzeniu staje się pływającą pieczątką z własnymi atrybutami: przeciągnij ją, gdzie chcesz, i postaw. Części przezroczyste i wszystko, czego obraz nie zakrywa, zostawiają twój rysunek bez zmian. Rozmiar i obrót ustaw w oknie, bo pieczątki z własnymi atrybutami nie da się potem skalować ani obracać.

Wklejony obraz używa palety, którą ekran już ma, a w trybie Timex Hi-res dwóch kolorów ekranu. Aby obraz dostał własną paletę, otwórz go jako plik. Aby pieczątka miała jeden kolor, ustaw **Atrybuty** w panelu Transformacja na Tylko piksele. Aby rysunek był widoczny między pikselami tuszu, ustaw **Piksele papieru** na Zostaw tło.

### Zapisywanie części obrazu

**Plik > Zapisz zaznaczenie jako** wylicza te same formaty co Zapisz obraz jako, każdy otwarty tylko wtedy, gdy zaznaczenie mu odpowiada. PNG, BMP, GIF i JPEG przyjmują dowolny prostokąt. ZXP, SEV, ZED, ASM, C, BIN i ATR przyjmują całe komórki atrybutów: zaznaczenie jest najpierw dopasowywane do komórek, o czym mówi pasek stanu. ColorTiles przyjmuje całe kafelki 16x16. Formaty będące zrzutem jednego całego ekranu (SCR, taśmy, MLT i podobne) są otwarte tylko wtedy, gdy zaznaczenie jest całym ekranem. ASM, C, BIN i ATR zapisują część wiersz po wierszu: bitmapę jako blok bajtów na wiersz od góry do dołu, a atrybuty po jednym bajcie na komórkę; robią to w trybach klasycznym, multicolor i ULAplus. Zaznaczenie odręczne lub eliptyczne zapisuje swój prostokąt obejmujący. Zamknięty format mówi dlaczego, gdy na niego wskażesz. Zapisz obraz jako zapisuje cały obraz i ignoruje zaznaczenie.

### Nowy obraz z zaznaczenia

**Edycja > Nowy obraz z zaznaczenia** zamienia zaznaczenie w cały obraz. Zaznaczenie jest najpierw dopasowywane do całych komórek. Pyta, zanim cokolwiek zrobi, a Ctrl+Z przywraca stary obraz. Wszystkie warstwy zostają i są przycięte do tego bloku, który przechodzi w lewy górny róg; reszta jest pusta, a tło tam to biały Papier. Tryb ekranu pozostaje ten sam, a obraz staje się bez nazwy, więc następny Zapis zapyta o nazwę.

### Autozapis i kopie zapasowe

PixULA może co kilka minut zapisywać pracę w pamięci przeglądarki i proponować
ją ponownie, jeśli sesja skończy się źle. Jest to wyłączone, dopóki nie wybierzesz
częstotliwości: ustaw **Autozapis co (minut, 0 = wyłączony)** w Preferencjach, w
zakładce Ogólne.
Po każdym autozapisie górna linia pokazuje **Autozapis** i godzinę; jeśli się nie udał, pokazuje **Brak autozapisu**.

Możesz też wybrać folder na dysku, a każdy autozapis zapisze tam numerowaną
wersję – `picture V1.pixula`, `picture V2.pixula` i tak dalej. Numeracja jest
za każdym razem odczytywana z folderu, więc ponowne otwarcie obrazu kontynuuje
serię zamiast zaczynać od V1, a dwie sesje nad tym samym obrazem dzielą jeden
zestaw wersji. Liczbę przechowywanych wersji ustawisz w Preferencjach;
domyślnie 20.

Jedna rzecz, której warto się spodziewać. Przeglądarka nie otworzy ponownie
folderu wybranego w poprzedniej sesji bez Twojego potwierdzenia, a zegar
autozapisu nie może zapytać za Ciebie. Pierwsza kopia po przeładowaniu
zatrzymuje się więc i czeka. W Preferencjach jest przycisk **Wznów kopie
zapasowe**, a jego naciśnięcie to potwierdzenie, na które czeka przeglądarka.

{{formats}}
