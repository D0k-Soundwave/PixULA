## Vzory a rozptyl

Buňka se dvěma barvami nemá mezitón. Chcete-li ho naznačit, proložíte dvě
dostupné barvy a necháte oko, aby je smíchalo – a knihovna vzorů vám k tomu
dává dlaždice se známou intenzitou.

Chcete-li nějakou použít, zapněte **Použít vzor** v nástroji, který to nabízí –
umí to vyplnění i štětec – a vyberte dlaždici v panelu vzorů. Nástroj Vzorek
kreslí vzorem vždy. Panel je otevřený, dokud je volba zapnutá. Vzor umí i
nástroj Slábnutí: nastavte jeho volbu **Slábnoucí štětec** na Vzor.

**Použít vzor u štětce.** Kulatý i hranatý štětec může místo plné barvy odkrývat vzor. Zaškrtněte v jeho volbách **Použít vzor** a otevře se panel Knihovna vzorů. Vzor je pevně spojen s obrázkem, jako by už ležel pod ním, takže samostatné i překrývající se tahy na sebe navazují beze švu. Nahradí to, co tam bylo, kromě režimů XOR, které mezery vzoru nechávají být. Pravé tlačítko maže jako obvykle. Dokud nevyberete dlaždici, maluje štětec plně.

**Zachovat pozadí.** Když nástroj kreslí vzorem, nabízí ve volbách také **Zachovat pozadí**. Zaškrtněte ji a vzor se kreslí přes váš obrázek: přidají se jen jeho pixely inkoustu a mezery nechají být to, co tam je. Je to jedno nastavení pro štětec, Vzorek, Slábnutí i vyplnění a pro použití vzoru na celé plátno. Každá buňka si ponechá svůj Papír, Jas a Blikání. Buňka ale může mít jen jeden Inkoust, takže inkoust, který už v zasažené buňce je, se změní na Inkoust vzoru a vzor převezme Jas té buňky. Režimy s vlastní barvou každého pixelu toto omezení nemají.

Dlaždice pojmenované `density-NN` jsou generované a číslo je skutečný podíl
pixelů inkoustu v dlaždici: `density-25` má inkoust ve čtvrtině svých pixelů. Rodiny polotónů a šumu
pokrývají stejný rozsah šedí s jinou texturou, takže můžete změnit vzhled
odstínu, aniž byste změnili jeho tmavost.

Můžete si také kreslit vlastní dlaždice v Editoru vzorů a uchovávat je ve své
knihovně vedle těchto.

**Z obrázku.** Tlačítko **Z obrázku...** v panelu vzorů vytvoří výplň ze souboru s obrázkem (PNG, JPG, GIF nebo BMP). Dialog ukáže dlaždici tak, jak se bude opakovat, a nabízí Jas, Kontrast, Měřítko, Velikost dlaždice (čtverec 8, 16 nebo 32 pixelů) a stejných 31 metod ditheringu jako import; výchozí je Floyd-Steinberg. **Bez ditheringu** nahoře v seznamu obrázek jen rozdělí na černou a bílou, bez teček. Tmavé části obrázku se stanou pixely inkoustu. OK přidá dlaždici do vaší knihovny pod názvem souboru - druhý soubor se stejným názvem se stane "název 2" a první nikdy nepřepíše - a nastaví ji jako aktuální vzor, připravený pro výplň a štětec se vzorem.

{{patterns}}
