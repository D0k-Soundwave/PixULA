## Le conflit d’attributs

Le Spectrum conserve une image en deux parties distinctes.

La première est un bitmap : 256 sur 192 pixels, un bit chacun, un pixel d’encre
ou un pixel de papier. La seconde est une grille d’attributs, un octet pour
chaque bloc de 8 sur 8 de ces pixels – 32 octets en largeur et 24 en hauteur.
Chacun de ces octets indique la couleur de l’**Encre** (la couleur des pixels
d’encre), celle du **Papier** (la couleur des pixels de papier), si la paire a
la **Brillance** et si elle a le **Clignotement**.

La forme de votre image a donc une résolution de 256 sur 192, et sa couleur
une résolution de 32 sur 24. Chaque cellule de 8 sur 8 peut afficher deux
couleurs, et chaque pixel à l’intérieur a l’une ou l’autre.

![Deux lignes diagonales se croisent sur une zone de dessin agrandie avec la grille de cellules affichée. La ligne bleue devient rouge dans chaque cellule que traverse aussi la ligne rouge](img/attribute-clash.png)

*Une ligne bleue et une ligne rouge qui se croisent, à 800 % avec la grille de
cellules. Là où la ligne rouge traverse une cellule, la ligne bleue de cette
cellule est rouge aussi. Le trait rouge est arrivé en second et a fixé
l’Encre de toute la cellule, y compris les pixels d’encre déjà posés par le
trait bleu.*

C’est ce qu’on appelle le « conflit d’attributs » (*attribute clash*). Dessiner
dans une partie d’une cellule change la couleur de tout le reste de la cellule,
et aucun réglage ne le désactive – c’est ainsi que fonctionne le matériel.

### Faire avec

La plupart des graphistes Spectrum planifient leurs zones de couleur avant les
détails, en disposant l’image pour que les limites de couleur tombent sur les
limites de cellules. Quand une cellule a besoin d’une nuance qu’elle ne peut
pas contenir, ils recourent au tramage : deux couleurs entrelacées assez finement pour que
l’œil les mélange.

PixULA vous aide de trois manières.

**La grille de cellules.** Activez-la à côté des commandes de zoom et vous
voyez exactement où un changement de couleur est gratuit et où il vous
coûtera.

**Les modes de dessin.** Un trait n’est pas obligé de changer à la fois les
pixels et les attributs. Vous pouvez dessiner des pixels d’encre sans toucher
aux attributs, ou recolorer une cellule sans toucher un seul pixel. Le chapitre sur
la couleur les énumère.

**La bibliothèque de motifs.** Son cœur est une série de motifs à densités
de pixels d’encre mesurées – ce qu’il vous faut quand une cellule a besoin d’un gris
qu’elle ne peut pas contenir.

### Voir les pixels

Trois commutateurs du menu Affichage changent ce que l'écran montre, sans
changer l'image. **Attributs désactivés** montre les pixels d'encre en noir et
les pixels de papier en blanc, pour voir quels pixels sont vraiment de l'encre.
**Grille de couleurs** fait de même et teinte en plus les cellules comme un
échiquier, pour bien voir les limites des cellules ; elle et Attributs
désactivés s'excluent l'une l'autre.
**Arrêter le clignotement** garde chaque cellule clignotante dans ses couleurs
normales. Aucun ne touche à l'image, à l'annulation ni à une exportation : une
image enregistrée est identique, qu'ils soient activés ou non. Le navigateur
s'en souvient, et un commutateur qui ne peut pas fonctionner dans le mode
d'écran actuel est grisé : survolez-le pour voir pourquoi. Avec GigaScreen et
MultiGiga, Attributs désactivés montre quatre niveaux de gris : blanc là où
aucun écran n'a de pixel d'encre, gris clair pour un pixel d'encre sur l'écran
A seul, un gris
plus foncé sur l'écran B seul, et noir pour les deux.

### Lire le pointeur

La bande sous l'image et la barre d'état disent où se trouve le pointeur ;
hors de l'image, ces indications restent vides. Dans les **Préférences**, *La lecture du pointeur affiche* ajoute l'attribut sous le
pointeur (son numéro en décimal et en hexadécimal, puis Encre, Papier, Brillance
et Clignotement ; la CLUT en ULAplus ; les deux écrans en GigaScreen) et l'adresse
mémoire de l'octet du pixel et de son octet d'attribut. Il y a des adresses là
où la vraie machine a une disposition fixe : ULA standard et ULAplus (fichier
d'affichage dès $4000, attributs dès $5800), Timex haute couleur (attributs dans
le second fichier d'affichage, à $6000), Timex haute résolution (colonnes
d'octets paires à $4000, impaires à $6000) et GigaScreen (écran A comme le
standard, écran B dans la banque 7 à $C000 ; l'attribution des écrans aux
banques est une convention). Les autres modes indiquent qu'ils n'ont pas
d'adresse.
L'attribut est affiché dès le début ; choisissez La position seule pour le masquer.

*Y se compte depuis* peut être réglé sur le bas, pour que la lecture se lise
comme BASIC PLOT, où 0,0 est le coin inférieur gauche et Y va de 0 à 175. Cela
n'existe que sur les 176 lignes du haut d'une image de 256 sur 192 ; en dessous,
et sur les autres écrans, la lecture affiche un tiret. Seule la lecture change.

**Grille personnalisée...** dans le menu Affichage trace une grille avec un pas
X et un pas Y quelconques, réglés séparément, et **Afficher la grille
personnalisée** l'active ou la désactive. Les lignes distantes de moins de
quatre pixels d'écran sont omises jusqu'à ce que vous zoomiez. Les grilles
activées reviennent à la prochaine ouverture du programme. Dans les Préférences,
*Couleurs des grilles* règle la couleur de chaque grille ; si *Couleur du thème*
reste cochée, la grille suit le thème.

### Là où les règles changent

Le matériel ultérieur a assoupli la contrainte de diverses façons, et PixULA
sait travailler avec toutes. Les machines Timex ont affiné la grille
d’attributs. ULAplus a remplacé les seize couleurs fixes par une palette de votre
choix. GigaScreen alterne deux images assez vite pour suggérer des couleurs
qu’aucune des deux ne contient. Le ZX Spectrum Next abandonne complètement ce
système dans ses modes Layer 2 et LoRes, où chaque pixel porte sa propre
couleur.

Vous pouvez faire passer une image de l’un à l’autre – voir le chapitre
suivant.
