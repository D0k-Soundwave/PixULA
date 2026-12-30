## Dosyalar

Kaydedebileceğiniz iki farklı şey vardır ve hangisine uzandığınız önemlidir.

**Bir proje**, çalışmanızı bıraktığınız gibi saklar: her katmanı, paleti, ekran
modunu, araçlarınızı ve ayarlarını, referans resmini ve baktığınız yeri. Bu,
**Dosya > Projeyi kaydet** ile yazılan bir `.pixula` dosyasıdır ve bir resim
henüz sürerken kullanmanız gereken budur.

Animasyon içeren bir proje, her kareyi yalnızca bir kez sıkıştıran daha yeni bir yolla kaydedilir; bu yüzden PixULA 0.1.0-beta.2 veya daha eski sürümlerde açılmaz. Animasyonsuz bir proje her sürümde açılır.

**Bir resim**, başka bir programın anladığı bir biçimde düzleştirilmiş tek bir
ekrandır – emülatör için `.scr`, birine göstermek için `.png`, gerçek donanımda
yüklemek için `.tap`. Bunları **Dosya > Resmi farklı kaydet** yazar. Yalnızca
resmi içerirler, başka bir şey değil; sonucu teslim ederken istediğiniz budur,
ama üzerinde çalışmaya devam etmek istiyorsanız değil. Son kullandığınız biçim bu listenin başındadır.

Geçerli ekran modunun kaydedilemediği bir biçim bu listede soluk görünür.
Üzerine gelin ya da dokunmatik ekranda ona dokunun; kaydedilebildiği ekran
modlarını söyler.

### Resim içe aktarma

Bir fotoğraf veya başka bir resim (PNG, JPG, GIF, BMP) açıldığında üç dönüşüm yan yana gösterilir - Keskin, Yumuşak ve Düz - ve beğendiğinize tıklarsınız. Seçtiğiniz, yanlarında büyük olarak gösterilir. Tonları mürekkep ve kâğıt piksellerine çeviren Yumuşak dönüşümdür; önizlemelerin altındaki **Tarama** listesi bunun nasıl yapılacağını seçer: varsayılan içe aktarmanın kendi Floyd-Steinberg'idir ve liste ZX Paintbrush'ın diğer 30 yöntemini de sunar - eşikler, hata yayılımı, Bayer matrisleri, küme noktaları ve süperhücreler. Bir yöntem seçmek Yumuşak'ı, bir tane seçtiyseniz Keskin'i de yeniden çizer (Düz hiç tarama yapmaz). Renkleri hiç desen olmadan doğrudan eşlemek için listenin başındaki **Tarama yok** seçeneğini seçin: Yumuşak'ta da Keskin'de de her piksel yalnızca izin verilen en yakın rengi alır. Sıralı yöntemler öznitelik hücreleri boyunca devam eder, böylece desen tüm resimde akar; hata yayılımı her hücrenin içinde kalır, çünkü her hücrenin kendi iki rengi vardır. Layer 2 ve LoRes kiplerinde liste de çalışır: her piksel en yakın iki palet rengi arasına konur ve tüm resim tek bir bloktur, bu yüzden hata yayılımı tüm resimde akar.

Yanlarındaki **Yerleşim** denetimleri resmin ekranda nerede duracağını belirler - Referans panelindekilerle aynı denetimlerdir. **Sığdır** resmin tamamını siyah şeritlerle gösterir, **Doldur** ekranı kaplar ve taşan kısmı keser, **Uzat** resmi şekli ne olursa olsun ekranın tam boyutuna uzatır, **Ortala** ise onu ortaya geri koyar. **Ölçek** onu merkezi etrafında büyütür (sıfırın altında aynalanır), **Döndürme** onu döndürür, **Kaydırma** alanları ve yön düğmesi onu birer piksel kaydırır, **Yatay çevir** ve **Dikey çevir** ise aynalar. Önizlemeler her değişikliği izler ve resmin kaplamadığı yer siyah olur. Bir referans görüntü yüklüyse **Referansın yerleşimini kullan** içe aktarmayı tam olarak referansın durduğu yere koyar: önce bir fotoğrafı referans olarak çiziminizin üzerine hizalayın, sonra o noktada içe aktarın.

### GIF resimleri ve animasyonları

Birden çok karesi olan bir GIF, önizlemelerin altına bir satır ekler. **Tüm kareler** geçerli katmanda bir ekran animasyonu yapar; her kare, 1/50 saniye hassasiyetle, GIF'teki kadar görünür. **Yalnızca bu kare** gösterilen kareyi durağan resim olarak açar: kareyi kaydırıcıyla seçin, önizlemeler ona uyar.

Dönüştürme, tarama, yerleşim ve diğer ayarlar her kare için kullanılır; kendi paleti olan modlarda da tüm kareler için tek bir palet yapılır. Kare sayısında sınır yoktur; uzun bir GIF yalnızca daha uzun sürer ve **İptal** resminize dokunmadan işlemi durdurur. Diğer katmanlar olduğu gibi kalır ve her karede aynı görünür. Tek bir geri alma bütün animasyonu geri alır.

