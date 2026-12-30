## Fájlok

Kétféle dolgot menthetsz, és fontos, hogy a megfelelőhöz nyúlj.

**A projekt** úgy őrzi meg a munkádat, ahogy otthagytad: minden réteget, a
palettát, a képernyőmódot, az eszközeidet és beállításaikat, a referenciaképet
és azt, ahová néztél. Ez egy `.pixula` fájl, amelyet a **Fájl > Projekt
mentése** ír, és ezt érdemes használni, amíg egy kép még készül.

Az animációt tartalmazó projekt újabb módon mentődik, amely minden képkockát csak egyszer tömörít, ezért nem nyílik meg a PixULA 0.1.0-beta.2-es vagy régebbi változatában. Az animáció nélküli projekt minden változatban megnyílik.

**A kép** egyetlen összeolvasztott képernyő egy olyan formátumban, amelyet egy
másik program is ért – `.scr` emulátorhoz, `.png` megmutatáshoz, `.tap`
valódi hardveren való betöltéshez. Ezeket a **Fájl > Kép mentése másként** írja.
Csak a képet tartalmazzák, semmi mást – ezt akarod, ha továbbadod az
eredményt, de nem ezt, ha tovább akarsz dolgozni rajta. A legutóbb használt formátum áll a lista elején.

Az a formátum, amelybe a jelenlegi képernyőmód nem menthető, szürkén jelenik meg
ebben a listában. Mutass rá, vagy érintőképernyőn koppints rá, és megnevezi
azokat a képernyőmódokat, amelyekben menthető.

### Kép importálása

Egy fotó vagy más kép (PNG, JPG, GIF, BMP) megnyitásakor három átalakítás jelenik meg egymás mellett - Éles, Lágy és Lapos -, és arra kattintasz, amelyik tetszik. A kiválasztott mellettük nagyban látszik. A Lágy alakítja tinta- és papírpixelekké az árnyalatokat, és az előnézetek alatti **Raszterezés** lista dönti el, hogyan: alapértelmezés az import saját Floyd-Steinberg eljárása, a lista pedig a ZX Paintbrush másik 30 módszerét is kínálja - küszöbök, hibaterítés, Bayer-mátrixok, klaszterpontok és szupercellák. A módszer választása újrarajzolja a Lágyat, és az Élest is, ha már választottál módszert (a Lapos soha nem raszterez). Ha a színeket közvetlenül, minden minta nélkül szeretnéd megfeleltetni, válaszd a lista tetején a **Raszterezés nélkül** lehetőséget: minden pixel egyszerűen a legközelebbi megengedett színt kapja, a Lágy és az Éles átalakításnál is. A rendezett módszerek folytatódnak az attribútumcellák között, így a minta az egész képen végigfut; a hibaterítés minden cellán belül marad, mert minden cellának saját két színe van. A Layer 2 és LoRes üzemmódban a lista is működik: minden pixel a két legközelebbi palettaszín közé kerül, és az egész kép egy blokk, így a hibaterítés az egész képen végigfut.

A mellettük lévő **Elhelyezés** vezérlők adják meg, hol legyen a kép a képernyőn - ugyanazok, mint a Referencia panelen. Az **Igazítás** az egész képet mutatja fekete sávokkal, a **Kitöltés** befedi a képernyőt és levágja a túllógó részt, a **Nyújtás** pontosan a képernyő méretére nyújtja, alakjától függetlenül, a **Középre** pedig visszateszi középre. A **Méretezés** a középpontja körül nagyítja (nulla alatt tükrözve), a **Forgatás** elforgatja, az **Eltolás** mezők és az iránygomb pixelenként mozgatják, a **Tükrözés vízszintesen** és a **Tükrözés függőlegesen** pedig tükrözi. Az előnézetek minden változást követnek, és amit a kép nem fed le, fekete lesz. Ha be van töltve referenciakép, **A referencia elhelyezésének használata** pontosan oda teszi az importot, ahol a referencia van: előbb igazítson egy fényképet referenciaként a rajza fölé, aztán importálja azon a helyen.

### GIF-képek és -animációk

Az egynél több képkockából álló GIF egy új sort ad az előnézetek alá. A **Minden képkocka** képernyőanimációt készít az aktuális rétegen, amelyben minden képkocka addig látszik, mint a GIF-ben, 1/50 s pontossággal. A **Csak ez a képkocka** állóképként nyitja meg a látható képkockát: válaszd ki a csúszkával, az előnézetek követik.

Az átalakítás, a raszterezés, az elhelyezés és a többi beállítás minden képkockára érvényes, a saját palettával rendelkező módokban pedig egyetlen közös paletta készül az összeshez. A képkockák száma nincs korlátozva; egy hosszú GIF csak tovább tart, a **Mégse** pedig leállítja, és a képed érintetlen marad. A többi réteg változatlan, és minden képkockában ugyanúgy látszik. Egyetlen visszavonás az egész animációt visszaveszi.

