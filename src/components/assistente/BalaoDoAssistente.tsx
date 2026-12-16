import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Loader2, Maximize2, RotateCcw, Sparkles, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { textosDaPagina } from '@/lib/clinica/assistente';
import { useEscopoDoAssistente } from '@/lib/clinica/escopoEscolhido';
import { abrirBalao, balaoEscondidoNaRota, trocarMensagensDoBalao, useBalaoDoAssistente } from '@/lib/clinica/balaoDoAssistente';
import ConversaDoAssistente from '@/components/assistente/ConversaDoAssistente';
import SeletorDoEscopo from '@/components/assistente/SeletorDoEscopo';

const ID_DO_BOTAO = 'balao-do-assistente';

function fechar() {
  abrirBalao(false);
  // O foco volta para o botão que abriu o balão (ele só existe depois que o painel sai da tela).
  requestAnimationFrame(() => document.getElementById(ID_DO_BOTAO)?.focus());
}

function PainelDoAssistente() {
  const { escopo, escopos, podeEscolher, escolher, carregando: loading } = useEscopoDoAssistente();
  const { mensagens } = useBalaoDoAssistente();
  const textos = textosDaPagina(escopo);

  useEffect(() => {
    const aoApertar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') fechar();
    };
    document.addEventListener('keydown', aoApertar);
    return () => document.removeEventListener('keydown', aoApertar);
  }, []);

  return (
    <section
      role="dialog"
      aria-label={textos.titulo}
      className={cn(
        'fixed inset-x-2 bottom-2 top-14 z-[60] flex flex-col overflow-hidden rounded-2xl border bg-background shadow-2xl',
        'md:inset-x-auto md:bottom-6 md:right-6 md:top-auto md:h-[600px] md:max-h-[calc(100dvh-3rem)] md:w-[400px]',
      )}
    >
      <header className="flex shrink-0 items-center gap-2 border-b px-3 py-2">
        <Sparkles className="h-4 w-4 text-primary" aria-hidden />
        <h2 className="flex-1 truncate text-sm font-bold">{loading ? 'Assistente' : textos.titulo}</h2>
        {mensagens.length > 0 && (
          <button
            type="button"
            onClick={() => trocarMensagensDoBalao(() => [])}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Começar uma conversa nova"
            title="Conversa nova"
          >
            <RotateCcw className="h-4 w-4" aria-hidden />
          </button>
        )}
        <Link
          to="/assistente"
          onClick={() => abrirBalao(false)}
          className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="Abrir o assistente em tela cheia"
          title="Tela cheia"
        >
          <Maximize2 className="h-4 w-4" aria-hidden />
        </Link>
        <button
          type="button"
          onClick={fechar}
          className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label="Fechar o assistente"
          title="Fechar"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </header>
      {podeEscolher && <SeletorDoEscopo escopos={escopos} escopo={escopo} aoEscolher={escolher} className="mx-3 mt-2 shrink-0" />}
      {loading ? (
        <div className="flex flex-1 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden /></div>
      ) : (
        <ConversaDoAssistente escopo={escopo} enviarEscopo={podeEscolher} compacto focoAoAbrir mensagens={mensagens} aoMudarMensagens={trocarMensagensDoBalao} />
      )}
    </section>
  );
}

interface Props {
  /** No celular, o botão "+" de ações rápidas fica no canto: o balão sobe para ficar acima dele. */
  acimaDoFab?: boolean;
}

/** O assistente da agenda como balão no canto da tela: abre a conversa (por texto ou voz) sem sair da página em que a pessoa está. */
export default function BalaoDoAssistente({ acimaDoFab }: Props) {
  const { pathname } = useLocation();
  const { aberto } = useBalaoDoAssistente();

  if (balaoEscondidoNaRota(pathname)) return null;
  if (aberto) return <PainelDoAssistente />;

  return (
    <button
      id={ID_DO_BOTAO}
      type="button"
      onClick={() => abrirBalao(true)}
      aria-label="Abrir o assistente"
      title="Assistente: peça por texto ou voz"
      className={cn(
        'fixed right-4 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xl shadow-primary/30',
        'bottom-[var(--balao-embaixo)] transition-transform active:scale-90 md:bottom-6 md:right-6 md:h-14 md:w-14',
      )}
      style={{ '--balao-embaixo': `calc(env(safe-area-inset-bottom) + ${acimaDoFab ? 144 : 76}px)` } as React.CSSProperties}
    >
      <Sparkles className="h-5 w-5 md:h-6 md:w-6" aria-hidden />
    </button>
  );
}
