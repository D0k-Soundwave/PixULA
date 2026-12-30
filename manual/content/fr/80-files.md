## Fichiers

Il y a deux choses différentes à enregistrer, et il importe de choisir la
bonne.

**Un projet** conserve votre travail tel que vous l’avez laissé : chaque
calque, la palette, le mode d’écran, vos outils et leurs réglages, l’image de
référence et l’endroit que vous regardiez. C’est un fichier `.pixula`, écrit
par **Fichier > Enregistrer le projet**, et c’est ce qu’il faut utiliser tant
qu’une image est en cours.

Un projet qui contient une animation est enregistré d’une façon plus récente qui ne compresse chaque image qu’une fois ; il ne s’ouvre donc pas dans PixULA 0.1.0-beta.2 ou plus ancien. Un projet sans animation s’ouvre dans toutes les versions.

**Une image** est un seul écran aplati dans un format qu’un autre programme
comprend – un `.scr` pour un émulateur, un `.png` à montrer, un `.tap` à
charger sur une vraie machine. **Fichier > Enregistrer l’image sous** les
écrit. Ils ne contiennent que l’image, ce qu’il faut pour transmettre le
résultat, mais pas si vous comptez continuer à travailler dessus. Le dernier format utilisé est en tête de cette liste.

Un format dans lequel le mode d’écran actuel ne peut pas être enregistré est
grisé dans cette liste. Pointez-le, ou touchez-le sur un écran tactile, et il
indique les modes d’écran dans lesquels il peut être enregistré.

### Importer une image

