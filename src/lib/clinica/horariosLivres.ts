import { addDays, format } from 'date-fns';

/** Uma linha de clinica_horarios_livres: um horário que o profissional ainda tem livre. */
export interface HorarioLivre {
  profissional_id: string;
  profissional_nome: string | null;
  inicio: string;
  fim: string;
  vagas_restantes: number;
  /** Setores (no banco, "locais") em que o profissional atende nesse horário; com setor filtrado vem só ele. */
  locais?: string[] | null;
}

/** O servidor devolve no máximo isto por consulta; se vier tudo isso, pode haver mais. */
export const LIMITE_HORARIOS = 200;
export const MAXIMO_DIAS_DO_PERIODO = 31;

function lerDia(texto: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  if (!m) return null;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (new Date(t).getUTCMonth() !== Number(m[2]) - 1) return null;
  return t;
}

/** As mesmas regras do servidor para o período (datas yyyy-mm-dd). Devolve o aviso em português, ou nulo se está certo. */
export function erroDoPeriodo(de: string, ate: string): string | null {
  const ini = lerDia(de);
  const fim = lerDia(ate);
  if (ini === null || fim === null) return 'Escolha o dia inicial e o final.';
  const dias = Math.round((fim - ini) / 86_400_000);
  if (dias < 0) return 'O dia final precisa ser igual ou depois do inicial.';
  if (dias > MAXIMO_DIAS_DO_PERIODO) return `O período pode ir até ${MAXIMO_DIAS_DO_PERIODO} dias depois do dia inicial.`;
  return null;
}

/** Hoje e os 6 dias seguintes. */
export function periodoPadrao(hoje: Date = new Date()): { de: string; ate: string } {
  return { de: format(hoje, 'yyyy-MM-dd'), ate: format(addDays(hoje, 6), 'yyyy-MM-dd') };
}

export interface HorariosDoProfissional { id: string; nome: string; horarios: HorarioLivre[] }
export interface GrupoDoDia { dia: string; profissionais: HorariosDoProfissional[] }

/** Dia → profissional → horários em ordem. O dia é o do aparelho, o mesmo que a Agenda usa. */
export function agruparPorDiaEProfissional(horarios: HorarioLivre[]): GrupoDoDia[] {
  const dias = new Map<string, Map<string, HorariosDoProfissional>>();
  const ordenados = [...horarios].sort((a, b) => new Date(a.inicio).getTime() - new Date(b.inicio).getTime());
  for (const h of ordenados) {
    const dia = format(new Date(h.inicio), 'yyyy-MM-dd');
    const doDia = dias.get(dia) ?? new Map<string, HorariosDoProfissional>();
    const prof = doDia.get(h.profissional_id) ?? { id: h.profissional_id, nome: h.profissional_nome || 'Profissional', horarios: [] };
    prof.horarios.push(h);
    doDia.set(h.profissional_id, prof);
    dias.set(dia, doDia);
  }
  return [...dias.entries()].map(([dia, profs]) => ({
    dia,
    profissionais: [...profs.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
  }));
}

export function duracaoEmMinutos(h: Pick<HorarioLivre, 'inicio' | 'fim'>): number {
  return Math.round((new Date(h.fim).getTime() - new Date(h.inicio).getTime()) / 60_000);
}
