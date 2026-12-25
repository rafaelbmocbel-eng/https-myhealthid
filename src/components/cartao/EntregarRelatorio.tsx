import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileText, Loader2, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { TEXTO_SUAVE } from '@/components/cartao/Selos';
import { useAuth } from '@/contexts/AuthContext';
import { useEntregaDeBeneficio } from '@/hooks/useCartaoDaEquipe';
import { supabase } from '@/integrations/supabase/client';
import type { EvolucaoRecord } from '@/hooks/useEvolucaoPaciente';
import { PRAZO_LINK_DOCUMENTO_SEGUNDOS, subirEGerarLink } from '@/lib/documentosEnviados';
import { baixarBlob } from '@/lib/pdf/entrega';
import {
  CHAVE_DO_RELATORIO, avisoDeAvaliacoesInsuficientes, foneParaWhatsapp, foneServeParaWhatsapp, mensagemDoRelatorio,
  motivoDoEnvioRecusado, nomeDoArquivoDoRelatorio, primeiroNomeDoCliente, relatorioPodeSerMontado, textoDasAvaliacoes,
  tituloDaEntrega,
} from '@/lib/relatorioDeEvolucao';
import { cn } from '@/lib/utils';

export interface AlvoDoRelatorio {
  pacienteId: string;
  nomeDoCliente: string;
  profissionalNome: string | null;
  /** "Relatório de evolução de dezembro". */
  tituloDoRelatorio: string;
  /** O relatório já foi entregue neste mês: só manda de novo, sem mexer no registro do cartão. */
  reenvio: boolean;
}

interface Preparo {
  telefone: string;
  avaliacoes: number;
  periodo: string | null;
  arquivo: { blob: Blob; nome: string } | null;
}

// Tabelas do cliente e da avaliação ainda não estão nos tipos gerados do Supabase.
type Consulta<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;
interface BancoDoRelatorio {
  from(tabela: 'pacientes'): {
    select(colunas: string): { eq(coluna: string, valor: string): { maybeSingle(): Consulta<{ telefone: string | null }> } };
  };
  from(tabela: 'evolucao_paciente'): {
    select(colunas: string): { eq(coluna: string, valor: string): { order(coluna: string, opcoes: { ascending: boolean }): Consulta<EvolucaoRecord[]> } };
  };
}
const banco = supabase as unknown as BancoDoRelatorio;

const dataCurtaDoPeriodo = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

async function prepararRelatorio(alvo: AlvoDoRelatorio, usuarioId: string): Promise<Preparo> {
  const [cliente, evolucoes] = await Promise.all([
    banco.from('pacientes').select('telefone').eq('id', alvo.pacienteId).maybeSingle(),
    banco.from('evolucao_paciente').select('*').eq('paciente_id', alvo.pacienteId).order('numero_avaliacao', { ascending: true }),
  ]);
  if (cliente.error) throw new Error(cliente.error.message);
  if (evolucoes.error) throw new Error(evolucoes.error.message);

  const lista = evolucoes.data ?? [];
  const telefone = cliente.data?.telefone ?? '';
  const periodo = lista.length >= 2
    ? `${dataCurtaDoPeriodo(lista[0].data_registro)} a ${dataCurtaDoPeriodo(lista[lista.length - 1].data_registro)}`
    : null;
  if (!relatorioPodeSerMontado(lista.length)) return { telefone, avaliacoes: lista.length, periodo, arquivo: null };

  const [{ gerarArquivoPDFEvolucao }, { carregarBrandingClinica }] = await Promise.all([
    import('@/utils/pdfEvolucaoGenerator'),
    import('@/utils/pdfBranding'),
  ]);
  const branding = await carregarBrandingClinica(usuarioId);
  const { blob } = await gerarArquivoPDFEvolucao({
    pacienteNome: alvo.nomeDoCliente,
    terapeutaNome: alvo.profissionalNome || 'Profissional',
    ...branding,
    dataEmissao: new Date().toLocaleDateString('pt-BR'),
    evolucoes: lista,
  });
  return { telefone, avaliacoes: lista.length, periodo, arquivo: { blob, nome: nomeDoArquivoDoRelatorio(alvo.tituloDoRelatorio) } };
}

