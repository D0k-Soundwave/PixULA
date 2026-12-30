## Vzory a rozptyl

Bunka s dvoma farbami nemá medzitón. Ak ho chcete naznačiť, preložíte dve
dostupné farby a necháte oko, aby ich zmiešalo – a knižnica vzorov vám na to
dáva dlaždice so známou intenzitou.

Ak chcete niektorú použiť, zapnite **Použiť vzor** v nástroji, ktorý to ponúka –
vie to vyplnenie aj štetec – a vyberte dlaždicu v paneli vzorov. Nástroj Vzorka
kreslí vzorom vždy. Panel je otvorený, kým je voľba zapnutá. Vzor vie aj nástroj
Slabnutie: nastavte jeho voľbu **Slabnúci štetec** na Vzor.

**Použiť vzor pri štetci.** Okrúhly aj hranatý štetec môže namiesto plnej farby odkrývať vzor. Zaškrtnite v jeho voľbách **Použiť vzor** a otvorí sa panel Knižnica vzorov. Vzor je pevne spojený s obrázkom, akoby už ležal pod ním, takže samostatné aj prekrývajúce sa ťahy na seba nadväzujú bez švu. Nahradí to, čo tam bolo, okrem režimov XOR, ktoré medzery vzoru nechávajú tak. Pravé tlačidlo maže ako zvyčajne. Kým nevyberiete dlaždicu, štetec maľuje plnou farbou.

**Zachovať pozadie.** Keď nástroj kreslí vzorom, ponúka vo voľbách aj **Zachovať pozadie**. Zaškrtnite ju a vzor sa kreslí cez váš obrázok: pridajú sa len jeho pixely atramentu a medzery nechajú tak to, čo tam je. Je to jedno nastavenie pre štetec, Vzorka, Slabnutie aj vyplnenie a pre použitie vzoru na celé plátno. Každá bunka si ponechá svoj Papier, Jas a Blikanie. Bunka však môže mať len jeden Atrament, takže atrament, ktorý už v zasiahnutej bunke je, sa zmení na Atrament vzoru a vzor prevezme Jas tej bunky. Režimy s vlastnou farbou každého pixela toto obmedzenie nemajú.

Dlaždice pomenované `density-NN` sú generované a číslo je skutočný podiel
pixelov atramentu v dlaždici: `density-25` má atrament v štvrtine svojich pixelov. Rodiny poltónov a
šumu pokrývajú ten istý rozsah šedí s inou textúrou, takže môžete zmeniť vzhľad
odtieňa bez toho, aby ste zmenili jeho tmavosť.

Môžete si tiež kresliť vlastné dlaždice v Editore vzorov a uchovávať ich vo
svojej knižnici vedľa týchto.

**Z obrázka.** Tlačidlo **Z obrázka...** v paneli vzorov vytvorí výplň zo súboru s obrázkom (PNG, JPG, GIF alebo BMP). Dialóg ukáže dlaždicu tak, ako sa bude opakovať, a ponúka Jas, Kontrast, Mierku, Veľkosť dlaždice (štvorec 8, 16 alebo 32 pixelov) a rovnakých 31 metód ditheringu ako import; predvolený je Floyd-Steinberg. **Bez ditheringu** hore v zozname obrázok iba rozdelí na čiernu a bielu, bez bodiek. Tmavé časti obrázka sa stanú pixelmi atramentu. OK pridá dlaždicu do vašej knižnice pod názvom súboru - druhý súbor s rovnakým názvom sa stane "názov 2" a prvý nikdy neprepíše - a nastaví ju ako aktuálny vzor, pripravený pre výplň a štetec so vzorom.

{{patterns}}
