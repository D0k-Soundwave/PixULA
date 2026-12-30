## Desenler ve titreme

İki renkli bir hücrenin ara tonu yoktur. Birini düşündürmek için elinizdeki iki
rengi iç içe geçirir ve gözün karıştırmasına bırakırsınız; desen kitaplığı da size
bunu bilinen güçlerde yapan karolar vermek için vardır.

Birini kullanmak için onu sunan bir araçta **Desen kullan** seçeneğini açın –
doldurma ve fırça ikisi de sunar – ve desen panelinden bir karo seçin. Desen
aracı her zaman bir desenle çizer. Seçenek açık olduğu sürece panel de açık
kalır. Solma aracı da desenle çizebilir: **Solma fırçası** ayarını Desen yapın.

**Fırçada Desen kullan.** Yuvarlak ve kare fırça, düz boyamak yerine bir deseni ortaya çıkarabilir. Seçeneklerinde **Desen kullan** kutusunu işaretleyin; Desen kitaplığı paneli açılır. Desen, sanki zaten altta duruyormuş gibi resme sabittir; bu yüzden ayrı ve üst üste binen darbeler dikişsiz birleşir. Orada olanın yerini alır; yalnızca XOR kipleri desenin boşluklarına dokunmaz. Sağ düğme her zamanki gibi siler. Bir karo seçene kadar fırça düz boyar.

**Arka planı koru.** Bir araç desenle çizerken seçeneklerinde **Arka planı koru** da bulunur. İşaretleyin; desen resminizin üzerine çizilir: yalnızca mürekkep pikselleri eklenir, boşluklar oradakine dokunmaz. Bu, fırça, Desen, Solma ve doldurma için ve deseni tüm tuvale uygulamak için tek bir ortak ayardır. Her hücre kendi Kâğıt, Parlaklık ve Yanıp sönme değerini korur. Ancak bir hücrede yalnızca bir Mürekkep rengi olabilir; bu yüzden dokunulan hücrede zaten bulunan mürekkep desenin Mürekkep rengine döner, desen de o hücrenin Parlaklık değerini alır. Her pikselin kendi rengi olan kiplerde bu sınır yoktur.

`density-NN` adlı karolar üretilmiştir ve sayı, karodaki gerçek mürekkep
pikseli oranıdır: `density-25` karosunun piksellerinin dörtte biri mürekkeptir. Yarım ton ve gürültü aileleri aynı
gri aralığını farklı bir dokuyla kapsar; böylece bir tonun ne kadar koyu
olduğunu değiştirmeden görünüşünü değiştirebilirsiniz.

Desen düzenleyicide kendi karolarınızı da çizip bunların yanında kendi
kitaplığınızda saklayabilirsiniz.

**Resimden.** Desen panelindeki **Resimden...** düğmesi bir resim dosyasından (PNG, JPG, GIF veya BMP) dolgu oluşturur. Bir pencere döşemeyi tekrarlanacağı gibi gösterir ve Parlaklık, Karşıtlık, Ölçekleme, Döşeme boyutu (8, 16 veya 32 piksellik kare) ile içe aktarmayla aynı 31 tarama yöntemini sunar; varsayılan Floyd-Steinberg'dir. Listenin başındaki **Tarama yok**, resmi noktasız olarak yalnızca siyah ve beyaza ayırır. Resmin koyu kısımları mürekkep pikselleri olur. Tamam, döşemeyi dosya adıyla kendi kitaplığınıza ekler - aynı adlı ikinci dosya "ad 2" olur ve birincinin yerine asla geçmez - ve onu geçerli desen yapar; dolgu ve desen fırçası için hazırdır.

{{patterns}}