async function motivoDoServidor(erro: unknown, data: unknown): Promise<string> {
  const direto = (data as { error?: string } | null)?.error;
  if (direto) return direto;
  const resposta = (erro as { context?: Response } | null)?.context;
  if (resposta && typeof resposta.json === 'function') {
    try {
      const corpo = (await resposta.json()) as { error?: string } | null;
      if (corpo?.error) return String(corpo.error);
    } catch {
      // Corpo que não é JSON: segue com a mensagem genérica abaixo.
    }
  }
  return (erro as { message?: string } | null)?.message ?? 'Falha no envio';
}

export default function EntregarRelatorio({ alvo, aoFechar }: { alvo: AlvoDoRelatorio; aoFechar: () => void }) {
  const { user } = useAuth();
  const { marcar } = useEntregaDeBeneficio();
  const preparo = useQuery({
    queryKey: ['relatorio-de-evolucao-preparo', user?.id, alvo.pacienteId, alvo.tituloDoRelatorio],
    enabled: !!user,
    gcTime: 0,
    staleTime: 0,
    retry: false,
    // Montar o PDF é pesado e o link já enviado vale para ele: nada de refazer ao voltar para a aba.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: () => prepararRelatorio(alvo, (user as { id: string }).id),
  });

  const [enviarNoWhatsapp, setEnviarNoWhatsapp] = useState(true);
  const [telefone, setTelefone] = useState('');
  const [mensagem, setMensagem] = useState(() => mensagemDoRelatorio(alvo.nomeDoCliente, alvo.tituloDoRelatorio));
  const [ocupado, setOcupado] = useState(false);
  const [falha, setFalha] = useState<string | null>(null);
  const [jaEnviado, setJaEnviado] = useState(false);
  const linkDoPdf = useRef<string | null>(null);

  const telefoneDoCliente = preparo.data?.telefone;
  useEffect(() => {
    if (telefoneDoCliente) setTelefone(t => t || telefoneDoCliente);
  }, [telefoneDoCliente]);

  const arquivo = preparo.data?.arquivo ?? null;
  const semAvaliacoes = !!preparo.data && !arquivo;
  const primeiroNome = primeiroNomeDoCliente(alvo.nomeDoCliente);

  const fechar = () => { if (!ocupado) aoFechar(); };

  const verOPdf = () => {
    if (!arquivo) return;
    const url = URL.createObjectURL(arquivo.blob);
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const subirPdf = async (): Promise<string> => {
    if (linkDoPdf.current) return linkDoPdf.current;
    if (!arquivo || !user) throw new Error('Sem PDF.');
    const caminho = `${user.id}/pdfs/${Date.now()}_${arquivo.nome}`;
    linkDoPdf.current = await subirEGerarLink(caminho, arquivo.blob, { contentType: 'application/pdf', prazoSegundos: PRAZO_LINK_DOCUMENTO_SEGUNDOS });
    return linkDoPdf.current;
  };

  const registrarEntrega = async (aviso: string, pdfJaFoi: boolean) => {
    try {
      await marcar.mutateAsync({ pacienteId: alvo.pacienteId, beneficio: CHAVE_DO_RELATORIO });
      toast.success(aviso);
      aoFechar();
    } catch (e) {
      console.error('[EntregarRelatorio] marcar como entregue falhou:', e);
      toast.error(pdfJaFoi
        ? 'O PDF foi enviado, mas não consegui marcar como entregue. Toque em "Só marcar como entregue".'
        : 'Não consegui marcar como entregue. Nada foi gravado no cartão. Tente de novo em instantes.');
    }
  };

  const soMarcarComoEntregue = async () => {
    setOcupado(true);
    try {
      await registrarEntrega(`${alvo.tituloDoRelatorio}, de ${alvo.nomeDoCliente}, marcado como entregue.`, false);
    } finally {
      setOcupado(false);
    }
  };

  const entregar = async () => {
    if (!arquivo) return;
    const fone = foneParaWhatsapp(telefone);
    if (!foneServeParaWhatsapp(fone)) { toast.error('Informe o WhatsApp do cliente com DDD.'); return; }
    setOcupado(true);
    setFalha(null);
    try {
      const link = await subirPdf();
      const { data, error } = await supabase.functions.invoke('send-whatsapp', {
        body: { phone: fone, mediaUrl: link, mediaType: 'document', fileName: arquivo.nome, caption: mensagem.trim() || undefined },
      });
      if (error || (data as { error?: string } | null)?.error) throw new Error(await motivoDoServidor(error, data));
    } catch (e) {
      console.error('[EntregarRelatorio] envio no WhatsApp falhou:', e);
      setFalha(motivoDoEnvioRecusado(e instanceof Error ? e.message : ''));
      setOcupado(false);
      return;
    }
    setJaEnviado(true);
    try {
      if (alvo.reenvio) {
        toast.success(`Relatório enviado de novo para o WhatsApp${primeiroNome ? ` de ${primeiroNome}` : ''}. Confira na conversa se chegou.`);
        aoFechar();
      } else {
        await registrarEntrega(`Relatório enviado para o WhatsApp${primeiroNome ? ` de ${primeiroNome}` : ''} e marcado como entregue. Confira na conversa se chegou.`, true);
      }
    } finally {
      setOcupado(false);
    }
  };

  // Plano B quando a integração não manda: a equipe abre a conversa e toca em enviar.
  const abrirNoWhatsappDoCliente = async () => {
    const fone = foneParaWhatsapp(telefone);
    if (!foneServeParaWhatsapp(fone)) { toast.error('Informe o WhatsApp do cliente com DDD.'); return; }
    const aba = window.open('', '_blank');
    setOcupado(true);
    try {
      const link = await subirPdf();
      const endereco = `https://wa.me/${fone}?text=${encodeURIComponent(`${mensagem}\n${link}`.trim())}`;
      if (aba) aba.location.href = endereco;
      else window.location.href = endereco;
      toast.success('WhatsApp aberto na conversa do cliente. É só tocar em enviar. Depois, marque como entregue.');
    } catch (e) {
      console.error('[EntregarRelatorio] preparar o link do PDF falhou:', e);
      aba?.close();
      toast.error('Não consegui preparar o PDF para o WhatsApp. Baixe o arquivo e envie por lá.');
    } finally {
      setOcupado(false);
    }
  };

  const textoDoBotao = (() => {
    if (!enviarNoWhatsapp) return 'Marcar como entregue';
    if (alvo.reenvio) return 'Enviar de novo no WhatsApp';
    return 'Entregar no WhatsApp';
  })();

  const aoTocarNoBotao = () => {
    if (!enviarNoWhatsapp) { void soMarcarComoEntregue(); return; }
    void entregar();
  };

  return (
    <Dialog open onOpenChange={aberto => { if (!aberto) fechar(); }}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle className="text-lg font-extrabold">{tituloDaEntrega(alvo.tituloDoRelatorio, alvo.reenvio)}</DialogTitle>
          <DialogDescription>{alvo.nomeDoCliente}</DialogDescription>
        </DialogHeader>

        {preparo.isLoading && (
          <p role="status" className={cn('m-0 flex items-center gap-2 text-sm', TEXTO_SUAVE)}>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Montando o PDF com as avaliações do MyID…
          </p>
        )}

        {preparo.isError && (
          <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border border-[#E1B3B3] bg-[#FBE4E4] p-4 text-sm text-[#7A1F1F]">
            <span>Não consegui montar o relatório agora.</span>
            <Button type="button" variant="outline" className="min-h-11 rounded-[10px]" onClick={() => void preparo.refetch()}>Tentar de novo</Button>
          </div>
        )}

        {semAvaliacoes && preparo.data && (
          <div className="flex flex-col gap-3">
            <p role="note" className="m-0 rounded-xl border border-[#E0B43C] bg-[#FFF8E3] p-3 text-[13px] text-[#5E4300]">
              {avisoDeAvaliacoesInsuficientes(preparo.data.avaliacoes)}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" disabled className="min-h-11 rounded-xl">Entregar relatório</Button>
              {!alvo.reenvio && (
                <Button type="button" variant="outline" className="min-h-11 rounded-xl" disabled={ocupado} onClick={() => void soMarcarComoEntregue()}>
                  Só marcar como entregue
                </Button>
              )}
            </div>
          </div>
        )}

        {arquivo && preparo.data && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3 rounded-xl border border-[#E1E5EC] bg-[#F6F7F9] p-3 dark:border-border dark:bg-muted">
              <span className="flex h-11 w-9 flex-none items-center justify-center rounded-md bg-[#1C3753] text-white"><FileText className="h-5 w-5" aria-hidden /></span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-bold">Relatório de Evolução</span>
                <span className={cn('text-xs', TEXTO_SUAVE)}>
                  {textoDasAvaliacoes(preparo.data.avaliacoes)}{preparo.data.periodo ? ` · ${preparo.data.periodo}` : ''}
                </span>
              </span>
              <Button type="button" variant="outline" className="min-h-10 rounded-[10px] px-3 text-[13px]" onClick={verOPdf}>Ver o PDF inteiro</Button>
            </div>
            <p className={cn('m-0 text-[13px]', TEXTO_SUAVE)}>O PDF é montado agora, com as avaliações do MyID até hoje. Confira antes de entregar.</p>

            <div className="flex flex-col gap-3 rounded-xl border border-[#E1E5EC] p-3.5 dark:border-border">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="enviar-no-whatsapp" className="text-sm font-bold">Enviar no WhatsApp do cliente</Label>
                <Switch id="enviar-no-whatsapp" checked={enviarNoWhatsapp} onCheckedChange={setEnviarNoWhatsapp} disabled={ocupado} />
              </div>
              {enviarNoWhatsapp ? (
                <>
                  <p className={cn('m-0 text-[13px]', TEXTO_SUAVE)}>
                    O PDF vai anexado na conversa. Ele não fica guardado no app do cliente.
                    {alvo.reenvio ? ' Como já foi entregue, o cartão não muda.' : ' Depois do envio, o cartão marca "Entregue" com a data e o seu nome.'}
                  </p>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="whatsapp-do-cliente" className="text-[13px]">WhatsApp do cliente</Label>
                    <Input id="whatsapp-do-cliente" inputMode="tel" value={telefone} onChange={e => setTelefone(e.target.value)} placeholder="(11) 91234-5678" disabled={ocupado} />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="mensagem-do-relatorio" className="text-[13px]">Mensagem</Label>
                    <Textarea id="mensagem-do-relatorio" value={mensagem} onChange={e => setMensagem(e.target.value)} rows={3} disabled={ocupado} />
                    <span className={cn('text-xs', TEXTO_SUAVE)}>Você pode editar o texto. Sem dados de saúde na mensagem.</span>
                  </div>
                </>
              ) : (
                <p className={cn('m-0 text-[13px]', TEXTO_SUAVE)}>Nada será enviado. O cartão só marca o relatório como entregue.</p>
              )}
            </div>

            {falha && (
              <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border border-[#E1B3B3] bg-[#FBE4E4] p-3.5 text-[13px] text-[#7A1F1F]">
                <span>{falha} Nada foi marcado no cartão. Você pode abrir a conversa e enviar por lá, ou baixar o PDF.</span>
                <span className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" className="min-h-11 gap-2 rounded-[10px]" disabled={ocupado} onClick={() => void abrirNoWhatsappDoCliente()}>
                    <MessageCircle className="h-4 w-4" aria-hidden /> Abrir no WhatsApp do cliente
                  </Button>
                  <Button type="button" variant="outline" className="min-h-11 rounded-[10px]" onClick={() => baixarBlob(arquivo.blob, arquivo.nome)}>Baixar o PDF</Button>
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button type="button" variant="outline" className="min-h-11 rounded-xl" disabled={ocupado} onClick={fechar}>Voltar</Button>
              <Button
                type="button"
                className="min-h-11 rounded-xl bg-[#203760] px-4 font-semibold text-white hover:bg-[#1A2D50]"
                disabled={ocupado || jaEnviado}
                onClick={aoTocarNoBotao}
              >
                {ocupado && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                {textoDoBotao}
              </Button>
            </div>
            {!alvo.reenvio && enviarNoWhatsapp && (
              <button
                type="button"
                className={cn('self-end border-0 bg-transparent p-0 text-xs underline', TEXTO_SUAVE)}
                disabled={ocupado}
                onClick={() => void soMarcarComoEntregue()}
              >
                Só marcar como entregue, sem enviar nada
              </button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
