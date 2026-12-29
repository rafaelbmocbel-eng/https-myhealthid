/*
 * Hipóteses de grupos musculares, incômodos e condutas por região do laudo postural. Tudo é hipótese tirada da foto, para o
 * fisioterapeuta conferir no exame físico: nada aqui é diagnóstico. Cada bloco diz o quanto a pesquisa sustenta a ligação
 * ("evidência") e cita só estudos que foram conferidos no PubMed (lista em docs/laudo-postural-referencias.md).
 */

export type Evidencia = 'consistente' | 'limitada' | 'conflitante' | 'clinica';

export const ROTULO_EVIDENCIA: Record<Evidencia, string> = {
  consistente: 'pesquisa consistente',
  limitada: 'pesquisa limitada',
  conflitante: 'pesquisa conflitante',
  clinica: 'hipótese clínica, sem estudo conferido',
};

export interface FonteDoLaudo {
  /** Como aparece no laudo: "Mahmoud 2019". */
  rotulo: string;
  doi?: string;
  pmid?: string;
}

export const FONTES = {
  ferreira2011: { rotulo: 'Ferreira 2011', doi: '10.1016/j.jmpt.2011.05.018' },
  negrini2018: { rotulo: 'Negrini 2018', doi: '10.1186/s13013-017-0145-8' },
  heath1993: { rotulo: 'Heath e Staheli 1993', pmid: '8459023' },
  nichele2025: { rotulo: 'Nichele da Rosa 2025', doi: '10.1016/j.jbmt.2025.02.003' },
  redmond2008: { rotulo: 'Redmond 2008', doi: '10.1186/1757-1146-1-6' },
  mahmoud2019: { rotulo: 'Mahmoud 2019', pmid: '31773477', doi: '10.1007/s12178-019-09594-y' },
  sheikhhoseini2018: { rotulo: 'Sheikhhoseini 2018', pmid: '30107937', doi: '10.1016/j.jmpt.2018.02.002' },
  chaudhuri2023: { rotulo: 'Chaudhuri 2023', pmid: '37859911', doi: '10.7759/cureus.45471' },
  falla2004: { rotulo: 'Falla 2004', pmid: '15454700', doi: '10.1097/01.brs.0000141170.89317.0e' },
  jull2009: { rotulo: 'Jull 2009', pmid: '19632880', doi: '10.1016/j.math.2009.05.004' },
  prins2008: { rotulo: 'Prins 2008', pmid: '18574749', doi: '10.1080/09593980701704089' },
  wang1999: { rotulo: 'Wang 1999', pmid: '10453769', doi: '10.1016/s0003-9993(99)90084-9' },
  yoo2018: { rotulo: 'Yoo 2018', pmid: '29706711', doi: '10.1589/jpts.30.584' },
  park2015: { rotulo: 'Park 2015', pmid: '24561786', doi: '10.3233/BMR-140458' },
  raczkowski2010: { rotulo: 'Raczkowski 2010', pmid: '22371777', doi: '10.5114/aoms.2010.14262' },
  kobayashi2020: { rotulo: 'Kobayashi 2020', pmid: '32429019', doi: '10.31616/asj.2019.0374' },
  schmid2026: { rotulo: 'Schmid 2026', pmid: '42501605', doi: '10.1016/j.clinbiomech.2026.106931' },
  alzahrani2021: { rotulo: 'Alzahrani 2021', pmid: '34300118', doi: '10.3390/ijerph18147669' },
  rabelo2017: { rotulo: 'Rabelo 2017', pmid: '29157738', doi: '10.1016/j.bjpt.2017.10.002' },
  laird2014: { rotulo: 'Laird 2014', pmid: '25012528', doi: '10.1186/1471-2474-15-229' },
  sugavanam2025: { rotulo: 'Sugavanam 2025', pmid: '39166267', doi: '10.1080/09638288.2024.2385070' },
  zahari2024: { rotulo: 'Zahari 2024', pmid: '38555902' },
  neal2014: { rotulo: 'Neal 2014', pmid: '25558288', doi: '10.1186/s13047-014-0055-4' },
  kamel2024: { rotulo: 'Kamel 2024', pmid: '38561773', doi: '10.1186/s13018-024-04688-x' },
} satisfies Record<string, FonteDoLaudo>;

