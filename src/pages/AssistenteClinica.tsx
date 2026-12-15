import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Loader2, Send, Sparkles } from 'lucide-react';
import AppLayout from '@/components/AppLayout';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { useClinicaContext } from '@/hooks/useClinicaContext';
import CartaoDaProposta from '@/components/clinica/CartaoDaProposta';
import { perguntarAoAssistente } from '@/lib/clinica/assistenteApi';
import { EXEMPLOS_DE_PEDIDO, historicoParaEnviar, MAX_LETRAS_DO_PEDIDO, type MensagemDoChat } from '@/lib/clinica/assistente';

/** Conversa com o assistente da clínica: ele acha clientes, olha a agenda e os horários livres, e prepara marcações, remarcações e cancelamentos para você confirmar. */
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

  const podeUsar = papel === 'dono' || papel === 'recepcao';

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

  const depoisDeExecutar = () => {
    qc.invalidateQueries({ queryKey: ['clinica-agenda'] });
    qc.invalidateQueries({ queryKey: ['clinica-horarios-livres'] });
  };

  if (loading) {
    return <AppLayout><div className="flex items-center justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div></AppLayout>;
  }

  if (!podeUsar) {
    return (
      <AppLayout>
        <div className="max-w-md mx-auto px-4 py-16 text-center space-y-3">
          <Sparkles className="h-10 w-10 text-primary/40 mx-auto" />
          <p className="font-bold">Assistente da clínica</p>
          <p className="text-sm text-muted-foreground">O assistente é do administrador e da recepção da clínica, para achar clientes, ver horários e preparar marcações, remarcações e cancelamentos.</p>
          <Button asChild variant="outline"><Link to="/clinica">Ir para Minha Clínica</Link></Button>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="px-4 py-4 space-y-4 max-w-2xl mx-auto">
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="icon" className="h-8 w-8"><Link to="/agenda-clinica" aria-label="Voltar para a agenda da clínica"><ArrowLeft className="h-4 w-4" /></Link></Button>
          <h1 className="text-lg font-black">Assistente da clínica</h1>
        </div>

        <div role="log" aria-live="polite" aria-label="Conversa com o assistente" className="space-y-3 min-h-[40vh]">
          {mensagens.length === 0 && (
            <div className="rounded-xl border border-dashed p-4 space-y-3">
              <p className="text-sm text-muted-foreground">
                Peça em uma frase. Eu acho clientes, vejo a agenda e os horários livres e preparo marcações, remarcações e cancelamentos, mas nada muda na agenda até você confirmar.
              </p>
              <div className="flex flex-wrap gap-2">
                {EXEMPLOS_DE_PEDIDO.map((e) => (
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
              placeholder="Ex.: marcar a Maria Silva com a Beatriz na quarta de manhã"
              rows={2}
              maxLength={MAX_LETRAS_DO_PEDIDO}
              disabled={enviando}
              className="resize-none"
            />
            <Button type="submit" size="icon" disabled={enviando || !texto.trim()} aria-label="Enviar pedido" className="h-10 w-10 shrink-0">
              {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">
            O assistente só vê nomes, horários, profissionais e setores, nunca prontuário nem valores. Nada é marcado, remarcado nem cancelado sem o seu clique em Confirmar.
          </p>
        </form>
      </div>
    </AppLayout>
  );
}
