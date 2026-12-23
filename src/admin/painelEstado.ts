export type TelaDoPainel = 'carregando' | 'entrada' | 'sem-acesso' | 'primeira-vez' | 'codigo' | 'painel';

export interface EstadoDoPainel {
  dono: boolean;
  codigoValido: boolean;
  segundosRestantes: number;
}

/** Lê o que `painel_estado()` devolve. Qualquer coisa fora do formato vira null: a tela fecha em vez de abrir. */
export function lerEstadoDoPainel(bruto: unknown): EstadoDoPainel | null {
  if (!bruto || typeof bruto !== 'object') return null;
  const o = bruto as Record<string, unknown>;
  if (typeof o.dono !== 'boolean') return null;
  const segundos = Number(o.segundos_restantes);
  return {
    dono: o.dono,
    codigoValido: o.dono && o.codigo_valido === true,
    segundosRestantes: Number.isFinite(segundos) && segundos > 0 ? Math.floor(segundos) : 0,
  };
}

export interface EntradaDaTela {
  /** Ainda esperando o navegador ler a sessão ou o banco responder. */
  carregando: boolean;
  temSessao: boolean;
  estado: EstadoDoPainel | null;
  /** Quantos celulares já confirmados a conta tem; null enquanto não se sabe. */
  celulares: number | null;
}

export function decidirTela({ carregando, temSessao, estado, celulares }: EntradaDaTela): TelaDoPainel {
  if (carregando) return 'carregando';
  if (!temSessao) return 'entrada';
  if (!estado) return 'entrada';
  if (!estado.dono) return 'sem-acesso';
  if (estado.codigoValido) return 'painel';
  if (celulares === null) return 'carregando';
  return celulares === 0 ? 'primeira-vez' : 'codigo';
}

/** "fecha em 24 min" / "fecha em menos de 1 min". */
export function textoDeTempoRestante(segundos: number): string {
  if (segundos <= 0) return 'fechando';
  const minutos = Math.ceil(segundos / 60);
  return segundos < 60 ? 'fecha em menos de 1 min' : `fecha em ${minutos} min`;
}
