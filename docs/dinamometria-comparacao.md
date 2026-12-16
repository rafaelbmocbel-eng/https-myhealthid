# Dinamometria: comparar exames por período e laudo comparativo

Onde: **Dinamometria › cliente › aba "Evolução"** (`/dinamometria/:id`). Só aparece o seletor quando o cliente tem dois ou
mais exames de dinamometria.

## O que o profissional faz

1. Escolhe o período: **Todos os exames**, **Últimos 3 meses**, **Últimos 6 meses**, **Último ano** ou **Escolher datas**
   (de / até, as duas pontas valem). Trocar de período recomeça com todos os exames do período marcados.
2. Dentro do período, pode **desmarcar** qualquer exame (e "Marcar todos" / "Desmarcar todos").
3. Os **gráficos, a tabela de histórico e a comparação** da aba usam só os exames marcados. Quando os exames passam de um
   ano para outro, as datas dos gráficos mostram o ano.
4. **Ver laudo comparativo** abre a prévia do PDF "Comparação da sua força" (a janela de prévia tem baixar, enviar e salvar
   como imagem, como nos outros relatórios). O PDF leva **todas as articulações que têm dois ou mais exames marcados**
   (a nota "No PDF: …" diz quais). O botão fica desativado enquanto não houver duas avaliações da mesma articulação.

## O que a comparação diz (linguagem para o cliente)

Para cada **lado** (joelho direito, joelho esquerdo; nas outras articulações, o nome dela + direito/esquerdo) e cada
**músculo** (no joelho: quadríceps e posteriores), do **primeiro ao último exame marcado** em que o músculo foi medido:

- força de agora, força do começo (com a data), **melhor resultado** do período (só mostrado quando não é o último) e a
  mudança em %;
- veredito: **Melhorou** / **Praticamente igual** / **Diminuiu**. Conta como mudança real quando a diferença chega ao
  limite de "Mudança real" dos Critérios (padrão 15%, `Criterios.mudanca`); abaixo disso é "praticamente igual". É a mesma
  regra do histórico da aba, e "Diminuiu" aparece em amarelo (atenção), não em vermelho;
- **diferença entre os lados** de cada grupo muscular: quem era o lado mais fraco e com quantos % da força do outro, no
  começo e agora. A mudança só conta quando passa de **metade da folga** que os Critérios dão para "equilibrado" (com
  simetria adequada ≥ 90%, a folga é de 10 pontos e a mudança real começa em 5 pontos);
- um resumo no topo (quantos músculos aumentaram / ficaram iguais / diminuíram, maior ganho, maior queda).

O PDF traz, por articulação: resumo, **"Avaliações comparadas"** (uma etiqueta com a data de cada exame, em ordem; quebra
de linha quando são muitas), um quadro por lado (cada músculo mostra a data do valor de agora, a data da primeira
avaliação e, quando é outro, o melhor resultado com a data), "O que mudou" em frases com as datas, dois gráficos (um por
grupo muscular, direito × esquerdo em cada avaliação; o eixo marca as datas com o ano, `dd/mm/aa`, no máximo umas 6 e
sempre a última), a tabela de todas as avaliações (valor e % desde a anterior, e a simetria de cada exame) e "Diferença
entre os lados". Fecha com o texto "O que isso significa para você" e o aviso de que não substitui a consulta. O nome do
cliente segue a regra dos documentos (maiúsculo e sem acento).

## Zoom na prévia do PDF

A janela de prévia (`PreviaPdfDialog`, a mesma dos relatórios técnico, do cliente e comparativo) dá zoom de **100% a 400%**:
botões **+** e **−** (de 25% em 25%), **Ajustar à tela** (volta a 100%), **pinça com dois dedos** no celular e
**Ctrl + roda do mouse** no computador. Ampliada, a prévia rola para os lados e para baixo; o ponto que estava no centro
(ou entre os dedos) fica parado. Abrir outro arquivo volta para 100%. As páginas são desenhadas com 3× a resolução
(`scale: 3` no pdfjs) para o texto continuar nítido ampliado. As contas do zoom ficam em `src/lib/dinamometria/zoomPrevia.ts`.

## O que não entra (de propósito, por enquanto)

Fadiga, razão antagonista/agonista, taxa de desenvolvimento de força e os valores normais por idade e sexo continuam só no
relatório técnico e no relatório do cliente de **uma** avaliação. O comparativo olha a força de pico e a simetria, que é o
que o cliente entende de primeira.

## Código

- `src/lib/dinamometria/comparacao.ts`: período, escolha dos exames, comparação e frases (só cálculo e texto).
- `src/lib/dinamometria/relatorioComparativo.ts`: o PDF (reaproveita as peças de `relatorio.ts`).
- `src/components/dinamometria/SeletorDeExames.tsx` e `ComparacaoDosLados.tsx`: a tela.
- `src/components/dinamometria/PreviaPdfDialog.tsx` e `src/lib/dinamometria/zoomPrevia.ts`: a prévia e o zoom.
- Testes: `dinamometriaComparacao.test.ts` (cálculo), `dinamometriaComparativoPdf.test.ts` (PDF), `dinamometriaComparacaoTela.test.tsx`
  (aba Evolução), `previaPdfZoom.test.tsx` (zoom da prévia).
