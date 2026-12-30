## Soubory

Uložit lze dvě různé věci a záleží na tom, po které sáhnete.

**Projekt** uchová vaši práci tak, jak jste ji opustili: každou vrstvu, paletu,
režim obrazovky, vaše nástroje a jejich nastavení, referenční obrázek a místo,
kam jste se dívali. Je to soubor `.pixula`, který zapisuje **Soubor > Uložit
projekt**, a je to to pravé, dokud je obrázek rozpracovaný.

Projekt s animací se ukládá novějším způsobem, který každý snímek zabalí jen jednou, a proto se neotevře v PixULA 0.1.0-beta.2 ani starším. Projekt bez animace se otevře v každé verzi.

**Obrázek** je jedna sloučená obrazovka ve formátu, kterému rozumí jiný program
– `.scr` pro emulátor, `.png` k ukázání, `.tap` k nahrání na skutečný hardware.
Zapisuje je **Soubor > Uložit obrázek jako**. Obsahují jen obrázek a nic jiného
– to chcete, když výsledek předáváte, ne když na něm chcete dál pracovat. Naposledy použitý formát je v tomto seznamu první.

Formát, do kterého nelze uložit aktuální režim obrazovky, je v tomto seznamu
zašedlý. Ukažte na něj, nebo na něj na dotykové obrazovce klepněte, a vypíše
režimy obrazovky, ve kterých ho lze uložit.

### Import obrázku

Při otevření fotky nebo jiného obrázku (PNG, JPG, GIF, BMP) se vedle sebe ukážou tři převody - Ostrý, Hladký a Plochý - a kliknete na ten, který se vám líbí. Vybraný se vedle ukáže velký. Hladký mění odstíny na pixely inkoustu a papíru a seznam **Dithering** pod náhledy určuje jak: výchozí je vlastní Floyd-Steinberg importu a seznam nabízí i dalších 30 metod ZX Paintbrush - prahy, rozptyl chyby, Bayerovy matice, shlukové tečky a superbuňky. Výběr metody překreslí Hladký a také Ostrý, jakmile jste nějakou vybrali (Plochý nikdy nerastruje). Chcete-li barvy přiřadit přímo, úplně bez vzoru, vyberte nahoře v seznamu **Bez ditheringu**: každý pixel prostě dostane nejbližší povolenou barvu, v převodu Hladký i Ostrý. Uspořádané metody pokračují přes atributové buňky, takže vzor běží přes celý obrázek; rozptyl chyby zůstává uvnitř každé buňky, protože každá buňka má své dvě barvy. V režimech Layer 2 a LoRes seznam funguje také: každý pixel se umístí mezi své dvě nejbližší barvy palety a celý obrázek je jeden blok, takže rozptyl chyby běží přes celý obrázek.

Ovládací prvky **Umístění** vedle nich určují, kde obrázek na obrazovce leží - jsou to tytéž prvky jako v panelu Reference. **Přizpůsobit** ukáže celý obrázek s černými pruhy, **Vyplnit** pokryje obrazovku a přesah ořízne, **Roztáhnout** ho roztáhne přesně na velikost obrazovky bez ohledu na jeho tvar a **Na střed** ho vrátí doprostřed. **Měřítko** ho zvětšuje kolem jeho středu (pod nulou je zrcadlený), **Otočení** ho otáčí, pole **Posun** a směrový ovladač ho posouvají po jednom pixelu a **Překlopit vodorovně** a **Překlopit svisle** ho zrcadlí. Náhledy sledují každou změnu a co obrázek nepokryje, bude černé. Je-li načten referenční obrázek, **Použít umístění reference** umístí import přesně tam, kde leží reference: nejdřív si fotku srovnejte nad kresbou jako referenci a pak ji na tom místě importujte.

### Obrázky a animace GIF

GIF s více než jedním snímkem přidá pod náhledy další řádek. **Všechny snímky** vytvoří na aktuální vrstvě animaci obrazovky, kde se každý snímek zobrazí stejně dlouho jako v GIFu, s přesností na 1/50 s. **Jen tento snímek** otevře zobrazený snímek jako nehybný obrázek: vyberte ho posuvníkem a náhledy se přizpůsobí.

Převod, dithering, umístění a další nastavení platí pro všechny snímky a v režimech s vlastní paletou se pro všechny snímky vytvoří jedna paleta. Počet snímků není omezen; dlouhý GIF se jen převádí déle a **Zrušit** převod zastaví a obrázek nechá beze změny. Ostatní vrstvy zůstanou, jak jsou, a vypadají stejně v každém snímku. Jedno Zpět vezme zpátky celou animaci.

