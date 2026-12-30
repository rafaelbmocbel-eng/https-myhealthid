import { useCallback, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { imagemParaPdf } from '@/lib/angular/analise';
import { comMarcaDeArquivo, lerMarcaDeArquivo } from '@/lib/angular/arquivada';
import type { EstiloMarcacao } from '@/lib/angular/estilo';
import { gerarRelatorioAngular } from '@/lib/angular/relatorio';
import { LARGURA_MAX_FOTO_PDF, gerarRelatorioSessao, type VistaDoRelatorioSessao } from '@/lib/angular/relatorioSessao';
import { entregarPdf } from '@/lib/pdf/entrega';
import {
  agruparPorSessao, classificarPontos, dataDaSessao, descricaoDaNota, limparNomeLivre, montarDadosExtras, novaSessaoId, tituloDaAnaliseLivre, tituloDaNota,
  type DadosExtrasFoto, type MetodoAnalise, type NotaDeAnalise, type PontosDaPosicao, type SessaoAgrupada,
} from '@/lib/angular/sessao';
import { ESQUEMA_ANALISE_FOTO, ROTULO_VISTA_SESSAO, VERSAO_DOS_PONTOS, VISTAS_DA_SESSAO, vistaBaseDaSessao, type PosicaoPostural, type VistaSessao } from '@/lib/angular/tiposSessao';
import { compararSessoes, type ComparacaoSessoes, type SessaoParaComparar } from '@/lib/angular/comparar';
import { tabela } from '@/lib/dosagem/db';
import { LARGURA_DA_FOTO_GUARDADA, guardarFotoPostural } from '@/lib/angular/fotosPosturais';
import { chaveDoHistorico, LIMITE_DO_HISTORICO, useHistoricoDeSessoes } from '@/hooks/useHistoricoDeSessoes';
import {
  ordemNaSessao, pacienteDaSessao, previstasEfetivas, resumoDoItem, type AcoesDaSessao, type EstadoSessao, type ItemPosicao, type ResumoDoItem,
} from '@/hooks/useSessaoPostural';

export { chaveDoHistorico, LIMITE_DO_HISTORICO, useHistoricoDeSessoes };

export interface NotaMontada {
  titulo: string;
  descricao: string;
  dados_extras: DadosExtrasFoto;
  /** Id da sessão: liga as notas de uma avaliação e permite achá-las juntas. */
  referencia_id: string;
}

/**
 * Como os pontos da posição foram marcados, contando só as medidas que entram no resultado. "Automático" quer dizer que alguma medida do
 * resultado veio da sugestão do modelo: se a única sugestão ficou incompleta, o que está na nota foi feito à mão.
 */
function pontosDoItem(item: ItemPosicao, r: ResumoDoItem): { metodo: MetodoAnalise; pontos: PontosDaPosicao } {
  const pontos = classificarPontos(r.resultados.map((x) => x.medidaId), item.sugeridas, item.ajustadas, item.pelaSilhueta);
  return { metodo: pontos.sugeridas.length > 0 ? 'automatica_conferida' : 'marcacao_manual', pontos };
}

/**
 * A nota do prontuário de uma posição: título com a posição, texto, `dados_extras` do esquema 2 e a sessão. Null sem nenhuma medida pronta.
 * Na análise livre ('livre') o título leva o nome da análise e o `dados_extras` leva `vista: 'livre'` e `nome_livre`, numa sessão de uma posição só.
 * "Método automático" quer dizer que algum ponto veio da sugestão do modelo; a nota diz quantas medidas foram ajustadas à mão,
 * e não afirma que o profissional conferiu, porque o aplicativo não verifica isso. `foto` é o caminho da foto marcada já guardada
 * na pasta privada do cliente (ausente quando a foto não subiu).
 */
export function montarNotaDaPosicao(e: EstadoSessao, posicao: VistaSessao, foto?: string | null): NotaMontada | null {
  const item = e.itens[posicao];
  const r = resumoDoItem(item, posicao, e.compassoRef, e.unidadePrumo);
  if (!r.temResultado) return null;
  const { vista, lado } = vistaBaseDaSessao(posicao);
  const { ordem } = ordemNaSessao(e, posicao);
  const { metodo, pontos } = pontosDoItem(item, r);
  const automatico = metodo === 'automatica_conferida';
  return {
    titulo: posicao === 'livre' ? tituloDaAnaliseLivre(e.nomeLivre) : tituloDaNota(posicao),
    descricao: descricaoDaNota({ medidasTexto: r.medidas.map((m) => `• ${m.texto}`).join('\n'), metodo, nivelNota: r.notaNivel, pontos: automatico ? pontos : null }),
    dados_extras: montarDadosExtras({
      vista, lado, medidas: r.medidas, metodo, nivelGraus: r.giro, escalaCmPorPx: r.cmPorPx, opcoes: r.analise.opcoes,
      sessao: { id: e.id, ordem, previstas: previstasEfetivas(e), iniciadaEm: e.iniciadaEm },
      pontosAjustados: automatico ? pontos.ajustadas : null,
      nomeLivre: e.nomeLivre,
      foto,
    }),
    referencia_id: e.id,
  };
}

/** A foto da posição com as marcações, em JPEG reduzido; null sem foto ou quando o navegador não consegue desenhar. */
function fotoMarcadaDaPosicao(e: EstadoSessao, posicao: PosicaoPostural, estilo: EstiloMarcacao): string | null {
  const item = e.itens[posicao];
  if (!item.foto) return null;
  const r = resumoDoItem(item, posicao, e.compassoRef, e.unidadePrumo);
  return imagemParaPdf(r.analise, estilo, LARGURA_DA_FOTO_GUARDADA)?.url ?? null;
}

interface Destino { id: string; nome: string }

const CONFLITO_DE_CHAVE = '23505';

/** O que a tela diz ao gravar: a posição da postura e a análise livre falam de coisas diferentes ("posição" e "análise"). */
const TEXTOS_DA_GRAVACAO = {
  posicao: {
    regravada: 'A nota anterior desta posição não foi encontrada no prontuário; gravei de novo.',
    bloqueada: 'Não consegui atualizar esta posição: a nota anterior existe, mas você não pode alterá-la.',
    outroPaciente: 'Esta sessão já tem posições salvas de outro paciente. Reinicie a sessão para salvar neste paciente.',
    salva: (nome: string) => `Posição salva nos exames de ${nome}.`,
    atualizada: (nome: string) => `Posição atualizada nos exames de ${nome}.`,
  },
  livre: {
    regravada: 'A nota anterior desta análise não foi encontrada no prontuário; gravei de novo.',
    bloqueada: 'Não consegui atualizar esta análise: a nota anterior existe, mas você não pode alterá-la.',
    outroPaciente: 'Esta análise já foi salva em outro paciente. Comece uma nova análise livre para salvar neste paciente.',
    salva: (nome: string) => `Análise salva no prontuário de ${nome}.`,
    atualizada: (nome: string) => `Análise atualizada no prontuário de ${nome}.`,
  },
};

interface ErroDoBanco { message?: string; code?: string }

/**
 * Atualiza a nota; false quando nenhuma linha casou (nota excluída ou fora do alcance deste profissional), que o banco não trata como erro.
 * A regravação troca o `dados_extras` inteiro, e a marca de avaliação arquivada não vem da tela: é lida antes e levada junto, senão salvar
 * de novo uma posição tiraria a avaliação do arquivo sem ninguém pedir.
 */
async function atualizarNota(id: string, pacienteId: string, nota: NotaMontada): Promise<boolean> {
  const { data: atual, error: erroAoLer } = await tabela('notas_prontuario').select('dados_extras').eq('id', id).eq('paciente_id', pacienteId).maybeSingle();
  if (erroAoLer) throw erroAoLer;
  const marca = lerMarcaDeArquivo(atual?.dados_extras);
  const dadosExtras = marca ? comMarcaDeArquivo(nota.dados_extras, marca) : nota.dados_extras;
  const { data, error } = await tabela('notas_prontuario')
    .update({ titulo: nota.titulo, descricao: nota.descricao, dados_extras: dadosExtras, referencia_id: nota.referencia_id })
    .eq('id', id).eq('paciente_id', pacienteId).select('id');
  if (error) throw error;
  return Array.isArray(data) && data.length > 0;
}

async function inserirNota(id: string, pacienteId: string, userId: string, nota: NotaMontada): Promise<ErroDoBanco | null> {
  const { error } = await tabela('notas_prontuario').insert({
    id, paciente_id: pacienteId, terapeuta_id: userId, tipo: 'analise_angular',
    titulo: nota.titulo, descricao: nota.descricao, dados_extras: nota.dados_extras, referencia_id: nota.referencia_id,
  });
  return error ?? null;
}

type Desfecho = 'salva' | 'atualizada' | 'regravada';

/**
 * Grava uma posição no prontuário: insere na primeira vez e, depois, ATUALIZA a mesma nota (o id fica guardado na posição),
 * então tocar duas vezes nunca cria duas notas. O id da nota nasce no navegador e fica guardado entre tentativas: se o insert
 * chegou ao servidor e a resposta se perdeu, a nova tentativa cai em conflito de chave e segue para o update da mesma nota.
 * Update que não casa nenhuma linha (a nota foi excluída no prontuário) grava a posição de novo com o mesmo id.
 */
export function useGravarPosicao(o: {
  estadoRef: MutableRefObject<EstadoSessao>; acoes: AcoesDaSessao; paciente: Destino | null | undefined; userId: string | undefined;
  /** Estilo das marcações da foto que fica guardada nos exames do paciente. Sem ele (análise livre) nenhuma foto é guardada. */
  estilo?: EstiloMarcacao;
}) {
  const { estadoRef, acoes, paciente, userId, estilo } = o;
  const qc = useQueryClient();
  const [salvando, setSalvando] = useState<VistaSessao | null>(null);
  const emAndamento = useRef(new Set<VistaSessao>());
  const idsTentados = useRef(new Map<string, string>());

  const salvar = useCallback(async (posicao: VistaSessao): Promise<boolean> => {
    if (!paciente || !userId || emAndamento.current.has(posicao)) return false;
    const e = estadoRef.current;
    const textos = posicao === 'livre' ? TEXTOS_DA_GRAVACAO.livre : TEXTOS_DA_GRAVACAO.posicao;
    const dono = pacienteDaSessao(e);
    if (dono && dono !== paciente.id) {
      toast.error(textos.outroPaciente);
      return false;
    }
    if (!montarNotaDaPosicao(e, posicao)) return false;
    const item = e.itens[posicao];
    const existente = item.notaId && item.notaPaciente === paciente.id ? item.notaId : null;
    const chaveDoId = `${e.id}|${paciente.id}|${posicao}`;
    emAndamento.current.add(posicao);
    setSalvando(posicao);
    try {
      // A foto sobe antes da nota para o caminho entrar nela. Se não subir, a posição é salva sem foto e o aviso diz como tentar de novo.
      // A análise livre é uma foto avulsa, não um exame postural: nunca guarda foto.
      let fotoMarcada: string | null = null;
      let caminhoDaFoto: string | null = null;
      if (estilo && posicao !== 'livre') {
        fotoMarcada = fotoMarcadaDaPosicao(e, posicao, estilo);
        if (fotoMarcada) caminhoDaFoto = await guardarFotoPostural(paciente.id, e.id, posicao, fotoMarcada);
      }
      const nota = montarNotaDaPosicao(e, posicao, caminhoDaFoto);
      if (!nota) return false;
      let notaId: string;
      let desfecho: Desfecho;
      if (existente) {
        notaId = existente;
        if (await atualizarNota(existente, paciente.id, nota)) {
          desfecho = 'atualizada';
        } else {
          const erroAoRegravar = await inserirNota(existente, paciente.id, userId, nota);
          if (erroAoRegravar) {
            acoes.desmarcarSalva(posicao, e.id);
            throw erroAoRegravar.code === CONFLITO_DE_CHAVE ? new Error(textos.bloqueada) : erroAoRegravar;
          }
          desfecho = 'regravada';
        }
      } else {
        notaId = idsTentados.current.get(chaveDoId) ?? novaSessaoId();
        idsTentados.current.set(chaveDoId, notaId);
        const erroAoInserir = await inserirNota(notaId, paciente.id, userId, nota);
        if (erroAoInserir && erroAoInserir.code !== CONFLITO_DE_CHAVE) throw erroAoInserir;
        if (erroAoInserir && !(await atualizarNota(notaId, paciente.id, nota))) throw new Error(textos.bloqueada);
        desfecho = 'salva';
      }
      acoes.marcarSalva({ posicao, notaId, pacienteId: paciente.id, sessaoId: e.id, item });
      if (desfecho === 'regravada') toast.warning(textos.regravada);
      else toast.success(desfecho === 'atualizada' ? textos.atualizada(paciente.nome) : textos.salva(paciente.nome));
      if (fotoMarcada && !caminhoDaFoto) toast.warning('As medidas foram salvas, mas a foto com as marcações não subiu. Salve de novo para tentar outra vez.');
      void qc.invalidateQueries({ queryKey: chaveDoHistorico(paciente.id) });
      return true;
    } catch (erro) {
      toast.error((erro as ErroDoBanco)?.message || 'Não foi possível salvar.');
      return false;
    } finally {
      emAndamento.current.delete(posicao);
      setSalvando((s) => (s === posicao ? null : s));
    }
  }, [acoes, estadoRef, estilo, paciente, qc, userId]);

  return { salvando, salvar };
}

const minuscula = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** A sessão em andamento contra a avaliação anterior, como a tela monta a comparação: medidas e correção de nível de cada posição feita. */
function compararParaRelatorio(e: EstadoSessao, anterior: SessaoAgrupada | null): { comparacao: ComparacaoSessoes; feitas: VistaSessao[] } | null {
  if (!anterior) return null;
  const posicoes: SessaoParaComparar['posicoes'] = {};
  const feitas: VistaSessao[] = [];
  for (const posicao of VISTAS_DA_SESSAO) {
    const r = resumoDoItem(e.itens[posicao], posicao, e.compassoRef, e.unidadePrumo);
    if (!r.temResultado) continue;
    posicoes[posicao] = { medidas: r.medidas, nivelGraus: r.giro, versaoDosPontos: VERSAO_DOS_PONTOS };
    feitas.push(posicao);
  }
  return { comparacao: compararSessoes({ esquema: ESQUEMA_ANALISE_FOTO, posicoes }, anterior), feitas };
}

/**
 * Avisos de comparabilidade que o PDF imprime fora das posições: o que `compararSessoes` diz da posição que só existia na avaliação
 * anterior (não há bloco para ela no relatório) e os avisos da comparação toda (formatos diferentes, perfil antigo sem lado).
 */
export function avisosGeraisDoRelatorio(e: EstadoSessao, anterior: SessaoAgrupada | null): string[] {
  const c = compararParaRelatorio(e, anterior);
  if (!c) return [];
  const semBloco = c.comparacao.posicoes.filter((p) => !(c.feitas as string[]).includes(p.posicao));
  return [...semBloco.flatMap((p) => p.avisos), ...c.comparacao.avisos].map((a) => a.texto);
}

/**
 * As posições com medidas, no formato do PDF da sessão. `anterior` liga as colunas "Antes" e "Variação" de cada posição que a
 * avaliação anterior também tem; a foto só entra se `comFoto` e se a posição ainda tem a foto na memória.
 */
export function vistasDoRelatorio(e: EstadoSessao, o: { anterior: SessaoAgrupada | null; comFoto: boolean; estilo: EstiloMarcacao }): VistaDoRelatorioSessao[] {
  const comparacao = compararParaRelatorio(e, o.anterior)?.comparacao;
  return VISTAS_DA_SESSAO.flatMap((posicao): VistaDoRelatorioSessao[] => {
    const item = e.itens[posicao];
    const r = resumoDoItem(item, posicao, e.compassoRef, e.unidadePrumo);
    if (!r.temResultado) return [];
    const antes = o.anterior?.posicoes[posicao];
    const imagem = o.comFoto && item.foto ? imagemParaPdf(r.analise, o.estilo, LARGURA_MAX_FOTO_PDF)?.url ?? null : null;
    const { metodo, pontos } = pontosDoItem(item, r);
    const avisos = (comparacao?.posicoes.find((c) => c.posicao === posicao)?.avisos ?? []).map((a) => a.texto);
    return [{
      posicao, vistaNome: ROTULO_VISTA_SESSAO[posicao], medidas: r.medidas,
      anterior: o.anterior && antes?.medidas.length ? { data: dataDaSessao(o.anterior.iniciadaEm), medidas: antes.medidas } : null,
      imagem,
      metodo,
      ...(metodo === 'automatica_conferida' ? { pontos } : {}),
      ...(r.notaNivel ? { notaNivel: minuscula(r.notaNivel) } : {}),
      ...(avisos.length ? { avisos } : {}),
    }];
  });
}

/** O que a tela mostra ao comparar só esta posição com a avaliação anterior: os avisos da posição e os da comparação toda. */
function avisosDaPosicao(posicao: VistaSessao, resumo: ResumoDoItem, anterior: SessaoAgrupada | null): string[] {
  const antes = anterior?.posicoes[posicao];
  if (!anterior || !antes || !resumo.temResultado) return [];
  const comparacao = compararSessoes(
    { esquema: ESQUEMA_ANALISE_FOTO, posicoes: { [posicao]: { medidas: resumo.medidas, nivelGraus: resumo.giro, versaoDosPontos: VERSAO_DOS_PONTOS } } },
    { esquema: anterior.esquema, posicoes: { [posicao]: antes } },
  );
  return [...comparacao.posicoes.flatMap((c) => c.avisos), ...comparacao.avisos].map((a) => a.texto);
}

interface PacienteDoPdf extends Destino { sobrenome?: string | null }

const hojeBR = () => new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

/**
 * PDF da posição que está na tela (o relatório de uma vista, como sempre) e PDF da sessão (todas as posições com medidas, com
 * a comparação com a avaliação anterior e, se pedido, as fotos). Sem paciente os dois funcionam, só que sem o vínculo com o cadastro.
 * Na análise livre (`posicao: 'livre'`) o PDF da posição leva o nome da análise no lugar da vista e não traz comparação.
 */
export function useRelatoriosDaSessao(o: {
  estadoRef: MutableRefObject<EstadoSessao>;
  posicao: VistaSessao;
  resumo: ResumoDoItem;
  temFoto: boolean;
  paciente: PacienteDoPdf | null | undefined;
  profile: { nome: string; sobrenome?: string | null; crefito?: string | null } | null | undefined;
  estilo: EstiloMarcacao;
  comFoto: boolean;
  anteriorDaPosicao: SessaoAgrupada | null;
  anteriorDoResumo: SessaoAgrupada | null;
  /** A comparação com a avaliação anterior só entra nos PDFs quando a pessoa marca; desligada, nem a tabela nem os avisos dela saem. */
  comComparacao?: boolean;
  /** Idade do paciente em anos, para as hipóteses do laudo que mudam em menores de 18. */
  idadeAnos?: number | null;
}) {
  const { estadoRef, posicao, resumo, temFoto, paciente, profile, estilo, comFoto, anteriorDaPosicao, anteriorDoResumo, comComparacao = false, idadeAnos } = o;
  const [gerando, setGerando] = useState(false);
  const [gerandoDaSessao, setGerandoDaSessao] = useState(false);
  const pacienteNome = paciente ? `${paciente.nome} ${paciente.sobrenome ?? ''}`.trim() : 'Paciente';
  const profissional = profile ? `${profile.nome} ${profile.sobrenome || ''}`.trim() + (profile.crefito ? ` · CREFITO ${profile.crefito}` : '') : undefined;

  const gerarPdf = async () => {
    if (!temFoto || !resumo.temResultado) return;
    setGerando(true);
    try {
      const imagem = comFoto ? imagemParaPdf(resumo.analise, estilo) : null;
      const comparar = comComparacao ? anteriorDaPosicao : null;
      const antes = comparar?.posicoes[posicao];
      const { metodo, pontos } = pontosDoItem(estadoRef.current.itens[posicao], resumo);
      const avisos = avisosDaPosicao(posicao, resumo, comparar);
      const livre = posicao === 'livre';
      const nomeLivre = livre ? limparNomeLivre(estadoRef.current.nomeLivre) : '';
      const tituloDaAnalise = `${ROTULO_VISTA_SESSAO.livre}${nomeLivre ? `: ${nomeLivre}` : ''}`;
      const { blob, nome } = await gerarRelatorioAngular({
        paciente: pacienteNome, profissional, data: hojeBR(),
        vistaNome: livre ? (nomeLivre || ROTULO_VISTA_SESSAO.livre.toLowerCase()) : ROTULO_VISTA_SESSAO[posicao].toLowerCase(),
        ...(livre ? { tituloDaAnalise } : {}),
        medidas: resumo.medidas,
        metodo, ...(metodo === 'automatica_conferida' ? { pontos } : {}),
        anterior: comparar && antes?.medidas.length ? { data: dataDaSessao(comparar.iniciadaEm), medidas: antes.medidas } : null,
        imagem,
        notaExtra: resumo.notaNivel,
        ...(avisos.length ? { avisos } : {}),
        ...(posicao !== 'livre' ? { posicaoDoLaudo: posicao, idadeAnos: idadeAnos ?? null } : {}),
      });
      entregarPdf({ blob, nome, pacienteId: paciente?.id ?? null, titulo: livre ? 'Análise angular livre' : 'Análise angular' });
    } catch {
      toast.error('Não consegui gerar o PDF.');
    } finally {
      setGerando(false);
    }
  };

  const gerarPdfDaSessao = async () => {
    setGerando(true);
    setGerandoDaSessao(true);
    try {
      const comparar = comComparacao ? anteriorDoResumo : null;
      const vistas = vistasDoRelatorio(estadoRef.current, { anterior: comparar, comFoto, estilo });
      if (!vistas.length) { toast.error('Complete uma medida em alguma posição para gerar o PDF.'); return; }
      const avisosGerais = avisosGeraisDoRelatorio(estadoRef.current, comparar);
      const { blob, nome } = await gerarRelatorioSessao({ paciente: pacienteNome, profissional, data: hojeBR(), vistas, idadeAnos: idadeAnos ?? null, ...(avisosGerais.length ? { avisosGerais } : {}) });
      entregarPdf({ blob, nome, pacienteId: paciente?.id ?? null, titulo: 'Análise angular da sessão' });
    } catch {
      toast.error('Não consegui gerar o PDF.');
    } finally {
      setGerando(false);
      setGerandoDaSessao(false);
    }
  };

  // `gerando` desliga os dois botões de PDF; `gerandoDaSessao` diz qual deles deve mostrar o círculo girando.
  return { gerando, gerandoDaSessao, gerarPdf, gerarPdfDaSessao };
}
