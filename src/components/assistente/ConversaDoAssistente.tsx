import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Mic, Send, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import CartaoDaProposta from '@/components/clinica/CartaoDaProposta';
import { useSpeechToText } from '@/hooks/useSpeechToText';
import { perguntarAoAssistente } from '@/lib/clinica/assistenteApi';
import { historicoParaEnviar, MAX_LETRAS_DO_PEDIDO, textosDaPagina, type EscopoDoAssistente, type MensagemDoChat } from '@/lib/clinica/assistente';
import { semFraseDeEnvio, temFraseDeEnvio } from '@/lib/clinica/fraseDeEnvio';

interface Props {
  escopo: EscopoDoAssistente;
  /** A pessoa tem mais de uma agenda e escolheu esta: o servidor usa a escolhida em vez do padrão do papel. */
  enviarEscopo?: boolean;
  /** Conversa guardada fora do componente (o balão mantém a conversa ao trocar de página). Sem isto, a conversa vive só enquanto a tela estiver aberta. */
  mensagens?: MensagemDoChat[];
  aoMudarMensagens?: (atualizar: (anteriores: MensagemDoChat[]) => MensagemDoChat[]) => void;
  /** Leva o cursor para a caixa de texto ao abrir (no balão). */
  focoAoAbrir?: boolean;
  compacto?: boolean;
}

/**
 * A conversa com o assistente: caixa de texto, microfone, respostas e os cartões de confirmação.
 * Quem fala pelo microfone tem a fala transcrita (o mesmo ditado do resto do app) e enviada como pedido; o que aparece na conversa
 * é o texto que o servidor ouviu, e nada muda na agenda sem o clique em Confirmar no cartão.
 */