L'ouverture d'une photo ou d'une autre image (PNG, JPG, GIF, BMP) montre trois conversions côte à côte - Nette, Douce et Plate - et vous cliquez sur celle qui vous plaît. Celle que vous choisissez s'affiche en grand à côté. La Douce est celle qui transforme les teintes en pixels d'encre et de papier, et la liste **Tramage** sous les aperçus choisit comment : par défaut c'est le Floyd-Steinberg propre à l'import, et la liste propose aussi les 30 autres méthodes de ZX Paintbrush - seuils, diffusion d'erreur, matrices de Bayer, points groupés et supercellules. Choisir une méthode redessine Doux, et aussi Net dès que vous en avez choisi une (Plat n'est jamais tramé). Pour associer les couleurs directement, sans aucun motif, choisissez **Sans tramage** en haut de la liste : chaque pixel prend simplement la couleur permise la plus proche, en Doux comme en Net. Les méthodes ordonnées se poursuivent d'une cellule d'attributs à l'autre, de sorte que la trame court sur toute l'image ; la diffusion d'erreur reste dans chaque cellule, car chaque cellule a ses deux couleurs. Dans les modes Layer 2 et LoRes la liste fonctionne aussi : chaque pixel est placé entre ses deux couleurs de palette les plus proches et toute l'image est un seul bloc, donc la diffusion d'erreur parcourt toute l'image.

Les réglages **Placement** à côté fixent l'endroit où l'image se trouve à l'écran - ce sont les mêmes que dans le panneau Référence. **Ajuster** la montre en entier avec des bandes noires, **Remplir** couvre l'écran et coupe ce qui dépasse, **Étirer** l'amène à la taille exacte de l'écran quelle que soit sa forme, et **Centrer** la remet au milieu. **Échelle** l'agrandit autour de son centre (sous zéro elle est mise en miroir), **Rotation** la fait tourner, les champs **Décalage** et la croix directionnelle la déplacent pixel par pixel, et **Miroir H** et **Miroir V** la retournent. Les aperçus suivent chaque changement, et ce que l'image laisse à découvert devient noir. Si une image de référence est chargée, **Utiliser le placement de la référence** place l'import exactement là où se trouve la référence : alignez d'abord une photo sur votre dessin comme référence, puis importez-la à cet endroit.

### Images et animations GIF

Un GIF de plus d'une image ajoute une ligne sous les aperçus. **Toutes les images** en fait une animation d'écran sur le calque actuel, chaque image restant affichée aussi longtemps que dans le GIF, au 1/50 s près. **Cette image seulement** ouvre l'image affichée comme image fixe : choisissez-la avec le curseur, les aperçus suivent.

La conversion, le tramage, le placement et les autres réglages s'appliquent à toutes les images, et dans les modes qui ont leur propre palette, une seule palette est créée pour toutes. Le nombre d'images n'est pas limité ; un long GIF demande seulement plus de temps, et **Annuler** l'arrête sans toucher à votre dessin. Les autres calques restent tels quels et sont identiques dans chaque image. Une seule annulation retire toute l'animation.

Une image enregistrée en GIF reste telle que vous la voyez : le Flash clignote et une image GigaScreen alterne entre ses deux écrans. Pour enregistrer une animation, choisissez **Animation > Exporter l'animation > GIF animé**.

### Coller une image d'un autre programme

Copiez une image dans un autre programme, ou faites une capture d'écran, puis appuyez sur Ctrl+V ou choisissez **Édition > Coller**. Ce que vous avez copié dans PixULA est collé en priorité. La même fenêtre s'ouvre que pour l'ouverture d'une image, avec les mêmes choix, **Sans tramage** compris. L'image commence à sa propre taille, à la sélection ou dans le coin supérieur gauche ; si elle est plus grande que l'écran, elle y est ajustée. Une fois acceptée, elle devient un tampon flottant avec ses propres attributs : faites-le glisser où vous voulez et posez-le. Les parties transparentes, et tout ce que l'image ne couvre pas, laissent votre dessin intact. Réglez la taille et la rotation dans la fenêtre, car un tampon avec ses propres attributs ne peut plus être redimensionné ni tourné ensuite.

Une image collée utilise la palette que l'écran a déjà, et en Timex Hi-res les deux couleurs de l'écran. Pour donner à une image sa propre palette, ouvrez-la plutôt comme fichier. Pour un tampon d'une seule couleur, réglez **Attributs** dans le panneau Transformation sur Pixels seuls. Pour laisser voir le dessin entre les pixels d'encre, réglez **Pixels de papier** sur Garder le fond.

### Enregistrer une partie d'une image

**Fichier > Enregistrer la sélection sous** liste les mêmes formats que Enregistrer l'image sous, chacun ouvert seulement si la sélection lui convient. PNG, BMP, GIF et JPEG acceptent n'importe quel rectangle. ZXP, SEV, ZED, ASM, C, BIN et ATR acceptent des cellules d'attributs entières : la sélection est d'abord ajustée aux cellules et la barre d'état le dit. ColorTiles accepte des tuiles entières de 16x16. Les formats qui sont un vidage d'un écran entier (SCR, cassettes, MLT et semblables) ne sont ouverts que si la sélection est l'écran entier. ASM, C, BIN et ATR écrivent la partie ligne par ligne : la bitmap en bloc d'octets par ligne, de haut en bas, et les attributs un octet par cellule ; ils le font dans les modes classique, multicolore et ULAplus. Une sélection à main levée ou elliptique enregistre son rectangle englobant. Un format fermé dit pourquoi quand on le pointe. Enregistrer l'image sous enregistre toute l'image et ignore la sélection.

### Une nouvelle image depuis une sélection

**Édition > Nouvelle image depuis la sélection** fait de la sélection l'image entière. La sélection est d'abord ajustée aux cellules entières. Elle demande avant d'agir, et Ctrl+Z rend l'ancienne image. Tous les calques sont gardés et découpés à ce bloc, qui passe en haut à gauche ; le reste est vide, et le fond y est du Papier blanc. Le mode d'écran reste le même et l'image devient sans titre, si bien que l'enregistrement suivant demande un nom.

### Enregistrement automatique et sauvegardes

PixULA peut enregistrer votre travail dans le stockage du navigateur toutes
les quelques minutes et vous le proposer si une session se termine mal. C’est
désactivé tant que vous n’avez pas choisi la fréquence : réglez
**Enregistrement auto toutes les (minutes, 0 = désactivé)** dans les
Préférences, sous Général.
Après chaque enregistrement automatique, la ligne du haut indique **Enregistré auto.** et l'heure ; si l'écriture a échoué, elle indique **Non enregistré**.

Vous pouvez aussi choisir un dossier sur le disque, et chaque enregistrement
automatique y écrira une version numérotée – `picture V1.pixula`,
`picture V2.pixula`, etc. La numérotation est relue dans le dossier à chaque
fois : rouvrir une image continue la série au lieu de repartir de V1, et deux
sessions sur la même image partagent une même série de versions. Réglez le
nombre à conserver dans les Préférences ; la valeur par défaut est 20.

Une chose à savoir. Un navigateur ne rouvre pas un dossier choisi lors d’une
session précédente sans votre confirmation, et la minuterie de
l’enregistrement automatique ne peut pas la demander à votre place. La
première sauvegarde après un rechargement s’arrête donc et vous attend. Les
Préférences ont un bouton **Reprendre les sauvegardes**, et cliquer dessus est
la confirmation qu’attend le navigateur.

{{formats}}
