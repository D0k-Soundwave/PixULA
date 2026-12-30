## Fișiere

Puteți salva două lucruri diferite și contează la care apelați.

**Un proiect** păstrează munca așa cum ați lăsat-o: fiecare strat, paleta, modul
de ecran, instrumentele și setările lor, imaginea de referință și locul în care
priveați. Este un fișier `.pixula`, scris de **Fișier > Salvează proiectul**, și
pe el îl folosiți cât timp o imagine este încă în lucru.

Un proiect care conține o animație este salvat într-un mod mai nou, care comprimă fiecare cadru o singură dată, așa că nu se deschide în PixULA 0.1.0-beta.2 sau mai vechi. Un proiect fără animație se deschide în orice versiune.

**O imagine** este un singur ecran aplatizat într-un format pe care alt program
îl înțelege – un `.scr` pentru un emulator, un `.png` de arătat, un `.tap` de
încărcat pe hardware real. **Fișier > Salvează imaginea ca** le scrie. Conțin
imaginea și nimic altceva, ceea ce vreți când predați rezultatul, și nu ce vreți
dacă intenționați să lucrați mai departe la ea. Ultimul format folosit este primul în listă.

Un format în care modul de ecran curent nu poate fi salvat apare estompat în
acea listă. Indicați-l cu mouse-ul sau atingeți-l pe un ecran tactil, iar el
numește modurile de ecran în care poate fi salvat.

### Importul unei imagini

Deschiderea unei fotografii sau a altei imagini (PNG, JPG, GIF, BMP) arată trei conversii una lângă alta - Clară, Fină și Plată - iar tu o alegi cu un clic pe cea care îți place. Cea aleasă este afișată mare alături. Fină este cea care transformă nuanțele în pixeli de cerneală și de hârtie, iar lista **Dither** de sub previzualizări alege cum: implicit este Floyd-Steinberg propriu al importului, iar lista oferă și celelalte 30 de metode ZX Paintbrush - praguri, difuzia erorii, matrice Bayer, puncte grupate și supercelule. Alegerea unei metode redesenează Fină, și Clară după ce ai ales una (Plată nu face niciodată dither). Ca să potrivești culorile direct, fără niciun model, alege **Fără dither** din capul listei: fiecare pixel ia pur și simplu cea mai apropiată culoare permisă, în Fină și în Clară. Metodele ordonate continuă peste celulele de atribute, deci modelul străbate toată imaginea; difuzia erorii rămâne în interiorul fiecărei celule, fiindcă fiecare celulă are cele două culori ale ei. În modurile Layer 2 și LoRes lista funcționează și ea: fiecare pixel este pus între cele mai apropiate două culori din paletă, iar toată imaginea este un singur bloc, deci difuzia erorii străbate toată imaginea.

Comenzile **Poziționare** de alături stabilesc unde stă imaginea pe ecran - sunt aceleași ca în panoul Referință. **Încadrează** o arată întreagă cu benzi negre, **Umple** acoperă ecranul și taie ce depășește, **Întindere** o aduce exact la dimensiunea ecranului, oricare ar fi forma ei, iar **Centrează** o readuce la mijloc. **Scalare** o mărește în jurul centrului ei (sub zero este oglindită), **Rotire** o rotește, câmpurile **Decalaj** și butonul de direcție o mută câte un pixel, iar **Răsturnare orizontală** și **Răsturnare verticală** o oglindesc. Previzualizările urmăresc fiecare schimbare, iar ce lasă imaginea neacoperit devine negru. Dacă este încărcată o imagine de referință, **Folosește poziționarea referinței** așază importul exact acolo unde stă referința: aliniază mai întâi o fotografie peste desen ca referință, apoi import-o în acel loc.

### Imagini și animații GIF

Un GIF cu mai mult de un cadru adaugă un rând sub previzualizări. **Toate cadrele** face o animație de ecran pe stratul curent, fiecare cadru fiind afișat la fel de mult ca în GIF, cu o precizie de 1/50 s. **Doar acest cadru** deschide cadrul afișat ca imagine statică: alege-l cu glisorul, iar previzualizările îl urmează.

Conversia, ditheringul, plasarea și celelalte setări se aplică tuturor cadrelor, iar în modurile cu paletă proprie se face o singură paletă pentru toate. Numărul de cadre nu este limitat; un GIF lung doar durează mai mult, iar **Anulează** îl oprește fără să-ți atingă imaginea. Celelalte straturi rămân cum sunt și arată la fel în fiecare cadru. O singură anulare retrage toată animația.

