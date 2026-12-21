# Fase 2 — versão em português e licença dos cinco questionários (21/12/2026)

Conferência feita antes de escrever qualquer item dos questionários no app: PCS, TSK, PHQ-9, CSI e painDETECT.
**Nenhum item, texto ou tabela de pontos desses instrumentos foi copiado para o repositório.** O app só pode usar o texto
depois de a licença estar resolvida (quando houver) e de o Rafael aprovar.

## Como esta conferência foi feita (e o que NÃO foi confirmado)

- Os artigos de validação foram achados e lidos (resumo) no PubMed.
- Os **sites dos donos dos direitos não abriram** a partir do ambiente onde o trabalho foi feito (bloqueio de rede): McGill (PCS),
  NIH HEAL (painDETECT), phqscreeners.com (PHQ-9), PMC, SciELO. Por isso o que está escrito sobre **licença** vem de resumos de
  buscas na internet, **não** da leitura da página oficial. Antes de publicar qualquer item, confirmar na página oficial ou por
  e-mail com o dono dos direitos.

## Quadro-resumo

| Instrumento | Versão em português (Brasil) | Validada no Brasil? | Licença (o que apareceu) | Risco para usar no app |
|---|---|---|---|---|
| **PHQ-9** (depressão, 9 itens) | Sim — tradução de Fraguas et al. (2006), no site oficial | Sim — Santos et al., Cad Saúde Pública 2013;29(8):1533-43 (corte ≥ 9 na população geral) | Várias cópias trazem "No permission required to reproduce, translate, display or distribute". Pfizer aparece como detentora em algumas cópias; outras fontes divergem | **Baixo**, mas confirmar o texto no site oficial |
| **CSI** (sensibilização central, 25 itens) | Sim — CSI-BP, Caumo et al. 2017 (Neblett, autor do original, é coautor) | Sim — consistência 0,91 e teste-reteste 0,91, 4 fatores | **Nenhuma regra de uso encontrada.** Criado pela PRIDE Research Foundation (Dallas). A licença Creative Commons vista é do **artigo**, não do questionário | **Médio** — pedir autorização à PRIDE |
| **TSK** (cinesiofobia, 17 itens) | Sim — Siqueira et al. 2007 (Acta Ortop Bras) | Sim — de Souza et al. 2008 (Spine): consistência 0,82, reprodutibilidade 0,93 | **Nenhuma licença aberta encontrada.** Original: Miller, Kori e Todd, Clin J Pain 1991; uma reimpressão traz "© 1995 IASP, com permissão" | **Médio** — direitos pouco claros |
| **PCS** (catastrofização da dor, 13 itens) | Sim — BP-PCS, Sehn et al. 2012 (Pain Med) | Sim — consistência 0,91, 3 fatores confirmados | Segundo a página do autor (via busca), é **licenciada pela Mapi Research Trust** em nome de M. Sullivan. Valores não encontrados | **Médio/alto** — exige licença |
| **painDETECT** (dor neuropática) | Só **adaptação cultural**, Rio et al. 2022 (Braz J Anesthesiol); 30 pacientes no pré-teste | **Não completamente**: falta validar acerto (sensibilidade/especificidade) no Brasil | Cópia do NIH HEAL traz "IQVIA 2022 — qualquer uso exige permissão escrita prévia", com formulário de pedido de licença. Cópias antigas: "© Pfizer Pharma GmbH 2005" | **Alto** — licença paga/formal e validação incompleta |

## Referências (via PubMed, salvo indicação)

- PCS: Sehn F et al. Pain Med 2012;13(11):1425-35. [DOI](https://doi.org/10.1111/j.1526-4637.2012.01492.x) (PMID 23036076)
- CSI: Caumo W et al. J Pain Res 2017;10:2109-22. [DOI](https://doi.org/10.2147/JPR.S131479) (PMID 28979158)
- painDETECT: Rio JPM et al. Braz J Anesthesiol 2022;72(1):44-8. [DOI](https://doi.org/10.1016/j.bjane.2021.06.013) (PMID 34229028; Freynhagen, autor do original, é coautor)
- TSK e FABQ: de Souza FS et al. Spine 2008;33(9):1028-33. [DOI](https://doi.org/10.1097/BRS.0b013e31816c8329) (PMID 18427325)
- TSK, adaptação: Siqueira FB, Teixeira-Salmela LF, Magalhães LC. Acta Ortop Bras 2007;15(1):19-24. [DOI](https://doi.org/10.1590/S1413-78522007000100004) (achado por busca na internet)
- PHQ-9: Santos IS et al. Cad Saúde Pública 2013;29(8):1533-43 (achado por busca na internet; não veio na busca do PubMed)
- Relacionado (PHQ-8, a mesma família do PHQ-9; o app hoje usa o PHQ-4): Lua I et al. Cad Saúde Pública 2022;38(6):e00176421. [DOI](https://doi.org/10.1590/0102-311XEN176421) (PMID 35766627)

## O que isso muda no plano

1. **PHQ-9 primeiro.** É o de menor risco de licença e já tem corte validado no Brasil. Atenção: o **item 9 pergunta sobre pensar
   em se machucar ou em morrer**. Antes de entrar no app é preciso o texto de acolhimento e o que a tela faz quando a resposta
   for positiva (decisão do Rafael, já na lista de pendências).
2. **CSI e TSK** depois de resposta por e-mail dos donos dos direitos (PRIDE; IASP / Clinical Journal of Pain).
3. **PCS** depende de licença da Mapi Research Trust.
4. **painDETECT por último**: licença formal e a versão brasileira ainda não mostrou sensibilidade/especificidade.
5. **Não alterar o texto dos itens.** Usar a redação oficial em português, sem "melhorar" palavras, porque a validação vale
   para aquele texto.
6. Em todos, a tela deve continuar dizendo que é **triagem para orientar o cuidado, não diagnóstico**, e os pontos de corte só
   se fixam depois do piloto (fase 4).

## Estado em 21/12/2026 (depois do OK do Rafael na tela de exemplo)

- **Pronto e ainda não ligado a nenhuma tela:** o acolhimento do item 9 do PHQ-9 (`src/lib/acolhimentoItem9.ts`,
  `src/components/paciente/AcolhimentoItem9.tsx`, testes em `src/test/acolhimentoItem9.test.tsx`). Nenhum cliente vê isso hoje.
  Regras: aparece com qualquer resposta ao item 9 diferente de "nenhuma vez"; reforço ("vale procurar um profissional ainda esta
  semana") com "mais da metade dos dias" ou "quase todos os dias"; vale para free e premium; não guarda nada nem avisa ninguém.
- **Troca de palavra em relação à tela de exemplo:** o título era "Obrigado por contar isso" (marca gênero) e ficou
  "Agradecemos por você ter contado isso".
- **Falta para o PHQ-9 entrar:** (1) o texto oficial em português dos 9 itens e das respostas, copiado do site oficial sem
  alterar palavras; (2) conferir lá a frase de uso; (3) o OK final do Rafael; (4) a decisão sobre o aviso ao profissional
  vinculado, que depende de advogado ou encarregado de dados e **não foi construído**.