Obrázek uložený jako GIF zůstane takový, jak ho vidíte: Flash bliká a obrázek GigaScreen se střídá mezi svými dvěma obrazovkami. Animaci uložíte přes **Animace > Exportovat animaci > Animovaný GIF**.

### Vložení obrázku z jiného programu

Zkopírujte obrázek v jiném programu nebo pořiďte snímek obrazovky a pak stiskněte Ctrl+V nebo zvolte **Upravit > Vložit**. To, co jste zkopírovali uvnitř PixULA, se vloží přednostně. Otevře se stejné okno jako při otevření obrázku, se stejnými volbami včetně **Bez ditheringu**. Obrázek začíná ve své vlastní velikosti, na místě výběru nebo v levém horním rohu; obrázek větší než obrazovka se jí přizpůsobí. Po potvrzení se z něj stane plovoucí razítko s vlastními atributy: přetáhněte ho, kam chcete, a umístěte. Průhledné části a místa, která obrázek nepokrývá, nechají kresbu beze změny. Velikost a otočení nastavte už v okně, protože razítko s vlastními atributy potom nelze zvětšit, zmenšit ani otočit.

Vložený obrázek používá paletu, kterou obrazovka už má, a v režimu Timex Hi-res dvě barvy obrazovky. Má-li mít obrázek vlastní paletu, otevřete ho raději jako soubor. Pro razítko v jediné barvě nastavte **Atributy** v panelu Transformace na Jen pixely. Aby mezi pixely inkoustu prosvítala kresba, nastavte **Pixely papíru** na Ponechat pozadí.

### Uložení části obrázku

**Soubor > Uložit výběr jako** nabízí stejné formáty jako Uložit obrázek jako, každý jen tehdy, když se pro výběr hodí. PNG, BMP, GIF a JPEG vezmou libovolný obdélník. ZXP, SEV, ZED, ASM, C, BIN a ATR vezmou celé atributové buňky: výběr se nejdřív přizpůsobí buňkám a stavový řádek to oznámí. ColorTiles vezmou celé dlaždice 16x16. Formáty, které jsou výpisem jedné celé obrazovky (SCR, pásky, MLT a podobné), jsou otevřené jen tehdy, když výběr je celá obrazovka. ASM, C, BIN a ATR zapíší část po řádcích: bitmapu jako blok bajtů na řádek shora dolů a atributy po jednom bajtu na buňku; dělají to v klasických, multicolor a ULAplus režimech. Výběr od ruky nebo elipsa uloží svůj ohraničující obdélník. Zavřený formát řekne proč, když na něj ukážete. Uložit obrázek jako ukládá celý obrázek a výběr ignoruje.

### Nový obrázek z výběru

**Úpravy > Nový obrázek z výběru** udělá z výběru celý obrázek. Výběr se nejdřív přizpůsobí celým buňkám. Před akcí se zeptá a Ctrl+Z vrátí původní obrázek. Všechny vrstvy zůstanou a jsou oříznuty na ten blok, který se přesune vlevo nahoru; zbytek je prázdný a pozadí je tam bílý Papír. Režim obrazovky zůstane stejný a obrázek se stane nepojmenovaným, takže další Uložit se zeptá na název.

### Automatické ukládání a zálohy

PixULA umí každých pár minut ukládat vaši práci do úložiště prohlížeče a
nabídnout ji znovu, když relace skončí špatně. Je to vypnuté, dokud nezvolíte
interval: nastavte **Automaticky ukládat každých (minut, 0 = vypnuto)** v
Předvolbách, v části Obecné.
Po každém automatickém uložení horní řádek ukáže **Automaticky uloženo** a čas; když se nepovede, ukáže **Neuloženo**.

Můžete také zvolit složku na disku a každé automatické uložení do ní zapíše
očíslovanou verzi – `picture V1.pixula`, `picture V2.pixula` a tak dále.
Číslování se pokaždé načte ze složky, takže znovu otevřený obrázek v řadě
pokračuje, místo aby začínal od V1, a dvě relace nad stejným obrázkem sdílejí
jednu řadu verzí. Kolik jich uchovat, nastavíte v Předvolbách; výchozí je 20.

Jednu věc je třeba čekat. Prohlížeč znovu neotevře složku zvolenou v
předchozí relaci bez vašeho potvrzení a časovač automatického ukládání se
nemůže zeptat za vás. První záloha po znovunačtení se proto zastaví a počká na
vás. V Předvolbách je tlačítko **Obnovit zálohování** a jeho stisknutí je to
potvrzení, na které prohlížeč čeká.

{{formats}}