export type IdDaFonte = keyof typeof FONTES;

export function linkDaFonte(f: FonteDoLaudo): string | null {
  if (f.doi) return `https://doi.org/${f.doi}`;
  if (f.pmid) return `https://pubmed.ncbi.nlm.nih.gov/${f.pmid}/`;
  return null;
}

export interface HipoteseMuscular {
  /** Grupos que podem estar tensos, encurtados ou hiperativos. */
  tensos: string[];
  /** Grupos que podem estar fracos ou inibidos. */
  fracos: string[];
  incomodos: string[];
  /** Só entram em questão se o exame físico confirmar o encurtamento. */
  alongar: string[];
  /** Só entram em questão se o exame físico confirmar a fraqueza. */
  fortalecer: string[];
  evidenciaMusculos: Evidencia;
  evidenciaIncomodos: Evidencia;
  /** O que a pesquisa mostra, sem ir além do que os estudos dizem. */
  nota: string;
  /** Vale só para menores de 18 anos ou idade desconhecida. */
  notaMenores?: string;
  fontes: IdDaFonte[];
  /** Quando preenchido, a região não tem hipótese muscular com apoio em estudo; é a descrição curta do caso ("joelho em varo"). */
  semHipotese?: string;
}

const VAZIA: HipoteseMuscular = {
  tensos: [], fracos: [], incomodos: [], alongar: [], fortalecer: [],
  evidenciaMusculos: 'clinica', evidenciaIncomodos: 'clinica', nota: '', fontes: [],
};

const hip = (h: Partial<HipoteseMuscular>): HipoteseMuscular => ({ ...VAZIA, ...h });

export const temHipotese = (h: HipoteseMuscular) => !h.semHipotese && h.tensos.length + h.fracos.length + h.incomodos.length > 0;

export type LadoDoCorpo = 'direito' | 'esquerdo';

// O catálogo não sabe o lado de quem foi medido e escreve "do lado mais alto"; o relatório da posição sabe e escreve o lado de verdade.
// A frase mais comprida vem primeiro: "do lado mais alto da pelve" tem de ser trocada antes de "do lado mais alto".
const FRASES_DE_LADO: readonly RegExp[] = [/do lado para onde a cabeça inclina/g, /do lado da inclinação/g, /do lado mais alto da pelve/g, /do lado mais alto/g];

/** Troca as frases de lado do catálogo pelo lado de quem foi medido ("do lado esquerdo"); sem lado, devolve o texto como está. */
export function escreverLado(texto: string, lado: LadoDoCorpo | null): string {
  if (!lado) return texto;
  return FRASES_DE_LADO.reduce((t, re) => t.replace(re, `do lado ${lado}`), texto);
}

/** A mesma hipótese com o lado escrito nas listas; o objeto do catálogo não é alterado. */
export function hipoteseComLado(h: HipoteseMuscular, lado: LadoDoCorpo | null): HipoteseMuscular {
  if (!lado) return h;
  const trocar = (lista: string[]) => lista.map((t) => escreverLado(t, lado));
  return { ...h, tensos: trocar(h.tensos), fracos: trocar(h.fracos), incomodos: trocar(h.incomodos), alongar: trocar(h.alongar), fortalecer: trocar(h.fortalecer) };
}

const PELVE = hip({
  tensos: ['Quadrado lombar do lado mais alto da pelve'],
  fracos: ['Glúteo médio e glúteo máximo (conferir nos testes de força)'],
  incomodos: ['Tensão ou dor na lombar de um lado'],
  alongar: ['Quadrado lombar do lado mais alto'],
  fortalecer: ['Glúteo médio e glúteo máximo'],
  nota: 'Antes de pensar em músculo, confirmar se a pelve está mesmo desnivelada (apoio nas duas pernas) e se as pernas têm o mesmo comprimento: a perna mais curta inclina a pelve e pode curvar a coluna, com a convexidade para o lado dela (Raczkowski 2010; Kobayashi 2020, em crianças com diferença de 20 mm ou mais). O sinal de Trendelenburg não prova fraqueza do glúteo médio: a falta do glúteo máximo também pode produzi-lo (Schmid 2026).',
  fontes: ['raczkowski2010', 'kobayashi2020', 'schmid2026'],
});

