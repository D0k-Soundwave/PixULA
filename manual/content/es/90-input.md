## Ratón, lápiz y tacto

### Ratón

El botón izquierdo dibuja píxeles de tinta y el derecho píxeles de papel. Mayús y clic
derecho abre el menú del lienzo, que es la forma de llegar a cortar, copiar y
pegar mientras una herramienta usa el botón derecho para dibujar.

Cuando hay algo seleccionado, el menú del lienzo también lo voltea, lo gira y lo invierte, cambia sus atributos y lo guarda. Con la herramienta Selección basta un clic derecho para abrirlo.

Mantén pulsada **X** mientras arrastras para que el pincel, la goma, la forma o la figura sigan una línea horizontal, o **Y** para una vertical. La línea pasa por el punto donde pulsaste el botón (o la tecla); pulsa la otra tecla para girar la esquina y suéltala para dibujar libremente otra vez. Un toque en **X** sin arrastrar sigue intercambiando Tinta y Papel, ahora al soltar la tecla.

Mantén pulsada **Alt** y haz clic para tomar los colores bajo el puntero sin dejar tu herramienta; suelta Alt y sigue dibujando. En los modos Layer 2 y LoRes el botón izquierdo toma la Tinta y el derecho el Papel. Las teclas **[** y **]** hacen más pequeño y más grande el pincel, la goma o una línea. Cada herramienta conserva sus ajustes, también después de cerrar PixULA y volver.

### Lápiz

La punta del lápiz dibuja con la herramienta seleccionada y no se puede
reasignar. Todos los demás controles del lápiz sí, en **Preferencias > Lápiz**.

De fábrica, el botón lateral dibuja píxeles de papel, igual que el botón derecho del
ratón, y el extremo borrador borra. La lista de Preferencias ofrece además el
cuentagotas, desplazar la vista, deshacer, rehacer, intercambiar Tinta y Papel,
el menú del lienzo y volver a la herramienta anterior.

La presión cambia el tamaño y el flujo del pincel en la medida que tú fijes. La
inclinación se usa cuando el lápiz la informa.

![La ventana Preferencias, con la sección del lápiz](img/dialog-preferences.png)

*Preferencias. La sección del lápiz asigna cada control de tu lápiz; la prueba
del lápiz, debajo, informa de lo que el navegador recibe realmente.*

Si un botón no parece hacer nada, prueba la **Prueba del lápiz**. Pulsa cada
parte del lápiz sobre el recuadro y se iluminará lo que reciba el navegador.
Los controladores de tableta varían en lo que dejan pasar (un segundo botón
lateral, en particular, a menudo no llega al navegador) y esta prueba te dice
qué hace el tuyo.

{{pen}}

### Tacto

Un dedo puede hacer todo lo que hace un ratón, y puedes desactivar el dibujo con
él sin perder lo demás. Dos dedos desplazan la vista y hacen zoom al pellizcar,
y una pulsación larga abre el menú del lienzo. Apoyar dos dedos no deja ninguna
marca en el dibujo ni altera una selección.

Tres reglas distintas impiden que una mano apoyada estropee un trazo:

- Un toque que llega mientras ya hay un lápiz o un botón del ratón pulsado se
  ignora. Es la mano que sujeta el dispositivo, no una segunda persona
  dibujando.
- Un toque que llega poco después de la última detección del lápiz también se
  ignora. La duración de esa ventana la decides tú; por defecto es medio
  segundo.
- El dibujo táctil puede desactivarse por completo, dejando al tacto el
  desplazamiento y el zoom.

Este último ajuste está en la barra de estado y no en Preferencias, porque es
el que con más probabilidad querrás cambiar a mitad de un dibujo. Muestra su
estado en todo momento, y un clic lo cambia.

Un toque rechazado no hace nada: tampoco desplaza el lienzo. Una palma
despistada que moviera la vista a mitad de trazo no sería mejor que una que
dibujara sobre él.
