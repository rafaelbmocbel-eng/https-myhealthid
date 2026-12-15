import { bancoDaClinica } from '@/lib/clinica/banco';

export type MotivoParecido = 'igual' | 'outra_ordem' | 'grafia_parecida' | 'nome_a_mais_ou_a_menos' | 'iniciais';

export interface ClienteParecido {
  id: string;
  nome: string;
  sobrenome: string;
  telefone: string | null;
  data_nascimento: string | null;
  ativo: boolean;
  profissional_nome: string | null;
  nivel: 'igual' | 'parecido';
  motivo: string;
}

const TEXTO_DO_MOTIVO: Record<MotivoParecido, string> = {
  igual: 'Mesmo nome',
  outra_ordem: 'Mesmos nomes em outra ordem',
  grafia_parecida: 'Escrita parecida',
  nome_a_mais_ou_a_menos: 'Falta ou sobra um nome',
  iniciais: 'Inicial no lugar do nome',
};

export const textoDoMotivo = (motivo: string): string => TEXTO_DO_MOTIVO[motivo as MotivoParecido] ?? 'Nome parecido';

export const nomeCompletoDoCliente = (c: Pick<ClienteParecido, 'nome' | 'sobrenome'>): string =>
  `${c.nome ?? ''} ${c.sobrenome ?? ''}`.trim();

/** A data vem como AAAA-MM-DD; não passa por Date para o fuso não mudar o dia. */
export function dataDoCliente(iso: string | null): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null;
}

export const ESPERA_MAXIMA_MS = 4000;

const semEquipeDaClinica = new Set<string>();

const textoDoErro = (e: unknown): string => {
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message);
  return String(e);
};

/**
 * Pergunta ao servidor quais clientes da clínica têm nome igual ou parecido. O aviso nunca pode impedir o cadastro:
 * quem atende sozinho (o servidor responde que só a equipe da clínica usa), uma falha ou uma espera longa viram "nenhum".
 */
export async function buscarClientesParecidos(
  usuarioId: string,
  nome: string,
  sobrenome: string,
  ignorar: string | null = null,
): Promise<ClienteParecido[]> {
  if (semEquipeDaClinica.has(usuarioId) || !`${nome} ${sobrenome}`.trim()) return [];
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  try {
    const espera = new Promise<'demorou'>((resolve) => {
      temporizador = setTimeout(() => resolve('demorou'), ESPERA_MAXIMA_MS);
    });
    const resposta = await Promise.race([
      bancoDaClinica().rpc('clinica_clientes_parecidos', { p_nome: nome, p_sobrenome: sobrenome, p_ignorar: ignorar, p_limite: 10 }),
      espera,
    ]);
    if (resposta === 'demorou') return [];
    if (resposta.error) {
      const codigo = (resposta.error as { code?: unknown }).code;
      if (codigo === '42501' || textoDoErro(resposta.error).includes('so_equipe_da_clinica')) semEquipeDaClinica.add(usuarioId);
      else console.warn('[clientes-parecidos] a conferência falhou e o cadastro segue', resposta.error);
      return [];
    }
    if (!Array.isArray(resposta.data)) return [];
    return (resposta.data as ClienteParecido[]).filter((c) => c && typeof c.id === 'string');
  } catch (e) {
    console.warn('[clientes-parecidos] a conferência falhou e o cadastro segue', e);
    return [];
  } finally {
    if (temporizador) clearTimeout(temporizador);
  }
}

/** Só para os testes: esquece quem já foi identificado como atendendo sozinho. */
export const esquecerQuemAtendeSozinho = () => semEquipeDaClinica.clear();
