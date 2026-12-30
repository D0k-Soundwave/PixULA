## Modele și dithering

O celulă cu două culori nu are ton intermediar. Ca să sugerați unul, întrețeseți
cele două culori pe care le aveți și lăsați ochiul să le amestece, iar
biblioteca de modele există ca să vă dea plăci care fac asta la intensități
cunoscute.

Ca să folosiți una, activați **Folosește model** într-un instrument care o oferă
– umplerea și pensula o fac – și alegeți o placă din panoul de modele.
Instrumentul Model desenează întotdeauna cu un model. Panoul este deschis cât
timp opțiunea este activă. Și instrumentul Estompare poate estompa un model:
setați **Pensulă cu estompare** la Model.

**Folosește model la pensulă.** Pensula rotundă și cea pătrată pot dezvălui un model în loc să picteze plin. Bifați **Folosește model** în opțiunile ei și se deschide panoul Bibliotecă de modele. Modelul rămâne fixat de imagine, ca și cum s-ar afla deja dedesubt, așa că trăsăturile separate sau suprapuse se îmbină fără cusur. Înlocuiește ce era acolo, cu excepția modurilor XOR, care nu ating golurile modelului. Butonul din dreapta șterge ca de obicei. Până alegeți o placă, pensula pictează plin.

**Păstrează fundalul.** Cât timp un instrument desenează cu un model, opțiunile lui oferă și **Păstrează fundalul**. Bifați-o și modelul se desenează peste imaginea dumneavoastră: se adaugă doar pixelii lui de cerneală, iar golurile nu ating ce este acolo. Este o singură setare pentru pensulă, Model, Estompare și umplere, precum și pentru aplicarea pe toată pânza. Fiecare celulă își păstrează propriile valori de Hârtie, Luminos și Clipire. O celulă poate avea însă o singură Cerneală, așa că cerneala aflată deja într-o celulă atinsă trece la Cerneala modelului, iar modelul preia Luminozitatea acelei celule. Modurile cu o culoare pentru fiecare pixel nu au această limită.

Plăcile numite `density-NN` sunt generate, iar numărul este proporția reală de
pixeli de cerneală din placă: `density-25` are cerneală într-un sfert din pixeli. Familiile semiton și
zgomot acoperă aceeași gamă de gri cu altă textură, ca să puteți schimba aspectul
unei nuanțe fără a-i schimba cât de închisă este.

Puteți și să vă desenați propriile plăci în Editorul de modele și să le păstrați
în propria bibliotecă alături de acestea.

**Din imagine.** Butonul **Din imagine...** din panoul de modele creează o umplere dintr-un fișier imagine (PNG, JPG, GIF sau BMP). O fereastră arată placa așa cum se va repeta și oferă Luminozitate, Contrast, Scalare, Dimensiunea plăcii (pătrat de 8, 16 sau 32 de pixeli) și aceleași 31 de metode de dither ca importul; implicit, Floyd-Steinberg. **Fără dither**, din capul listei, împarte pur și simplu imaginea în alb și negru, fără puncte. Părțile întunecate ale imaginii devin pixeli de cerneală. OK adaugă placa în biblioteca ta sub numele fișierului - un al doilea fișier cu același nume devine "nume 2" și nu îl înlocuiește niciodată pe primul - și o face modelul curent, gata pentru umplere și pensula de model.

{{patterns}}
