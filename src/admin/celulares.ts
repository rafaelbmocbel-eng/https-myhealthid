import { supabase } from '@/integrations/supabase/client';

export interface Celular {
  id: string;
  nome: string;
  criadoEm: string;
}

export interface NovoCelular {
  fatorId: string;
  /** Imagem (SVG em data URI) do desenho que o app autenticador lê. */
  desenho: string;
  /** A chave digitada à mão, para quem não consegue apontar a câmera. */
  chave: string;
}

// Sem união discriminada: o projeto roda com strictNullChecks desligado e o TypeScript não estreitaria `ok`.
export interface ResultadoDoCodigo {
  ok: boolean;
  mensagem: string;
}

const SO_NUMEROS = /\D/g;

export function limparCodigo(texto: string): string {
  return texto.replace(SO_NUMEROS, '').slice(0, 6);
}

function mensagemDeErro(erro: { message?: string; status?: number; code?: string } | null | undefined): string {
  if (erro?.status === 429 || erro?.code === 'over_request_rate_limit') {
    return 'Muitas tentativas seguidas. Espere um minuto e tente de novo.';
  }
  return 'Código incorreto ou vencido. Confira o código mais recente no app do celular.';
}

/**
 * O Supabase devolve o desenho como SVG dentro de um endereço "data:" (às vezes sem codificar, às vezes já codificado).
 * Reescreve num formato que todo navegador aceita em <img>, para o desenho nunca aparecer quebrado.
 */
export function desenhoParaImagem(qr: string): string {
  if (!qr.startsWith('data:image/svg+xml')) return qr;
  const virgula = qr.indexOf(',');
  if (virgula < 0 || /;base64/i.test(qr.slice(0, virgula))) return qr;
  let corpo = qr.slice(virgula + 1);
  if (/^%3C/i.test(corpo)) {
    try {
      corpo = decodeURIComponent(corpo);
    } catch {
      return qr;
    }
  }
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(corpo)}`;
}

/** Chaves digitadas à mão ficam mais fáceis de ler em grupos de 4: "J5KQ 7M2D XW4T B9RA". */
export function agruparChave(chave: string): string {
  return chave.replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim();
}

export async function listarCelulares(): Promise<Celular[]> {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw new Error('Não consegui ler os celulares cadastrados.');
  return data.totp.map((f) => ({ id: f.id, nome: f.friendly_name ?? 'Celular', criadoEm: f.created_at }));
}

/**
 * Confere o código nos celulares da conta, um por vez: a pessoa só digita o código, sem dizer qual celular é.
 * Cada acerto grava no login a hora do código; é isso que o banco olha para valer os 30 minutos.
 */
export async function confirmarCodigo(codigo: string, celulares: Celular[]): Promise<ResultadoDoCodigo> {
  const limpo = limparCodigo(codigo);
  if (limpo.length !== 6) return { ok: false, mensagem: 'Digite os 6 números do código.' };
  let ultimoErro: { message?: string; status?: number; code?: string } | null = null;
  for (const celular of celulares) {
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: celular.id, code: limpo });
    if (!error) return { ok: true, mensagem: '' };
    ultimoErro = error;
    if (error.status === 429) break;
  }
  return { ok: false, mensagem: mensagemDeErro(ultimoErro) };
}

function nomeDoNovoCelular(): string {
  const agora = new Date();
  const dia = agora.toLocaleDateString('pt-BR');
  const hora = agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `Celular de ${dia} ${hora}`;
}

/** Começa o cadastro de um celular. Tentativas antigas que ninguém terminou são apagadas antes. */
export async function prepararCelular(): Promise<NovoCelular> {
  const { data: fatores, error: erroLista } = await supabase.auth.mfa.listFactors();
  if (erroLista) throw new Error('Não consegui preparar o cadastro do celular. Tente de novo.');
  for (const sobra of fatores.all.filter((f) => f.status === 'unverified')) {
    await supabase.auth.mfa.unenroll({ factorId: sobra.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: nomeDoNovoCelular() });
  if (error || !data) throw new Error('Não consegui preparar o cadastro do celular. Tente de novo.');
  return { fatorId: data.id, desenho: desenhoParaImagem(data.totp.qr_code), chave: data.totp.secret };
}

/** Termina o cadastro: o código que o app mostrar prova que o celular guardou a chave. */
export async function ativarCelular(fatorId: string, codigo: string): Promise<ResultadoDoCodigo> {
  const limpo = limparCodigo(codigo);
  if (limpo.length !== 6) return { ok: false, mensagem: 'Digite os 6 números do código.' };
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: fatorId, code: limpo });
  if (error) return { ok: false, mensagem: mensagemDeErro(error) };
  return { ok: true, mensagem: '' };
}

export async function cancelarCadastroDeCelular(fatorId: string): Promise<void> {
  const { error } = await supabase.auth.mfa.unenroll({ factorId: fatorId });
  if (error) console.warn('[painel] não consegui cancelar o cadastro pendente do celular');
}

export async function removerCelular(fatorId: string): Promise<void> {
  const { error } = await supabase.auth.mfa.unenroll({ factorId: fatorId });
  if (error) throw new Error('Não consegui remover este celular. Tente de novo.');
}