const PELVE_E_LORDOSE_ANTERIOR = hip({
  tensos: ['Flexores do quadril (iliopsoas e reto femoral) e eretores da lombar'],
  fracos: ['Abdômen (reto e oblíquos) e glúteo máximo'],
  incomodos: ['Cansaço ou dor na lombar'],
  alongar: ['Flexores do quadril'],
  fortalecer: ['Abdômen e glúteo máximo'],
  evidenciaMusculos: 'clinica', evidenciaIncomodos: 'conflitante',
  nota: 'A revisão sobre a "síndrome cruzada inferior" fala em tensão do iliopsoas, do reto femoral e de outros músculos da perna, mas diz que há pouca informação e que os achados são inconclusivos (Zahari 2024). Quanto à dor: pessoas com e sem dor lombar não diferiram na lordose nem na inclinação da pelve em um estudo (Laird 2014), e uma revisão achou a pelve só um pouco mais inclinada em quem tem dor, sem conclusão firme (Sugavanam 2025).',
  fontes: ['zahari2024', 'laird2014', 'sugavanam2025'],
});

/**
 * Hipóteses por região, na mesma chave do `CATALOGO`. Onde o sentido da medida muda a leitura, a chave leva ":sentido" (ex.:
 * "joelho:valgo"); sem a chave com sentido vale a chave simples.
 */
