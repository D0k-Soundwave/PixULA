## Ficheiros

Há duas coisas diferentes que pode guardar, e é importante escolher a certa.

**Um projeto** guarda o seu trabalho tal como o deixou: cada camada, a paleta, o
modo de ecrã, as suas ferramentas e respetivas definições, a imagem de
referência e o sítio para onde estava a olhar. É um ficheiro `.pixula`, escrito
por **Ficheiro > Guardar projeto**, e é o que deve usar enquanto uma imagem
ainda está em curso.

Um projeto que contém uma animação é guardado de uma forma mais recente que comprime cada fotograma uma só vez, por isso não abre no PixULA 0.1.0-beta.2 ou anterior. Um projeto sem animação abre em todas as versões.

**Uma imagem** é um único ecrã achatado num formato que outro programa entende
– um `.scr` para um emulador, um `.png` para mostrar a alguém, um `.tap` para
carregar em hardware real. **Ficheiro > Guardar imagem como** escreve-os.
Contêm a imagem e mais nada, que é o que quer ao entregar o resultado, e não o
que quer se tenciona continuar a trabalhar nela. O último formato usado é o primeiro dessa lista.

Um formato em que o modo de ecrã atual não pode ser guardado aparece a cinzento
nessa lista. Aponte para ele, ou toque-lhe num ecrã tátil, e ele indica os modos
de ecrã em que pode ser guardado.

### Importar uma imagem

Ao abrir uma foto ou outra imagem (PNG, JPG, GIF, BMP) aparecem três conversões lado a lado - Nítida, Suave e Plana - e clica-se na que se preferir. A que escolher aparece em grande ao lado. A Suave é a que transforma tons em píxeis de tinta e de papel, e a lista **Pontilhado** por baixo das pré-visualizações escolhe como: por omissão é o Floyd-Steinberg próprio da importação, e a lista oferece ainda os outros 30 métodos do ZX Paintbrush - limiares, difusão de erro, matrizes de Bayer, pontos agrupados e supercélulas. Escolher um método redesenha a Suave, e também a Nítida depois de escolhido um (a Plana nunca pontilha). Para fazer corresponder as cores diretamente, sem qualquer padrão, escolha **Sem pontilhado** no topo da lista: cada píxel fica simplesmente com a cor permitida mais próxima, na Suave e na Nítida. Os métodos ordenados continuam através das células de atributos, pelo que o padrão percorre a imagem toda; a difusão de erro fica dentro de cada célula, porque cada célula tem as suas duas cores. Nos modos Layer 2 e LoRes a lista também funciona: cada píxel é colocado entre as suas duas cores de paleta mais próximas e a imagem toda é um só bloco, pelo que a difusão de erro percorre a imagem toda.

Os controlos de **Posicionamento** ao lado definem onde a imagem fica no ecrã - são os mesmos do painel Referência. **Ajustar** mostra-a inteira com faixas pretas, **Preencher** cobre o ecrã e corta o que sobra, **Esticar** leva-a ao tamanho exato do ecrã seja qual for a sua forma, e **Centrar** devolve-a ao meio. **Escala** amplia-a em torno do seu centro (abaixo de zero fica espelhada), **Rotação** roda-a, os campos de **Deslocamento** e o comando direcional movem-na um pixel de cada vez, e **Espelhar H** e **Espelhar V** espelham-na. As pré-visualizações acompanham cada alteração, e o que a imagem deixa por cobrir fica preto. Se houver uma imagem de referência carregada, **Usar o posicionamento da referência** põe a importação exatamente onde a referência está: alinhe primeiro uma fotografia sobre o seu desenho como referência e depois importe-a nesse sítio.

### Imagens e animações GIF

Um GIF com mais de um fotograma acrescenta uma linha por baixo das pré-visualizações. **Todos os fotogramas** faz uma animação de ecrã na camada atual, com cada fotograma visível tanto tempo como no GIF, com a precisão de 1/50 s. **Só este fotograma** abre o fotograma mostrado como imagem fixa: escolha-o com o controlo deslizante e as pré-visualizações acompanham.

A conversão, o pontilhado, a colocação e as outras definições aplicam-se a todos os fotogramas, e nos modos com paleta própria é criada uma só paleta para todos. O número de fotogramas não tem limite; um GIF longo só demora mais a converter, e **Cancelar** interrompe-o sem tocar na sua imagem. As outras camadas ficam como estão e aparecem iguais em todos os fotogramas. Um só Desfazer retira a animação inteira.

