## Padrões e pontilhado

Uma célula com duas cores não tem tom intermédio. Para sugerir um, intercala as
duas cores que tem e deixa o olho misturá-las, e a biblioteca de padrões existe
para lhe dar mosaicos que o fazem com intensidades conhecidas.

Para usar um, ative **Usar padrão** numa ferramenta que o ofereça – o
preenchimento e o pincel fazem-no – e escolha um mosaico no painel de padrões. A
ferramenta Padrão desenha sempre com um. O painel fica aberto enquanto a opção
estiver ativa. A ferramenta Esbatimento também pode esbater um padrão: defina o
seu **Pincel de esbatimento** como Padrão.

**Usar padrão no pincel.** O pincel redondo e o quadrado podem revelar um padrão em vez de pintar a cheio. Assinale **Usar padrão** nas opções e abre-se o painel Biblioteca de padrões. O padrão fica fixo à imagem, como se já estivesse por baixo, por isso os traços separados ou sobrepostos unem-se sem costuras. Substitui o que lá estava, exceto nos modos XOR, que não tocam nos intervalos do padrão. O botão direito limpa como habitualmente. Enquanto não escolher um mosaico, o pincel pinta a cheio.

**Manter fundo.** Enquanto uma ferramenta desenha com um padrão, as suas opções oferecem também **Manter fundo**. Assinale-a e o padrão é desenhado sobre a sua imagem: só são acrescentados os seus píxeis de tinta e os intervalos não tocam no que lá está. É uma única definição para o pincel, Padrão, Esbatimento e o preenchimento, e para aplicar o padrão a toda a tela. Cada célula mantém o seu próprio Papel, Brilho e Piscar. Mas uma célula só pode ter uma Tinta, por isso a tinta que já existe numa célula tocada muda para a Tinta do padrão, e o padrão assume o Brilho dessa célula. Os modos com uma cor para cada píxel não têm esse limite.

Os mosaicos chamados `density-NN` são gerados, e o número é a proporção real de
píxeis de tinta no mosaico: `density-25` tem tinta num quarto dos seus píxeis. As famílias meio-tom e
ruído cobrem a mesma gama de cinzentos com outra textura, para mudar o aspeto
de um tom sem mudar quão escuro ele é.

Também pode desenhar os seus próprios mosaicos no Editor de padrões e guardá-los
na sua biblioteca ao lado destes.

**A partir de imagem.** O botão **A partir de imagem...** no painel de padrões cria um preenchimento a partir de um ficheiro de imagem (PNG, JPG, GIF ou BMP). Uma janela mostra a peça tal como se vai repetir e oferece Brilho, Contraste, Escala, Tamanho da peça (quadrado de 8, 16 ou 32 pixéis) e os mesmos 31 métodos de pontilhado da importação; por omissão, Floyd-Steinberg. **Sem pontilhado**, no topo da lista, separa simplesmente em preto e branco, sem pontos. As partes escuras da imagem tornam-se píxeis de tinta. OK junta a peça à sua própria biblioteca com o nome do ficheiro - um segundo ficheiro com o mesmo nome passa a "nome 2" e nunca substitui o primeiro - e torna-a o padrão atual, pronta para o preenchimento e o pincel de padrão.

{{patterns}}