O imagine salvată ca GIF rămâne așa cum o vezi: Flash clipește, iar o imagine GigaScreen alternează între cele două ecrane ale ei. Pentru a salva o animație, alege **Animație > Exportă animația > GIF animat**.

### Lipirea unei imagini din alt program

Copiază o imagine în alt program sau fă o captură de ecran, apoi apasă Ctrl+V sau alege **Editare > Lipește**. Ce ai copiat în interiorul PixULA se lipește cu prioritate. Se deschide aceeași fereastră ca la deschiderea unei imagini, cu aceleași opțiuni, inclusiv **Fără dither**. Imaginea începe la dimensiunea ei, la selecție sau în colțul din stânga sus; una mai mare decât ecranul este încadrată în el. După ce accepți, devine o ștampilă plutitoare cu atributele ei proprii: trage-o unde vrei și așaz-o. Părțile transparente și tot ce nu acoperă imaginea lasă desenul neatins. Stabilește dimensiunea și rotirea în fereastră, fiindcă o ștampilă cu atribute proprii nu mai poate fi redimensionată sau rotită după aceea.

O imagine lipită folosește paleta pe care ecranul o are deja, iar în Timex Hi-res cele două culori ale ecranului. Ca să dai unei imagini o paletă proprie, deschide-o ca fișier. Pentru o ștampilă într-o singură culoare, pune **Atribute** din panoul Transformare pe Doar pixeli. Ca desenul să se vadă printre pixelii de cerneală, pune **Pixeli de hârtie** pe Păstrează fundalul.

### Salvarea unei părți dintr-o imagine

**Fișier > Salvează selecția ca** listează aceleași formate ca Salvează imaginea ca, fiecare deschis doar dacă selecția i se potrivește. PNG, BMP, GIF și JPEG primesc orice dreptunghi. ZXP, SEV, ZED, ASM, C, BIN și ATR primesc celule de atribute întregi: selecția este mai întâi potrivită la celule, iar bara de stare spune asta. ColorTiles primește plăci întregi de 16x16. Formatele care sunt o copie a unui ecran întreg (SCR, benzi, MLT și altele asemenea) sunt deschise doar când selecția este ecranul întreg. ASM, C, BIN și ATR scriu partea rând cu rând: bitmapul ca bloc de octeți pe rând, de sus în jos, iar atributele un octet pe celulă; fac asta în modurile clasic, multicolor și ULAplus. O selecție de mână liberă sau eliptică salvează dreptunghiul ei de încadrare. Un format închis spune de ce când îl indici. Salvează imaginea ca salvează întreaga imagine și ignoră selecția.

### O imagine nouă dintr-o selecție

**Editare > Imagine nouă din selecție** face din selecție întreaga imagine. Selecția este mai întâi potrivită la celule întregi. Întreabă înainte să facă ceva, iar Ctrl+Z aduce înapoi imaginea veche. Toate straturile rămân, tăiate la acel bloc, care trece în colțul stânga-sus; restul este gol, iar fundalul de acolo este Hârtie albă. Modul de ecran rămâne același, iar imaginea devine fără nume, deci următorul Salvează cere un nume.

### Salvare automată și copii de rezervă

PixULA vă poate salva munca în spațiul de stocare al browserului la fiecare
câteva minute și v-o poate oferi înapoi dacă o sesiune se termină prost. E oprit
până alegeți frecvența: setați **Salvare automată la fiecare (minute, 0 =
oprit)** în Preferințe, la General.
După fiecare salvare automată rândul de sus arată **Salvat automat** și ora; dacă nu a reușit, arată **Nesalvat**.

Puteți alege și un folder pe disc, iar fiecare salvare automată va scrie în el o
versiune numerotată – `picture V1.pixula`, `picture V2.pixula` și așa mai
departe. Numerotarea este citită din folder de fiecare dată, așa că redeschiderea
unei imagini continuă secvența în loc să reînceapă de la V1, iar două sesiuni pe
aceeași imagine împart un singur set de versiuni. Setați câte să păstrați în
Preferințe; valoarea implicită este 20.

Un lucru de așteptat. Un browser nu redeschide un folder ales într-o sesiune
anterioară fără confirmarea dvs., iar temporizatorul salvării automate nu poate
cere în locul dvs. Așa că prima copie după o reîncărcare se oprește și vă
așteaptă. Preferințele au un buton **Reia copiile de rezervă**, iar apăsarea lui
este confirmarea pe care o așteaptă browserul.

{{formats}}
