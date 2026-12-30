## Archivos

Hay dos cosas distintas que puedes guardar, y es importante elegir la
adecuada.

**Un proyecto** conserva tu trabajo tal como lo dejaste: cada capa, la paleta,
el modo de pantalla, tus herramientas y sus ajustes, la imagen de referencia y
la zona que estabas mirando. Es un archivo `.pixula`, escrito con
**Archivo > Guardar proyecto**, y es lo que debes usar mientras una imagen
sigue en curso.

Un proyecto que contiene una animación se guarda de una forma más reciente que comprime cada fotograma una sola vez, así que no se abre en PixULA 0.1.0-beta.2 ni anteriores. Un proyecto sin animación se abre en todas las versiones.

**Una imagen** es una sola pantalla aplanada en un formato que entiende otro
programa: un `.scr` para un emulador, un `.png` para enseñarla, un `.tap` para
cargarla en hardware real. **Archivo > Guardar imagen como** los escribe.
Contienen la imagen y nada más, que es lo que quieres al entregar el resultado,
y no lo que quieres si piensas seguir trabajando en ella. El último formato que usaste es el primero de esa lista.

Un formato en el que no se puede guardar el modo de pantalla actual aparece
atenuado en esa lista. Señálalo, o tócalo en una pantalla táctil, y te dice en
qué modos de pantalla se puede guardar.

### Importar una imagen

Al abrir una foto u otra imagen (PNG, JPG, GIF, BMP) se muestran tres conversiones una junto a otra - Nítida, Suave y Plana - y haces clic en la que prefieras. La que eliges se muestra en grande al lado. Suave es la que convierte los tonos en píxeles de tinta y de papel, y la lista **Tramado** bajo las vistas previas elige cómo: por defecto es el Floyd-Steinberg propio del importador, y la lista ofrece además los otros 30 métodos de ZX Paintbrush - umbrales, difusión de error, matrices de Bayer, puntos agrupados y superceldas. Elegir un método redibuja Suave, y también Nítida una vez elegido uno (Plana nunca tramea). Para asignar los colores directamente, sin ningún patrón, elige **Sin tramado** al principio de la lista: cada píxel toma simplemente el color permitido más cercano, en Suave y en Nítida. Los métodos ordenados continúan a través de las celdas de atributos, de modo que el patrón recorre toda la imagen; la difusión de error se queda dentro de cada celda, porque cada celda tiene sus dos colores. En los modos Layer 2 y LoRes la lista también funciona: cada píxel se coloca entre sus dos colores de paleta más cercanos y toda la imagen es un bloque, así que la difusión de error recorre toda la imagen.

Los controles de **Ubicación** que hay al lado fijan dónde queda la imagen en la pantalla; son los mismos que los del panel Referencia. **Ajustar** la muestra entera con franjas negras, **Rellenar** cubre la pantalla y recorta lo que sobra, **Estirar** la lleva al tamaño exacto de la pantalla sea cual sea su forma y **Centrar** la devuelve al centro. **Escala** la amplía alrededor de su centro (por debajo de cero queda reflejada), **Rotación** la gira, los campos de **Desplazamiento** y la cruceta la mueven píxel a píxel, y **Voltear H** y **Voltear V** la reflejan. Las vistas previas siguen cada cambio, y lo que la imagen deja sin cubrir queda negro. Si hay una imagen de referencia cargada, **Usar la ubicación de la referencia** coloca la importación justo donde está la referencia: primero alinea una foto sobre tu dibujo como referencia y después impórtala en ese sitio.

### Imágenes y animaciones GIF

Un GIF con más de un fotograma añade una fila debajo de las vistas previas. **Todos los fotogramas** crea una animación de pantalla en la capa actual, con cada fotograma visible tanto tiempo como en el GIF, con una precisión de 1/50 s. **Solo este fotograma** abre el fotograma mostrado como imagen fija: elígelo con el control deslizante y las vistas previas lo siguen.

La conversión, el tramado, la colocación y los demás ajustes se usan en todos los fotogramas, y en los modos con paleta propia se crea una sola paleta para todos. El número de fotogramas no tiene límite; un GIF largo solo tarda más en convertirse, y **Cancelar** lo detiene sin tocar tu imagen. Las demás capas se quedan como están y se ven igual en todos los fotogramas. Un solo Deshacer retira la animación entera.

