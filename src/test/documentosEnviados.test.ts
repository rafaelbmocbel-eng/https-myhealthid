import { beforeEach, describe, expect, it, vi } from 'vitest';

const sb = vi.hoisted(() => ({
  upload: vi.fn(async (..._a: unknown[]) => ({ error: null as unknown })),
  assinar: vi.fn(async (..._a: unknown[]) => ({ data: { signedUrl: 'https://x.test/assinado?token=t' } as { signedUrl: string } | null, error: null as unknown })),
  from: vi.fn(),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { storage: { from: (b: string) => { sb.from(b); return { upload: sb.upload, createSignedUrl: sb.assinar }; } } },
}));

import {
  BUCKET_DOCUMENTOS_ENVIADOS,
  PRAZO_LINK_DOCUMENTO_SEGUNDOS,
  PRAZO_LINK_MIDIA_CONVERSA_SEGUNDOS,
  subirEGerarLink,
} from '../lib/documentosEnviados';

describe('documentos enviados pelo WhatsApp: bucket privado e link assinado', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('sobe no bucket privado, sem sobrescrever, e devolve o link assinado com o prazo pedido', async () => {
    const arquivo = new Blob(['%PDF']);
    const link = await subirEGerarLink('u1/pdfs/1_a.pdf', arquivo, { contentType: 'application/pdf', prazoSegundos: 123 });
    expect(link).toBe('https://x.test/assinado?token=t');
    expect(sb.from).toHaveBeenCalledWith('documentos-enviados');
    expect(sb.upload).toHaveBeenCalledWith('u1/pdfs/1_a.pdf', arquivo, { upsert: false, contentType: 'application/pdf' });
    expect(sb.assinar).toHaveBeenCalledWith('u1/pdfs/1_a.pdf', 123);
  });

  it('os prazos: 90 dias para o PDF do cliente, 1 ano para a mídia que fica no histórico da conversa', () => {
    expect(BUCKET_DOCUMENTOS_ENVIADOS).toBe('documentos-enviados');
    expect(PRAZO_LINK_DOCUMENTO_SEGUNDOS).toBe(90 * 24 * 3600);
    expect(PRAZO_LINK_MIDIA_CONVERSA_SEGUNDOS).toBe(365 * 24 * 3600);
  });

  it('se o envio falhar, devolve o erro e nem tenta gerar o link', async () => {
    const erro = { message: 'sem espaço' };
    sb.upload.mockResolvedValueOnce({ error: erro });
    await expect(subirEGerarLink('u1/a.pdf', new Blob(['x']), { prazoSegundos: 1 })).rejects.toBe(erro);
    expect(sb.assinar).not.toHaveBeenCalled();
  });

  it('se não houver link assinado, falha com mensagem clara em vez de devolver vazio', async () => {
    sb.assinar.mockResolvedValueOnce({ data: null, error: null });
    await expect(subirEGerarLink('u1/a.pdf', new Blob(['x']), { prazoSegundos: 1 })).rejects.toThrow('Não consegui gerar o link do documento.');
    const erro = { message: 'negado' };
    sb.assinar.mockResolvedValueOnce({ data: null, error: erro });
    await expect(subirEGerarLink('u1/a.pdf', new Blob(['x']), { prazoSegundos: 1 })).rejects.toBe(erro);
  });
});
