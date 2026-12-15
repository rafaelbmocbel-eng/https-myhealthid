import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Loader2, Send } from 'lucide-react';
import AppLayout from '@/components/AppLayout';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { useClinicaContext } from '@/hooks/useClinicaContext';
import CartaoDaProposta from '@/components/clinica/CartaoDaProposta';
import { perguntarAoAssistente } from '@/lib/clinica/assistenteApi';
import { escopoDoAssistente, historicoParaEnviar, MAX_LETRAS_DO_PEDIDO, textosDaPagina, type MensagemDoChat } from '@/lib/clinica/assistente';

/**
 * Conversa com o assistente da agenda. O administrador e a recepção falam com a agenda da clínica; o profissional (de clínica ou
 * autônomo) fala só com a própria agenda e os próprios clientes. Ele acha clientes, olha a agenda e os horários livres e prepara
 * marcações, remarcações e cancelamentos para você confirmar.
 */
export default function AssistenteClinica() {
  const { papel, loading } = useClinicaContext();
  const qc = useQueryClient();
  const [mensagens, setMensagens] = useState<MensagemDoChat[]>([]);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const proximoId = useRef(1);
  const fimDaConversa = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fimDaConversa.current?.scrollIntoView?.({ block: 'end' });
  }, [mensagens, enviando]);

  const escopo = escopoDoAssistente(papel);
  const textos = textosDaPagina(escopo);

  const enviar = async (pedido: string) => {
    const t = pedido.trim();
    if (!t || enviando) return;
    const historico = historicoParaEnviar(mensagens);
    setMensagens((m) => [...m, { id: proximoId.current++, role: 'user', texto: t }]);
    setTexto('');
    setEnviando(true);
    try {
      const r = await perguntarAoAssistente(t, historico);
      setMensagens((m) => [...m, {
        id: proximoId.current++, role: 'assistant', texto: r.resposta || 'O assistente não respondeu. Tente de novo.', erro: r.falhou || !r.resposta, acoes: r.acoes,
      }]);
    } catch (e) {
      const aviso = e instanceof Error && e.message ? e.message : 'Não consegui falar com o assistente agora. Tente de novo.';
      setMensagens((m) => [...m, { id: proximoId.current++, role: 'assistant', texto: aviso, erro: true }]);
    } finally {
      setEnviando(false);
    }
  };

  // A Agenda do profissional busca tudo de novo ao abrir, então só a agenda da clínica (em cache) precisa ser atualizada.
  const depoisDeExecutar = () => {
    qc.invalidateQueries({ queryKey: ['clinica-agenda'] });
    qc.invalidateQueries({ queryKey: ['clinica-horarios-livres'] });
  };

  if (loading) {
    return <AppLayout><div className="flex items-center justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div></AppLayout>;
  }

  return (
    <AppLayout>
      <div className="px-4 py-4 space-y-4 max-w-2xl mx-auto">
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="icon" className="h-8 w-8"><Link to={textos.voltarPara} aria-label={textos.voltarRotulo}><ArrowLeft className="h-4 w-4" /></Link></Button>
          <h1 className="text-lg font-black">{textos.titulo}</h1>
        </div>

        <div role="log" aria-live="polite" aria-label="Conversa com o assistente" className="space-y-3 min-h-[40vh]">
          {mensagens.length === 0 && (
            <div className="rounded-xl border border-dashed p-4 space-y-3">
              <p className="text-sm text-muted-foreground">{textos.introducao}</p>
              <div className="flex flex-wrap gap-2">
                {textos.exemplos.map((e) => (
                  <button key={e} type="button" onClick={() => setTexto(e)} className="rounded-full border px-3 py-1 text-xs hover:bg-muted">{e}</button>
                ))}
              </div>
            </div>
          )}
          {mensagens.map((m) => (
            <div key={m.id} className={cn('flex flex-col gap-2', m.role === 'user' ? 'items-end' : 'items-start')}>
              <div className={cn(
                'rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap max-w-[90%]',
                m.role === 'user' ? 'bg-primary text-primary-foreground' : m.erro ? 'bg-destructive/10 text-destructive' : 'bg-muted',
              )}>
                <span className="sr-only">{m.role === 'user' ? 'Você: ' : 'Assistente: '}</span>
                {m.texto}
              </div>
              {m.acoes?.map((a) => <CartaoDaProposta key={a.id} proposta={a} onExecutada={depoisDeExecutar} />)}
            </div>
          ))}
          {enviando && (
            <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />O assistente está pensando…</p>
          )}
          <div ref={fimDaConversa} />
        </div>

        <form
          className="space-y-1.5"
          onSubmit={(e) => { e.preventDefault(); void enviar(texto); }}
        >
          <label htmlFor="pedido-assistente" className="sr-only">O que você precisa?</label>
          <div className="flex gap-2 items-end">
            <Textarea
              id="pedido-assistente"
              value={texto}
              onChange={(e) => setTexto(e.target.value.slice(0, MAX_LETRAS_DO_PEDIDO))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void enviar(texto);
                }
              }}
              placeholder={textos.placeholder}
              rows={2}
              maxLength={MAX_LETRAS_DO_PEDIDO}
              disabled={enviando}
              className="resize-none"
            />
            <Button type="submit" size="icon" disabled={enviando || !texto.trim()} aria-label="Enviar pedido" className="h-10 w-10 shrink-0">
              {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">{textos.rodape}</p>
        </form>
      </div>
    </AppLayout>
  );
}