Una imagen guardada como GIF queda como la ves: el Flash parpadea y una imagen GigaScreen alterna entre sus dos pantallas. Para guardar una animación, elige **Animación > Exportar animación > GIF animado**.

### Pegar una imagen de otro programa

Copia una imagen en otro programa, o haz una captura de pantalla, y pulsa Ctrl+V o elige **Editar > Pegar**. Lo que hayas copiado dentro de PixULA se pega primero. Se abre la misma ventana que al abrir una imagen, con las mismas opciones, incluida **Sin tramado**. La imagen empieza a su propio tamaño, en la selección o en la esquina superior izquierda; si es mayor que la pantalla, se ajusta a ella. Al aceptar se convierte en un sello flotante con sus propios atributos: arrástralo donde quieras y colócalo. Las partes transparentes, y todo lo que la imagen no cubre, dejan tu dibujo como estaba. Fija el tamaño y la rotación en la ventana, porque un sello con atributos propios no se puede escalar ni girar después.

Una imagen pegada usa la paleta que la pantalla ya tiene, y en Timex Hi-res los dos colores de la pantalla. Para que una imagen tenga su propia paleta, ábrela como archivo. Para un sello de un solo color, pon **Atributos** en el panel Transformar en Solo píxeles. Para que el dibujo se vea entre los píxeles de tinta, pon **Píxeles de papel** en Dejar el fondo.

### Guardar parte de una imagen

**Archivo > Guardar selección como** lista los mismos formatos que Guardar imagen como, cada uno abierto solo si la selección le sirve. PNG, BMP, GIF y JPEG aceptan cualquier rectángulo. ZXP, SEV, ZED, ASM, C, BIN y ATR aceptan celdas de atributos completas: la selección se ajusta primero a celdas y la barra de estado lo dice. ColorTiles acepta teselas completas de 16x16. Los formatos que son un volcado de una pantalla entera (SCR, cintas, MLT y similares) solo están abiertos cuando la selección es la pantalla entera. ASM, C, BIN y ATR escriben la parte fila a fila: el mapa de bits como un bloque de bytes por fila, de arriba abajo, y los atributos un byte por celda; lo hacen en los modos clásico, multicolor y ULAplus. Una selección a mano alzada o elíptica guarda su rectángulo envolvente. Un formato cerrado dice por qué al señalarlo. Guardar imagen como guarda la imagen entera e ignora la selección.

### Una imagen nueva desde una selección

**Edición > Nueva imagen desde la selección** convierte la selección en la imagen entera. La selección se ajusta primero a celdas completas. Pregunta antes de hacer nada, y Ctrl+Z devuelve la imagen anterior. Se conservan todas las capas, recortadas a ese bloque, que pasa a la esquina superior izquierda; el resto queda vacío, y el fondo allí es Papel blanco. El modo de pantalla sigue igual y la imagen queda sin título, así que el siguiente Guardar pide un nombre.

### Guardado automático y copias

PixULA puede guardar tu trabajo en el almacenamiento del propio navegador cada
pocos minutos y ofrecértelo si una sesión termina mal. Está desactivado hasta
que elijas la frecuencia: ajusta **Guardado automático cada (minutos, 0 =
desactivado)** en Preferencias, en General.
Tras cada autoguardado, la línea superior dice **Autoguardado** y la hora; si no se pudo escribir, dice **Sin autoguardar**.

También puedes elegir una carpeta del disco, y cada guardado automático
escribirá en ella una versión numerada: `picture V1.pixula`,
`picture V2.pixula`, etc. La numeración se lee de la carpeta cada vez, así que
al reabrir una imagen la serie continúa en vez de volver a V1, y dos sesiones
sobre la misma imagen comparten un único juego de versiones. Indica cuántas
conservar en Preferencias; por defecto son 20.

Algo que conviene saber. Un navegador no vuelve a abrir una carpeta elegida en
una sesión anterior sin que lo confirmes, y el temporizador del guardado
automático no puede pedirlo por ti. Así que la primera copia tras recargar se
detiene y te espera. Preferencias tiene un botón **Reanudar copias**, y
pulsarlo es la confirmación que espera el navegador.

{{formats}}
