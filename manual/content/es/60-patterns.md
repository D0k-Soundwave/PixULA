## Patrones y tramado

Una celda con dos colores no tiene tono intermedio. Para sugerir uno
intercalas los dos colores que tienes y dejas que el ojo los mezcle, y la
biblioteca de patrones existe para darte teselas que lo hacen con intensidades
conocidas.

Para usar una, activa **Usar patrón** en una herramienta que lo ofrezca (el
relleno y el pincel lo hacen) y elige una tesela del panel de patrones. La
herramienta Patrón siempre dibuja con uno. El panel está abierto mientras la opción
está activada. La herramienta Desvanecido también puede desvanecer un patrón:
pon su **Pincel de desvanecido** en Patrón.

**Usar patrón en el pincel.** El pincel redondo y el cuadrado pueden descubrir un patrón en lugar de pintar en sólido. Marca **Usar patrón** en sus opciones y se abre el panel Biblioteca de patrones. El patrón queda fijo a la imagen, como si ya estuviera debajo, así que los trazos separados o superpuestos encajan sin costuras. Sustituye lo que había, salvo en los modos XOR, que no tocan los huecos del patrón. El botón derecho borra como siempre. Mientras no elijas una tesela, el pincel pinta en sólido.

**Conservar fondo.** Mientras una herramienta dibuja con un patrón, sus opciones ofrecen también **Conservar fondo**. Márcalo y el patrón se dibuja sobre tu imagen: solo se añaden sus píxeles de tinta y los huecos no tocan lo que hay. Es un único ajuste para el pincel, Patrón, Desvanecido y el relleno, y para aplicar el patrón a todo el lienzo. Cada celda conserva su propio Papel, Brillo y Flash. Pero una celda solo puede tener una Tinta, así que la tinta que ya hay en una celda tocada cambia a la Tinta del patrón, y el patrón toma el Brillo de esa celda. Los modos con un color para cada píxel no tienen ese límite.

Las teselas llamadas `density-NN` son generadas, y el número es la proporción
real de píxeles de tinta de la tesela: `density-25` tiene tinta en un cuarto de sus píxeles. Las familias
de semitono y ruido cubren la misma gama de grises con otra textura, así que
puedes cambiar el aspecto de un tono sin cambiar lo oscuro que es.

También puedes dibujar tus propias teselas en el Editor de patrones y
guardarlas en tu biblioteca junto a estas.

**Desde imagen.** El botón **Desde imagen...** del panel de patrones crea un relleno a partir de un archivo de imagen (PNG, JPG, GIF o BMP). Un cuadro muestra la pieza tal como se repetirá y ofrece Brillo, Contraste, Escala, Tamaño de pieza (cuadrado de 8, 16 o 32 píxeles) y los mismos 31 métodos de tramado que el importador; por defecto, Floyd-Steinberg. **Sin tramado**, al principio de la lista, separa simplemente en blanco y negro, sin puntos. Las partes oscuras de la imagen se convierten en píxeles de tinta. Aceptar añade la pieza a tu propia biblioteca con el nombre del archivo - un segundo archivo con el mismo nombre pasa a ser "nombre 2" y nunca sustituye al primero - y la deja como patrón actual, lista para el relleno y el pincel de patrón.

{{patterns}}