export const MUSCULOS: Record<string, HipoteseMuscular> = {
  cabeca: hip({
    tensos: ['Trapézio superior, esternocleidomastoideo (ECM), escalenos e elevador da escápula, do lado para onde a cabeça inclina'],
    incomodos: ['Tensão no pescoço e no ombro do lado da inclinação'],
    alongar: ['Trapézio superior e ECM do lado da inclinação'],
    nota: 'Uma inclinação pequena da cabeça é comum em quem não tem queixa: no estudo de Ferreira 2011, 88% das pessoas tinham alguma. Vale investigar quando passa do erro do método e há dor ou limitação de movimento do pescoço.',
    fontes: ['ferreira2011'],
  }),
  ombros: hip({
    tensos: ['Trapézio superior e elevador da escápula do lado mais alto'],
    fracos: ['Trapézio inferior e serrátil anterior do lado mais alto'],
    incomodos: ['Tensão no pescoço e na parte de cima das costas do lado mais alto'],
    alongar: ['Trapézio superior e elevador da escápula do lado mais alto'],
    fortalecer: ['Trapézio inferior e serrátil anterior'],
    nota: 'Um pequeno desnível entre os ombros é comum: no estudo de Ferreira 2011, 68% tinham o ombro direito mais baixo. Por si só não indica problema; veja as causas comuns acima.',
    fontes: ['ferreira2011'],
  }),
  escapulas: hip({
    tensos: ['Elevador da escápula e trapézio superior do lado mais alto'],
    fracos: ['Serrátil anterior e trapézio inferior'],
    incomodos: ['Cansaço ou dor entre a escápula e o pescoço'],
    alongar: ['Elevador da escápula do lado mais alto'],
    fortalecer: ['Serrátil anterior e trapézio inferior'],
    evidenciaMusculos: 'limitada',
    nota: 'Um estudo pequeno (20 homens) viu ativação diferente do serrátil anterior em quem tem escápula alada ou inclinada (Park 2015). É um achado de laboratório: não prova que o músculo esteja fraco em quem tem o desnível visto na foto.',
    fontes: ['park2015'],
  }),
  pelve: PELVE,
  quadris: { ...PELVE, nota: `Mesma leitura da pelve. ${PELVE.nota}` },
  tronco: hip({
    tensos: ['Quadrado lombar e paravertebrais do lado da inclinação'],
    incomodos: ['Cansaço ou dor nas costas de um lado'],
    alongar: ['Quadrado lombar do lado da inclinação'],
    nota: 'A foto não diagnostica escoliose: o teste de Adams com escoliômetro é o que indica encaminhar (a partir de 7°, Negrini 2018). Se a inclinação for só postura na hora da foto, nada disso se aplica.',
    fontes: ['negrini2018'],
  }),
  'linha-joelhos': hip({
    incomodos: ['Tensão na lombar ou no quadril de um lado, se a diferença for real'],
    nota: 'A linha dos joelhos desnivelada costuma ser apoio em uma perna só na hora da foto. Se a medida com fita confirmar diferença no comprimento das pernas, ela pode inclinar a pelve e curvar a coluna (Raczkowski 2010; Kobayashi 2020).',
    fontes: ['raczkowski2010', 'kobayashi2020'],
  }),
  'joelho:valgo': hip({
    tensos: ['Adutores, tensor da fáscia lata e banda iliotibial'],
    fracos: ['Glúteo médio, glúteo máximo e rotadores externos do quadril'],
    incomodos: ['Dor na frente do joelho (femoropatelar)'],
    alongar: ['Adutores e tensor da fáscia lata'],
    fortalecer: ['Glúteo médio, glúteo máximo e rotadores externos do quadril'],
    evidenciaMusculos: 'conflitante', evidenciaIncomodos: 'conflitante',
    nota: 'A ligação entre fraqueza do quadril e joelho para dentro é contestada: os estudos dão resultados conflitantes (Alzahrani 2021; Rabelo 2017). Avaliar também o movimento, como o agachamento em uma perna, antes de concluir.',
    notaMenores: 'Em crianças de 2 a 11 anos, valgo de até 12° no ângulo tibiofemoral clínico é normal (Heath e Staheli 1993); o ângulo da foto não é esse ângulo.',
    fontes: ['alzahrani2021', 'rabelo2017', 'heath1993'],
  }),
  'joelho:varo': hip({ semHipotese: 'joelho em varo' }),
  'joelho-perfil:hiperextensão': hip({
    tensos: ['Gastrocnêmio e sóleo'],
    fracos: ['Isquiotibiais e glúteo máximo'],
    incomodos: ['Sobrecarga na parte de trás do joelho ao ficar em pé parado'],
    alongar: ['Gastrocnêmio e sóleo'],
    fortalecer: ['Isquiotibiais e glúteo máximo'],
    nota: 'Uma revisão de 2025 não achou método por foto com validade e confiabilidade comprovadas para a hiperextensão do joelho (Nichele da Rosa 2025). Frouxidão ligamentar é comum em crianças; veja as causas acima.',
    fontes: ['nichele2025'],
  }),
  'joelho-perfil:flexão': hip({ semHipotese: 'joelho em flexão no perfil' }),
  cva: hip({
    tensos: ['Suboccipitais, trapézio superior, elevador da escápula e ECM'],
    fracos: ['Flexores profundos do pescoço (longo do pescoço e longo da cabeça) e trapézio inferior'],
    incomodos: ['Tensão ou dor no pescoço e no ombro'],
    alongar: ['Suboccipitais e trapézio superior; peitoral, se o exame mostrar encurtamento'],
    fortalecer: ['Flexores profundos do pescoço (queixo para trás) e trapézio inferior'],
    evidenciaMusculos: 'limitada', evidenciaIncomodos: 'conflitante',
    nota: 'Em adultos com dor crônica no pescoço, os flexores profundos ativam menos (Falla 2004). Em 46 pessoas com essa dor, o exercício de flexão craniocervical aumentou a ativação deles e diminuiu a do ECM e dos escalenos (Jull 2009). Uma revisão achou que exercícios mudam o ângulo craniovertebral e podem aliviar a dor, mas a ligação entre a postura e a dor ainda não está estabelecida (Sheikhhoseini 2018).',
    notaMenores: 'Abaixo de 18 anos não há corte validado, e em adolescentes não se achou associação entre cabeça para a frente e dor no pescoço (Mahmoud 2019). Em crianças e adolescentes, o tempo sentado e fatores psicossociais podem influenciar a dor (Prins 2008).',
    fontes: ['falla2004', 'jull2009', 'sheikhhoseini2018', 'mahmoud2019', 'prins2008'],
  }),
  'protracao-ombro': hip({
    tensos: ['Peitoral menor, peitoral maior e trapézio superior'],
    fracos: ['Trapézio médio e inferior, romboides e serrátil anterior'],
    incomodos: ['Tensão entre as escápulas; dor ao levantar o braço'],
    alongar: ['Peitoral menor e peitoral maior'],
    fortalecer: ['Retração das escápulas (trapézio médio e inferior, romboides)'],
    evidenciaMusculos: 'limitada',
    nota: 'Alongar o peitoral e fortalecer as escápulas por 6 semanas reduziu a inclinação do tórax, mas a posição da escápula em repouso não mudou (Wang 1999). Em um estudo pequeno (20 pessoas), fortalecer a retração das escápulas reduziu mais o ombro para a frente do que só alongar o peitoral (Yoo 2018). Uma revisão sobre a síndrome cruzada superior mostrou melhora do ombro arredondado, do ângulo craniovertebral e da cifose com fisioterapia, em comparação com não tratar (Chaudhuri 2023).',
    fontes: ['wang1999', 'yoo2018', 'chaudhuri2023'],
  }),
  'pelve-perfil:anterior': PELVE_E_LORDOSE_ANTERIOR,
  'pelve-perfil:posterior': hip({
    tensos: ['Isquiotibiais e reto abdominal'],
    fracos: ['Flexores do quadril e eretores da lombar'],
    incomodos: ['Cansaço ou dor na lombar'],
    alongar: ['Isquiotibiais'],
    fortalecer: ['Eretores da lombar e flexores do quadril'],
    nota: 'Sem estudo conferido que ligue a pelve inclinada para trás a esses grupos ou à dor lombar: é hipótese clínica. Em pessoas com dor lombar, a diferença na inclinação da pelve foi pequena e sem conclusão firme (Sugavanam 2025).',
    fontes: ['sugavanam2025'],
  }),
  cifose: hip({
    tensos: ['Peitoral e flexores anteriores do pescoço'],
    fracos: ['Extensores da coluna torácica, trapézio médio e inferior'],
    incomodos: ['Rigidez ou cansaço na parte de cima das costas e no pescoço'],
    alongar: ['Peitoral'],
    fortalecer: ['Extensores torácicos e trapézio médio e inferior'],
    nota: 'Uma revisão sobre a síndrome cruzada superior mostrou melhora do ângulo da cifose com fisioterapia, em comparação com não tratar (Chaudhuri 2023). Em crianças e adolescentes, o tempo sentado e fatores psicossociais podem influenciar a dor (Prins 2008).',
    fontes: ['chaudhuri2023', 'prins2008'],
  }),
  lordose: { ...PELVE_E_LORDOSE_ANTERIOR },
  'retrope:valgo': hip({
    tensos: ['Gastrocnêmio, sóleo e fibulares'],
    fracos: ['Tibial posterior e músculos curtos do pé'],
    incomodos: ['Dor na canela (síndrome do estresse tibial medial) e no arco do pé, principalmente em quem corre'],
    alongar: ['Gastrocnêmio e sóleo'],
    fortalecer: ['Tibial posterior e músculos curtos do pé (exercício do pé curto)'],
    evidenciaMusculos: 'clinica', evidenciaIncomodos: 'consistente',
    nota: 'Pé pronado é fator de risco para a dor na canela por estresse tibial medial, com evidência forte em uma revisão com meta-análise (Neal 2014); lá o pé foi avaliado por testes do pé, não por foto, e risco não é dor garantida. O exercício do pé curto foi testado em um estudo pequeno, com 28 pessoas com dor no joelho (Kamel 2024). Um pé levemente pronado é o normal, mais ainda em crianças (Redmond 2008).',
    fontes: ['neal2014', 'kamel2024', 'redmond2008'],
  }),
  'retrope:varo': hip({ semHipotese: 'calcanhar em varo' }),
};