A GIF-ként mentett kép olyan marad, amilyennek látod: a Flash villog, a GigaScreen-kép pedig a két képernyője között váltakozik. Animáció mentéséhez válaszd a **Animáció > Animáció exportálása > Animált GIF** parancsot.

### Kép beillesztése másik programból

Másolj ki egy képet egy másik programban, vagy készíts képernyőképet, majd nyomd meg a Ctrl+V billentyűket, vagy válaszd a **Szerkesztés > Beillesztés** parancsot. Amit a PixULA-n belül másoltál, az elsőbbséget élvez. Ugyanaz az ablak nyílik meg, mint egy kép megnyitásakor, ugyanazokkal a lehetőségekkel, a **Raszterezés nélkül** választással együtt. A kép a saját méretében indul, a kijelölésnél vagy a bal felső sarokban; ha nagyobb a képernyőnél, a program ahhoz igazítja. Elfogadás után lebegő bélyegző lesz belőle a saját attribútumaival: húzd a kívánt helyre, és rakd le. Az átlátszó részek, és amit a kép nem fed le, érintetlenül hagyják a rajzodat. A méretet és a forgatást az ablakban állítsd be, mert egy saját attribútumokat hordozó bélyegző utána már nem méretezhető és nem forgatható.

A beillesztett kép a képernyő meglévő palettáját használja, Timex Hi-res módban pedig a képernyő két színét. Ha saját palettát szeretnél a képnek, inkább fájlként nyisd meg. Egyszínű bélyegzőhöz állítsd az **Attribútumok** beállítást az Átalakítás panelen Csak pixelek értékre. Ha azt szeretnéd, hogy a rajz látsszon a tintapixelek között, állítsd a **Papírpixelek** beállítást Háttér marad értékre.

### A kép egy részének mentése

A **Fájl > Kijelölés mentése másként** ugyanazokat a formátumokat listázza, mint a Kép mentése másként, mindegyik csak akkor nyitott, ha a kijelölés megfelel neki. A PNG, a BMP, a GIF és a JPEG bármilyen téglalapot elfogad. A ZXP, SEV, ZED, ASM, C, BIN és ATR egész attribútumcellákat fogad: a kijelölést előbb cellákhoz igazítja, és az állapotsor szól róla. A ColorTiles egész 16x16-os csempéket fogad. Azok a formátumok, amelyek egy egész képernyő lenyomatai (SCR, szalagok, MLT és hasonlók), csak akkor nyitottak, ha a kijelölés a teljes képernyő. Az ASM, C, BIN és ATR soronként írja ki a részt: a bittérképet soronkénti bájtblokkként fentről lefelé, az attribútumokat cellánként egy bájtként; ezt a klasszikus, multicolor és ULAplus módokban teszik. A szabadkézi vagy ellipszis kijelölés a befoglaló téglalapját menti. A zárt formátum megmondja az okát, ha rámutatsz. A Kép mentése másként az egész képet menti, a kijelölést figyelmen kívül hagyja.

### Új kép egy kijelölésből

A **Szerkesztés > Új kép a kijelölésből** a kijelölést teszi a teljes képpé. A kijelölést előbb egész cellákhoz igazítja. Mielőtt bármit tenne, rákérdez, és a Ctrl+Z visszaadja a régi képet. Minden réteg megmarad, és erre a blokkra vágódik, amely a bal felső sarokba kerül; a többi üres, a háttér ott fehér Papír. A képernyőmód ugyanaz marad, a kép névtelen lesz, így a következő Mentés nevet kér.

### Automatikus mentés és biztonsági másolatok

A PixULA néhány percenként a böngésző saját tárhelyére mentheti a munkádat, és
visszakínálhatja, ha egy munkamenet rosszul ér véget. Ez ki van kapcsolva, amíg
nem választasz gyakoriságot: állítsd be az **Automatikus mentés (percenként,
0 = ki)** értéket a Beállításokban, az Általános részben.
Minden automatikus mentés után a felső sorban az **Automatikusan mentve** felirat és az idő áll; ha nem sikerült, a **Nincs mentve**.

Választhatsz egy mappát is a lemezen, és minden automatikus mentés egy
sorszámozott változatot ír bele – `picture V1.pixula`, `picture V2.pixula` és
így tovább. A számozást minden alkalommal a mappából olvassa vissza, így egy
újra megnyitott kép folytatja a sorozatot ahelyett, hogy V1-től kezdené, és két
munkamenet ugyanazon a képen egyetlen változatsorozaton osztozik. Hogy hányat
őrizzen meg, a Beállításokban adhatod meg; az alapérték 20.

Egy dologra számíts. A böngésző nem nyit meg újra egy korábbi munkamenetben
választott mappát a megerősítésed nélkül, és az automatikus mentés időzítője nem
kérdezhet helyetted. Ezért az újratöltés utáni első mentés megáll és vár rád. A
Beállításokban van egy **Mentések folytatása** gomb, és a megnyomása az a
megerősítés, amelyre a böngésző vár.

{{formats}}
