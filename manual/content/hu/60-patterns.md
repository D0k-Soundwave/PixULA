## Minták és raszterezés

A kétszínű cellának nincs köztes tónusa. Ha egyet sejtetni akarsz, a két meglévő
színt váltogatod, és hagyod, hogy a szem összemossa őket – a mintakönyvtár
pedig ismert erősségű csempéket ad ehhez.

Használatához kapcsold be a **Minta használata** beállítást egy olyan eszközben,
amely kínálja – a kitöltés és az ecset is ilyen –, és válassz egy csempét a
mintapanelből. A Minta eszköz mindig mintával rajzol. A panel addig van nyitva,
amíg a beállítás be van kapcsolva. Az Elhalványulás eszköz is tud mintával
rajzolni: állítsd az **Elhalványuló ecset** beállítását Minta értékre.

**Minta használata az ecsetnél.** A kerek és a négyzetes ecset tömör festés helyett mintát is feltárhat. Jelöld be a beállításai között a **Minta használata** négyzetet, és megnyílik a Mintakönyvtár panel. A minta a képhez van rögzítve, mintha már alatta lenne, ezért a különálló és az egymást átfedő vonások varrat nélkül illeszkednek. Lecseréli, ami ott volt, kivéve az XOR módokban, amelyek a minta hézagait érintetlenül hagyják. A jobb gomb a szokásos módon töröl. Amíg nem választasz csempét, az ecset tömören fest.

**Háttér megtartása.** Amíg egy eszköz mintával rajzol, a beállításai között megjelenik a **Háttér megtartása** is. Jelöld be, és a minta a képed fölé rajzolódik: csak a tintapixelei kerülnek rá, a hézagok érintetlenül hagyják, ami ott van. Ez egyetlen közös beállítás az ecsethez, a Minta, az Elhalványulás és a kitöltés eszközhöz, valamint a teljes vászonra alkalmazáshoz. Minden cella megtartja a saját Papír, Fényesség és Villogás értékét. Egy cellának viszont csak egy Tinta színe lehet, ezért az érintett cellában már meglévő tinta a minta Tinta színére vált, a minta pedig átveszi a cella Fényesség értékét. Azokban a módokban, ahol minden pixelnek saját színe van, nincs ilyen korlát.

A `density-NN` nevű csempék generáltak, és a szám a csempe tényleges
tintapixel-aránya: a `density-25` pixeleinek negyede tintapixel. A féltónus- és
zajcsaládok ugyanazt a szürkeskálát fedik le más textúrával, így egy árnyalat
kinézetét megváltoztathatod anélkül, hogy a sötétségén változtatnál.

Saját csempéket is rajzolhatsz a Mintaszerkesztőben, és a saját könyvtáradban
tarthatod őket ezek mellett.

**Képből.** A mintapanel **Képből...** gombja egy képfájlból (PNG, JPG, GIF vagy BMP) készít kitöltést. Egy párbeszédablak megmutatja a csempét úgy, ahogy ismétlődni fog, és felkínálja a Fényerőt, a Kontrasztot, a Méretezést, a Csempe méretét (8, 16 vagy 32 pixeles négyzet) és ugyanazt a 31 raszterezési módszert, mint az import; alapértelmezés a Floyd-Steinberg. A lista tetején lévő **Raszterezés nélkül** egyszerűen feketére és fehérre bontja a képet, pontok nélkül. A kép sötét részei tintapixelekké válnak. Az OK a fájl nevén hozzáadja a csempét a saját könyvtáradhoz - az azonos nevű második fájl "név 2" lesz, és sosem írja felül az elsőt -, és aktuális mintává teszi, készen a kitöltésre és a mintaecsetre.

{{patterns}}
