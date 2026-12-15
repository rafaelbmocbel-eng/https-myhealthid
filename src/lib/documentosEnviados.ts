import { supabase } from '@/integrations/supabase/client';

export const BUCKET_DOCUMENTOS_ENVIADOS = 'documentos-enviados';

// O cliente abre o PDF pelo link que recebeu no WhatsApp, às vezes dias depois; passado o prazo o profissional reenvia.
export const PRAZO_LINK_DOCUMENTO_SEGUNDOS = 60 * 60 * 24 * 90;

// A caixa de entrada guarda o link na mensagem e mostra o histórico por ele, então este prazo é mais longo.
export const PRAZO_LINK_MIDIA_CONVERSA_SEGUNDOS = 60 * 60 * 24 * 365;

/** Sobe o arquivo no bucket privado e devolve um link assinado com prazo (o bucket não tem endereço público). */
export async function subirEGerarLink(
  caminho: string,
  arquivo: Blob,
  opcoes: { contentType?: string; prazoSegundos: number },
): Promise<string> {
  const bucket = supabase.storage.from(BUCKET_DOCUMENTOS_ENVIADOS);
  const { error: erroEnvio } = await bucket.upload(caminho, arquivo, { upsert: false, contentType: opcoes.contentType });
  if (erroEnvio) throw erroEnvio;
  const { data, error: erroLink } = await bucket.createSignedUrl(caminho, opcoes.prazoSegundos);
  if (erroLink || !data?.signedUrl) throw erroLink ?? new Error('Não consegui gerar o link do documento.');
  return data.signedUrl;
}
