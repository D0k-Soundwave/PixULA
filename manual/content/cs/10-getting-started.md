## Začínáme

PixULA je editor pixel artu pro ZX Spectrum a ZX Spectrum Next. Běží v
prohlížeči, ze složky na vašem vlastním disku, bez instalace, bez serveru a bez
připojení k internetu.

Rozbalte složku kamkoli a poklepejte na `PixULA.html`. To je celá instalace.
Mimo tuto složku se nic nezapisuje, pokud o to sami nepožádáte, a nic z toho, co
nakreslíte, neopustí váš počítač.

### Co je třeba vědět nejdřív

Spectrum neumí dát jakoukoli barvu kamkoli. Obrázek ukládá jako bitmapu s
jedním bitem na pixel, přes kterou leží samostatná, mnohem hrubší mřížka barev,
a v každém bloku 8 × 8 jsou k dispozici jen dvě barvy. Tato jediná skutečnost
určuje chování každého nástroje a je jí věnována další kapitola.

### Orientace v programu

![Okno PixULA: nabídková lišta, horní lišta režimů, lišta nástrojů, barevná lišta, plátno, panely a stavový řádek](img/workspace.png)

*Celé okno.*

- **Nabídková lišta** úplně nahoře: soubory, úpravy, zobrazení, vrstvy, samotný
  obrázek, nastavení a nápověda.
- **Volby kreslení** vedle nabídek: režim kreslení, nástroj buňky a zrcadlo. Na pravém konci téhož řádku: **Najít**, režim obrazovky a pod jedním tlačítkem jazyk, velikost rozhraní a okraj.
- **Lišta nástrojů** vlevo, se zpět a znovu nahoře.
- **Barevná lišta** vedle ní, s paletou aktuálního režimu obrazovky.
- **Plátno** uprostřed.
- **Panely** vpravo: vrstvy, možnosti nástroje, transformace, referenční
  obrázek, předvolby.
- **Stavový řádek** dole, který ukazuje režim obrazovky, režim kreslení a zda
  dotyk kreslí.

![Lišta nástrojů](img/tool-rail.png)

*Lišta nástrojů. Zpět a znovu jsou nahoře; nástroje pod nimi jsou seskupeny
podle toho, co s obrázkem dělají.*

![Barevná lišta](img/colour-rail.png)

*Barevná lišta: INKOUST vlevo, PAPÍR vpravo, nad nimi JASNÝ a BLIKÁNÍ.*

![Horní lišta režimů](img/colour-bar.png)

*Horní lišta režimů: režimy kreslení, pak Zaměnit a Přebarvit, pak zrcadlo.*

![Postranní panely](img/panels.png)

*Panely. Každý lze sbalit, takže můžete mít otevřené jen ty, které používáte.*

![Stavový řádek](img/status-bar.png)

*Stavový řádek s nastaveními, která určují, co udělá váš příští tah.*

Lišta nemá popisky – vedle tlačítek na ně není místo. Najeďte na jakýkoli
ovládací prvek, abyste viděli jeho název, a zůstaňte na něm, abyste si přečetli
vysvětlující větu. Na tabletu místo toho podržte prst; podržení přitom nepřepne
nástroj.

### Na tabletu

Držte tablet na šířku. PixULA používá na tabletu stejné okno jako na počítači a
na výšku není dost místa pro plátno vedle panelů, proto vás požádá o otočení
zařízení. Na malé obrazovce se celé rozhraní zmenší, ale nikdy pod velikost,
kterou prst ještě trefí, a zvolená velikost rozhraní se na větší obrazovce vrátí.
S připojenou myší nebo touchpadem se tablet chová jako počítač a lze ho používat
v obou orientacích.

Dokud je tablet na výšku, zakrývá PixULA zpráva; po otočení zpět jsou obrázek,
přiblížení i poloha takové, jaké jste je nechali. V prohlížečích Chrome, Edge,
Samsung Internet a Firefox na tabletu s Androidem má zpráva tlačítko **Na celou
obrazovku a držet na šířku**, které to zařídí za vás. Prohlížeče na iPadu to
stránce nedovolí, tam tablet otočíte sami.

PixULA je určena pro počítače a tablety. Obrazovka telefonu je pro její nástroje
příliš malá, proto se na telefonu zobrazí jen zpráva, která to oznamuje.
