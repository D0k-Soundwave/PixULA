## Motifs et tramage

Une cellule à deux couleurs n’a pas de ton intermédiaire. Pour en suggérer un,
on entrelace les deux couleurs disponibles et on laisse l’œil les mélanger, et
la bibliothèque de motifs est là pour vous fournir des motifs qui le font à
des intensités connues.

Pour en utiliser un, activez **Utiliser le motif** dans un outil qui le propose
– le remplissage et le pinceau le font tous deux – et choisissez un motif dans
le panneau des motifs. L’outil Motif dessine toujours avec un motif. Le panneau
est ouvert tant que l’option est activée. L’outil Dégradé peut aussi estomper un
motif : réglez son **Pinceau dégradé** sur Motif.

**Utiliser le motif avec le pinceau.** Le pinceau rond ou carré peut révéler un motif au lieu de peindre en plein. Cochez **Utiliser le motif** dans ses options et le panneau Bibliothèque de motifs s’ouvre. Le motif reste fixé à l’image, comme s’il se trouvait déjà dessous : des traits séparés ou superposés se raccordent donc sans couture. Il remplace ce qui s’y trouvait, sauf dans les modes XOR, qui ne touchent pas aux vides du motif. Le bouton droit efface comme d’habitude. Tant qu’aucun motif n’est choisi, le pinceau peint en plein.

**Conserver l’arrière-plan.** Tant qu’un outil dessine avec un motif, ses options proposent aussi **Conserver l’arrière-plan**. Cochez-la et le motif se dessine par-dessus votre image : seuls ses pixels d’encre sont ajoutés, et les vides laissent intact ce qui s’y trouve. C’est un réglage unique pour le pinceau, Motif, Dégradé et le remplissage, ainsi que pour l’application à toute la toile. Chaque cellule garde ses propres Papier, Lumineux et Clignotant. Mais une cellule ne peut avoir qu’une seule Encre : l’encre déjà présente dans une cellule touchée prend donc l’Encre du motif, et le motif prend le réglage Lumineux de cette cellule. Les modes où chaque pixel a sa couleur n’ont pas cette limite.

Les motifs nommés `density-NN` sont générés, et le nombre est la proportion
réelle de pixels d’encre du motif : `density-25` a de l’encre dans un quart de
ses pixels. Les familles
demi-teinte et bruit couvrent la même gamme de gris avec une autre texture,
pour changer l’aspect d’une nuance sans changer sa clarté.

Vous pouvez aussi dessiner vos propres motifs dans l’Éditeur de motifs et les
garder dans votre bibliothèque à côté de ceux-ci.

**À partir d'une image.** Le bouton **À partir d'une image...** du panneau des motifs crée un remplissage à partir d'un fichier image (PNG, JPG, GIF ou BMP). Une boîte de dialogue montre la tuile telle qu'elle se répétera et propose Luminosité, Contraste, Mise à l'échelle, Taille de la tuile (carré de 8, 16 ou 32 pixels) et les mêmes 31 méthodes de tramage que l'import ; par défaut, Floyd-Steinberg. **Sans tramage**, en haut de la liste, sépare simplement en noir et blanc, sans points. Les parties sombres de l'image deviennent des pixels d'encre. OK ajoute la tuile à votre propre bibliothèque sous le nom du fichier - un second fichier de même nom devient "nom 2" et ne remplace jamais le premier - et en fait le motif courant, prêt pour le remplissage et le pinceau à motif.

{{patterns}}