export default function ConversaDoAssistente({ escopo, enviarEscopo, mensagens: mensagensDeFora, aoMudarMensagens, focoAoAbrir, compacto }: Props) {
  const qc = useQueryClient();
  const [locais, setLocais] = useState<MensagemDoChat[]>([]);
  const mensagens = mensagensDeFora ?? locais;
  const mudarMensagens = aoMudarMensagens ?? setLocais;
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const proximoId = useRef(Math.max(1, ...mensagens.map((m) => m.id + 1)));
  const fimDaConversa = useRef<HTMLDivElement | null>(null);
  const caixaRef = useRef<HTMLTextAreaElement | null>(null);
  const voz = useSpeechToText();
  const textos = textosDaPagina(escopo);

  useEffect(() => {
    fimDaConversa.current?.scrollIntoView?.({ block: 'end' });
  }, [mensagens, enviando]);

  useEffect(() => {
    if (focoAoAbrir) caixaRef.current?.focus();
  }, [focoAoAbrir]);

  const enviar = async (pedido: string) => {
    const t = pedido.trim();
    if (!t || enviando) return;
    const historico = historicoParaEnviar(mensagens);
    mudarMensagens((m) => [...m, { id: proximoId.current++, role: 'user', texto: t }]);
    setTexto('');
    setEnviando(true);
    try {
      const r = await perguntarAoAssistente(t, historico, enviarEscopo ? escopo : undefined);
      mudarMensagens((m) => [...m, {
        id: proximoId.current++, role: 'assistant', texto: r.resposta || 'O assistente não respondeu. Tente de novo.', erro: r.falhou || !r.resposta, acoes: r.acoes,
      }]);
    } catch (e) {
      const aviso = e instanceof Error && e.message ? e.message : 'Não consegui falar com o assistente agora. Tente de novo.';
      mudarMensagens((m) => [...m, { id: proximoId.current++, role: 'assistant', texto: aviso, erro: true }]);
    } finally {
      setEnviando(false);
    }
  };

  // O texto transcrito chega depois de a tela ter mudado: o envio usa sempre a versão mais nova da função (e do histórico).
  const enviarRef = useRef(enviar);
  enviarRef.current = enviar;

  const falando = voz.isListening;
  const transcrevendo = voz.isTranscribing;
  const ocupado = enviando || falando || transcrevendo;

  // Dizer "por favor, faça isso" no fim do pedido faz o mesmo que tocar no quadrado: para de gravar e envia.
  const jaParouPelaFrase = useRef(false);
  const { liveText, stopListening } = voz;
  useEffect(() => {
    if (!falando) {
      jaParouPelaFrase.current = false;
      return;
    }
    if (jaParouPelaFrase.current || !temFraseDeEnvio(liveText)) return;
    jaParouPelaFrase.current = true;
    stopListening();
  }, [falando, liveText, stopListening]);

  const alternarMicrofone = () => {
    if (falando) {
      voz.stopListening();
      return;
    }
    if (ocupado) return;
    voz.startListening((fala) => {
      const pedido = semFraseDeEnvio(fala);
      if (pedido) {
        void enviarRef.current(pedido);
        return;
      }
      mudarMensagens((m) => [...m, {
        id: proximoId.current++, role: 'assistant', erro: true,
        texto: 'Não entendi o pedido. Diga o que precisa e termine com “por favor, faça isso”.',
      }]);
    });
  };

  // Atualiza só a agenda da clínica (em cache); a Agenda do profissional busca tudo de novo ao abrir.
  const depoisDeExecutar = () => {
    qc.invalidateQueries({ queryKey: ['clinica-agenda'] });
    qc.invalidateQueries({ queryKey: ['clinica-horarios-livres'] });
  };

  return (
    <div className={cn('flex flex-col gap-4', compacto && 'min-h-0 flex-1')}>
      <div
        role="log"
        aria-live="polite"
        aria-label="Conversa com o assistente"
        className={cn('space-y-3', compacto ? 'min-h-0 flex-1 overflow-y-auto px-3 pt-3' : 'min-h-[40vh]')}
      >
        {mensagens.length === 0 && (
          <div className="rounded-xl border border-dashed p-4 space-y-3">
            <p className="text-sm text-muted-foreground">{textos.introducao}</p>
            {voz.isSupported && <p className="text-sm text-muted-foreground">Prefere falar? Toque no microfone, diga o que precisa e termine com “por favor, faça isso” para enviar sem tocar em mais nada. Se preferir, toque de novo no microfone.</p>}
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
        className={cn('space-y-1.5', compacto && 'shrink-0 border-t px-3 pb-3 pt-2')}
        onSubmit={(e) => { e.preventDefault(); void enviar(texto); }}
      >
        {(falando || transcrevendo) && (
          <p role="status" className="flex items-start gap-2 rounded-lg bg-primary/10 px-3 py-2 text-xs text-foreground">
            <span className={cn('mt-1 h-2 w-2 shrink-0 rounded-full bg-red-500', falando && 'animate-pulse')} aria-hidden />
            <span>
              {falando
                ? (voz.liveIndisponivel ? 'Estou ouvindo. Fale o pedido e toque no quadrado para enviar.' : 'Estou ouvindo. Diga o pedido e termine com “por favor, faça isso” (ou toque no quadrado) para enviar.')
                : 'Transcrevendo o que você disse…'}
              {voz.liveText && <span className="mt-0.5 block text-muted-foreground">{voz.liveText}</span>}
            </span>
          </p>
        )}
        <label htmlFor="pedido-assistente" className="sr-only">O que você precisa?</label>
        <div className="flex gap-2 items-end">
          <Textarea
            id="pedido-assistente"
            ref={caixaRef}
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
            disabled={ocupado}
            className="resize-none"
          />
          {voz.isSupported && (
            <Button
              type="button"
              size="icon"
              variant={falando ? 'destructive' : 'outline'}
              onClick={alternarMicrofone}
              disabled={enviando || transcrevendo}
              aria-label={falando ? 'Parar e enviar o que eu falei' : 'Falar o pedido'}
              aria-pressed={falando}
              className="h-10 w-10 shrink-0"
            >
              {transcrevendo ? <Loader2 className="h-4 w-4 animate-spin" /> : falando ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </Button>
          )}
          <Button type="submit" size="icon" disabled={ocupado || !texto.trim()} aria-label="Enviar pedido" className="h-10 w-10 shrink-0">
            {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground">{textos.rodape}</p>
      </form>
    </div>
  );
}