Uma imagem guardada como GIF fica como a vê: o Flash pisca e uma imagem GigaScreen alterna entre os seus dois ecrãs. Para guardar uma animação, escolha **Animação > Exportar animação > GIF animado**.

### Colar uma imagem de outro programa

Copie uma imagem noutro programa, ou faça uma captura de ecrã, e prima Ctrl+V ou escolha **Editar > Colar**. O que tiver copiado dentro do PixULA é colado primeiro. Abre-se a mesma janela que ao abrir uma imagem, com as mesmas opções, incluindo **Sem pontilhado**. A imagem começa no seu próprio tamanho, na seleção ou no canto superior esquerdo; se for maior do que o ecrã, é ajustada a ele. Ao aceitar, torna-se um carimbo flutuante com os seus próprios atributos: arraste-o para onde quiser e coloque-o. As partes transparentes, e tudo o que a imagem não cobre, deixam o seu desenho como estava. Defina o tamanho e a rotação na janela, porque um carimbo com atributos próprios não pode ser redimensionado nem rodado depois.

Uma imagem colada usa a paleta que o ecrã já tem, e em Timex Hi-res as duas cores do ecrã. Para dar a uma imagem uma paleta própria, abra-a antes como ficheiro. Para um carimbo de uma só cor, ponha **Atributos** no painel Transformação em Só píxeis. Para deixar ver o desenho entre os píxeis de tinta, ponha **Píxeis de papel** em Deixar o fundo.

### Guardar parte de uma imagem

**Ficheiro > Guardar seleção como** lista os mesmos formatos que Guardar imagem como, cada um aberto só se a seleção lhe servir. PNG, BMP, GIF e JPEG aceitam qualquer retângulo. ZXP, SEV, ZED, ASM, C, BIN e ATR aceitam células de atributos inteiras: a seleção é primeiro ajustada às células e a barra de estado di-lo. ColorTiles aceita peças inteiras de 16x16. Os formatos que são um despejo de um ecrã inteiro (SCR, fitas, MLT e semelhantes) só estão abertos quando a seleção é o ecrã inteiro. ASM, C, BIN e ATR escrevem a parte linha a linha: o bitmap como um bloco de bytes por linha, de cima para baixo, e os atributos um byte por célula; fazem-no nos modos clássico, multicolor e ULAplus. Uma seleção à mão livre ou elíptica guarda o seu retângulo envolvente. Um formato fechado diz porquê quando se aponta para ele. Guardar imagem como guarda a imagem toda e ignora a seleção.

### Uma imagem nova a partir de uma seleção

**Editar > Nova imagem a partir da seleção** transforma a seleção na imagem toda. A seleção é primeiro ajustada a células inteiras. Pergunta antes de fazer seja o que for, e Ctrl+Z devolve a imagem antiga. Todas as camadas ficam, cortadas a esse bloco, que passa para o canto superior esquerdo; o resto fica vazio, e o fundo aí é Papel branco. O modo de ecrã mantém-se e a imagem fica sem título, pelo que o próximo Guardar pede um nome.

### Gravação automática e cópias

O PixULA pode guardar o seu trabalho no armazenamento do próprio navegador a
cada poucos minutos e oferecê-lo de volta se uma sessão acabar mal. Está
desligado até escolher a frequência: defina **Gravação automática a cada
(minutos, 0 = desligado)** nas Preferências, em Geral.
Depois de cada gravação automática, a linha de cima diz **Guardado autom.** e a hora; se não foi possível gravar, diz **Não guardado**.

Também pode escolher uma pasta no disco, e cada gravação automática escreverá
nela uma versão numerada – `picture V1.pixula`, `picture V2.pixula`, e assim
por diante. A numeração é lida da pasta de cada vez, por isso reabrir uma
imagem continua a sequência em vez de recomeçar em V1, e duas sessões na mesma
imagem partilham um único conjunto de versões. Defina quantas manter nas
Preferências; o valor predefinido é 20.

Uma coisa a esperar. Um navegador não reabre uma pasta escolhida numa sessão
anterior sem a sua confirmação, e o temporizador da gravação automática não a
pode pedir por si. Por isso, a primeira cópia depois de recarregar para e
espera por si. As Preferências têm um botão **Retomar cópias**, e premi-lo é a
confirmação de que o navegador está à espera.

{{formats}}