GIF olarak kaydedilen resim gördüğünüz gibi kalır: Flash yanıp söner, GigaScreen resmi iki ekranı arasında gidip gelir. Bir animasyonu kaydetmek için **Animasyon > Animasyonu dışa aktar > Hareketli GIF** seçin.

### Başka bir programdan resim yapıştırma

Başka bir programda bir resim kopyalayın ya da ekran görüntüsü alın, sonra Ctrl+V tuşlarına basın veya **Düzenle > Yapıştır** komutunu seçin. PixULA içinde kopyaladığınız bir şey varsa önce o yapıştırılır. Resim açarken gelen pencerenin aynısı, **Tarama yok** dahil aynı seçeneklerle açılır. Resim kendi boyutunda, seçimin olduğu yerde ya da sol üst köşede başlar; ekrandan büyük bir resim ekrana sığdırılır. Kabul ettiğinizde kendi özniteliklerini taşıyan yüzen bir damga olur: istediğiniz yere sürükleyip yerleştirin. Saydam bölümler ve resmin kaplamadığı yerler çiziminize dokunmaz. Boyutu ve döndürmeyi pencerede ayarlayın, çünkü kendi özniteliklerini taşıyan bir damga sonradan ölçeklenemez ve döndürülemez.

Yapıştırılan resim ekranın mevcut paletini, Timex Hi-res kipinde ise ekranın iki rengini kullanır. Resmin kendi paleti olsun istiyorsanız onu dosya olarak açın. Tek renkli bir damga için Dönüşüm panelindeki **Öznitelikler** ayarını Yalnızca pikseller yapın. Çizimin mürekkep pikselleri arasından görünmesi için **Kâğıt pikselleri** ayarını Arka planı bırak yapın.

### Resmin bir bölümünü kaydetme

**Dosya > Seçimi farklı kaydet**, Resmi farklı kaydet ile aynı biçimleri listeler; her biri yalnızca seçim ona uyuyorsa açıktır. PNG, BMP, GIF ve JPEG her dikdörtgeni alır. ZXP, SEV, ZED, ASM, C, BIN ve ATR tam öznitelik hücrelerini alır: seçim önce hücrelere uydurulur ve durum çubuğu bunu söyler. ColorTiles tam 16x16 döşemeleri alır. Bir bütün ekranın dökümü olan biçimler (SCR, kasetler, MLT ve benzerleri) yalnızca seçim bütün ekran olduğunda açıktır. ASM, C, BIN ve ATR parçayı satır satır yazar: bit eşlemi satır başına bayt bloğu olarak yukarıdan aşağıya, öznitelikleri hücre başına bir bayt olarak; bunu klasik, multicolor ve ULAplus kiplerinde yaparlar. Serbest el veya elips seçimi sınırlayıcı dikdörtgenini kaydeder. Kapalı bir biçim, üzerine gelince nedenini söyler. Resmi farklı kaydet bütün resmi kaydeder ve seçimi yok sayar.

### Bir seçimden yeni resim

**Düzen > Seçimden yeni resim** seçimi resmin tamamına çevirir. Seçim önce tam hücrelere uydurulur. Bir şey yapmadan önce sorar ve Ctrl+Z eski resmi geri getirir. Bütün katmanlar korunur ve o bloğa kırpılır; blok sol üste taşınır, geri kalan boştur ve oradaki arka plan beyaz Kâğıttır. Ekran kipi aynı kalır ve resim adsız olur, bu yüzden sonraki Kaydet bir ad sorar.

### Otomatik kaydetme ve yedekler

PixULA çalışmanızı birkaç dakikada bir tarayıcının kendi depolamasına
kaydedebilir ve bir oturum kötü biterse size geri sunabilir. Sıklığı seçene kadar
kapalıdır: Tercihler'de, Genel altında **Otomatik kaydetme sıklığı (dakika, 0 =
kapalı)** değerini ayarlayın.
Her otomatik kayıttan sonra en üst satırda **Otomatik kaydedildi** ve saat yazar; yazılamadıysa **Kaydedilmedi** yazar.

Diskte bir klasör de seçebilirsiniz; her otomatik kaydetme oraya numaralı bir
sürüm yazar – `picture V1.pixula`, `picture V2.pixula` vb. Numaralandırma her
seferinde klasörden okunur; böylece bir resmi yeniden açmak diziyi V1'den yeniden
başlatmak yerine sürdürür ve aynı resim üzerindeki iki oturum tek bir sürüm
dizisini paylaşır. Kaç tanesinin saklanacağını Tercihler'de ayarlayın;
varsayılan 20'dir.

Beklenmesi gereken bir şey var. Tarayıcı, önceki bir oturumda seçilmiş bir
klasörü sizin onayınız olmadan yeniden açmaz ve otomatik kaydetme zamanlayıcısı
sizin yerinize soramaz. Bu yüzden yeniden yüklemeden sonraki ilk yedek durur ve
sizi bekler. Tercihler'de bir **Yedeklemeyi sürdür** düğmesi vardır; ona basmak,
tarayıcının beklediği onaydır.

{{formats}}
