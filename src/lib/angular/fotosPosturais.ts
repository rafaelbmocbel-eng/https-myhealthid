import { supabase } from '@/integrations/supabase/client';
import { BUCKET_EXAMES, caminhoDaFotoPostural } from './laudoPostural';
import type { PosicaoPostural } from './tiposSessao';

/** Largura da foto marcada que vai para a pasta privada do cliente (a mesma que o laudo usa na tela). */
export const LARGURA_DA_FOTO_GUARDADA = 900;

async function dataUrlParaBlob(url: string): Promise<Blob> {
  return (await fetch(url)).blob();
}

/**
 * Sobe a foto com as marcações de uma posição para a pasta privada do cliente. O caminho depende só do paciente, da sessão e da
 * posição, então salvar de novo substitui a foto. Devolve o caminho, ou null se a foto não subiu (sem rede, foto inválida,
 * sem permissão): quem chama decide se avisa e tenta de novo.
 */
export async function guardarFotoPostural(pacienteId: string, sessaoId: string, posicao: PosicaoPostural, dataUrl: string): Promise<string | null> {
  const caminho = caminhoDaFotoPostural(pacienteId, sessaoId, posicao);
  try {
    const { error } = await supabase.storage.from(BUCKET_EXAMES)
      .upload(caminho, await dataUrlParaBlob(dataUrl), { contentType: 'image/jpeg', upsert: true });
    return error ? null : caminho;
  } catch {
    // Sem rede ou foto inválida: a posição é salva sem a foto e o próximo salvamento tenta de novo.
    return null;
  }
}
