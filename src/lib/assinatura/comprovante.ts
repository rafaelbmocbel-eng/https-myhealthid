import { supabase } from '@/integrations/supabase/client';

const VALIDADE_DO_LINK_EM_SEGUNDOS = 300;

/** Abre o comprovante numa aba nova por um link que vale 5 minutos. Devolve o link, ou nulo se não deu. */
export async function abrirComprovante(caminho: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from('comprovantes-assinatura').createSignedUrl(caminho, VALIDADE_DO_LINK_EM_SEGUNDOS);
  if (error || !data) return null;
  window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  return data.signedUrl;
}
