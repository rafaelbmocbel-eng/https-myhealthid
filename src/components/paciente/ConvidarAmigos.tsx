import { useState } from 'react';
import { AlertTriangle, Link2, Lock, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import PortalErrorState from '@/components/paciente/PortalErrorState';
import { useConvitesDoCliente } from '@/hooks/useConvitesDoCliente';
import { getBaseUrl } from '@/utils/linkUrls';
import {
  AVISO_DA_LISTA, AVISO_DO_LIMITE, AVISO_DO_LINK, chegouAoLimite, enderecoDoWhatsapp, linhaDoConvidado, linkDeExibicao,
  linkDoConvite, mensagemDoConvite, porcentagemDoMes, somaDosConvitesGanhos, textoDoMotivo, textoDoQuando, textoDoUsoDoMes,
  type ConvidadoDaLista, type ConvitesDoCliente, type LinhaDoConvidado, type TipoDeConvite,
} from '@/lib/convitesDoCliente';
import { cn } from '@/lib/utils';

const TEXTO_SUAVE = 'text-[#566074] dark:text-muted-foreground';
const OURO = 'bg-[#F2C45A]';
const QUANTOS_NA_LISTA = 5;

const COR_DO_SELO: Record<LinhaDoConvidado['selo']['tom'], string> = {
  ganho: 'font-bold text-[#1B7F4E] dark:text-emerald-300',
  espera: 'rounded-full bg-[#FFF1C9] px-2.5 py-[5px] text-xs font-bold text-[#7A5600] dark:bg-yellow-900/30 dark:text-yellow-200',
  fila: 'rounded-full bg-[#E6EEF8] px-2.5 py-[5px] text-xs font-bold text-[#1D4F91] dark:bg-blue-900/30 dark:text-blue-200',
  apagado: 'rounded-full bg-[#EEF0F4] px-2.5 py-[5px] text-xs font-semibold text-[#566074] dark:bg-white/10 dark:text-muted-foreground',
};

async function copiar(texto: string, sucesso: string) {
  try {
    await navigator.clipboard.writeText(texto);
    toast.success(sucesso);
  } catch (e) {
    console.error('[ConvidarAmigos] não consegui copiar:', e);
    toast.error('Não consegui copiar. Segure o texto para copiar à mão.');
  }
}

function abrirWhatsapp(mensagem: string) {
  window.open(enderecoDoWhatsapp(mensagem), '_blank', 'noopener,noreferrer');
}

function Recompensas({ dados }: { dados: ConvitesDoCliente }) {
  const r = dados.recompensas;
  if (!r) return null;
  const menor = Math.min(r.amigo, r.familiar);
  const maior = Math.max(r.amigo, r.familiar);
  const valor = menor === maior ? `+${maior.toLocaleString('pt-BR')}` : `+${menor.toLocaleString('pt-BR')} a +${maior.toLocaleString('pt-BR')}`;
  return (
    <ul className="m-0 grid list-none grid-cols-2 gap-2.5 p-0" aria-label="O que cada um ganha">
      <li className="flex flex-col gap-0.5 rounded-[14px] bg-[#E4F4EC] px-3.5 py-3 text-[#1B7F4E] dark:bg-emerald-900/30 dark:text-emerald-300">
        <span className="text-[11px] font-bold uppercase tracking-[0.06em]">Você ganha</span>
        <span className="text-[26px] font-extrabold leading-tight tabular-nums">{valor}</span>
      </li>
      {r.convidado > 0 && (
        <li className="flex flex-col gap-0.5 rounded-[14px] bg-[#FFF1C9] px-3.5 py-3 text-[#7A5600] dark:bg-yellow-900/30 dark:text-yellow-200">
          <span className="text-[11px] font-bold uppercase tracking-[0.06em]">Convidado ganha</span>
          <span className="text-[26px] font-extrabold leading-tight tabular-nums">+{r.convidado.toLocaleString('pt-BR')}</span>
        </li>
      )}
    </ul>
  );
}

function ListaDeConvidados({ convidados }: { convidados: ConvidadoDaLista[] }) {
  const [todos, setTodos] = useState(false);
  const visiveis = todos ? convidados : convidados.slice(0, QUANTOS_NA_LISTA);
  const ganho = somaDosConvitesGanhos(convidados);
  return (
    <section className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-4" aria-label="Seus convidados">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[17px] font-bold tracking-tight">Seus convidados</h2>
        {ganho > 0 && (
          <span className="rounded-full bg-[#E4F4EC] px-2.5 py-[5px] text-xs font-bold text-[#1B7F4E] dark:bg-emerald-900/30 dark:text-emerald-300">
            +{ganho.toLocaleString('pt-BR')} já ganhos
          </span>
        )}
      </div>
      {convidados.length === 0 ? (
        <p className={cn('m-0 py-3 text-sm leading-normal', TEXTO_SUAVE)}>
          Quando alguém se cadastrar pelo seu link, aparece aqui.
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {visiveis.map(c => {
            const l = linhaDoConvidado(c);
            return (
              <li key={l.id} className="flex items-center gap-3 border-b border-[#E7EAF0] py-3 last:border-b-0 dark:border-border">
                <span aria-hidden className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-[#E6EEF8] text-sm font-bold text-[#203760] dark:bg-white/10 dark:text-white">
                  {l.inicial}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-bold leading-snug">
                    {l.titulo} <span className={cn('font-normal', TEXTO_SUAVE)}>· {l.tipo}</span>
                  </span>
                  <span className={cn('text-[13px] leading-snug', TEXTO_SUAVE)}>{l.detalhe}</span>
                </span>
                <span className={cn('flex-none text-[15px] tabular-nums', COR_DO_SELO[l.selo.tom])}>{l.selo.texto}</span>
              </li>
            );
          })}
        </ul>
      )}
      {convidados.length > QUANTOS_NA_LISTA && (
        <button
          type="button"
          onClick={() => setTodos(v => !v)}
          className="min-h-[44px] self-start text-sm font-bold text-[#203760] underline-offset-2 hover:underline dark:text-white"
        >
          {todos ? 'Ver menos' : `Ver todos os ${convidados.length} convidados`}
        </button>
      )}
    </section>
  );
}

function EnviarConvite({
  aberto, codigo, bonusDoConvidado, aoFechar,
}: { aberto: boolean; codigo: string; bonusDoConvidado: number; aoFechar: () => void }) {
  const base = getBaseUrl();
  const [tipo, setTipo] = useState<TipoDeConvite>('amigo');
  const [editada, setEditada] = useState<{ tipo: TipoDeConvite; texto: string } | null>(null);
  const padrao = mensagemDoConvite(tipo, bonusDoConvidado, linkDoConvite(base, codigo, tipo));
  const mensagem = editada && editada.tipo === tipo ? editada.texto : padrao;
  const tipos: [TipoDeConvite, string][] = [['amigo', 'Amigo'], ['familiar', 'Familiar']];

  return (
    <Sheet open={aberto} onOpenChange={o => { if (!o) aoFechar(); }}>
      <SheetContent side="bottom" className="mx-auto flex max-h-[92dvh] max-w-md flex-col gap-4 overflow-y-auto rounded-t-[22px] p-5 pb-6 md:max-w-xl">
        <SheetTitle className="text-xl font-bold tracking-tight">Enviar convite</SheetTitle>
        <SheetDescription className="sr-only">Escolha quem você vai convidar e envie a mensagem pelo WhatsApp.</SheetDescription>

        <div className="flex flex-col gap-2">
          <span id="quem-convidar" className="text-sm font-semibold">Quem você vai convidar?</span>
          <div role="radiogroup" aria-labelledby="quem-convidar" className="grid grid-cols-2 gap-1 rounded-xl bg-[#EEF0F4] p-1 dark:bg-white/10">
            {tipos.map(([chave, nome]) => (
              <button
                key={chave}
                type="button"
                role="radio"
                aria-checked={tipo === chave}
                onClick={() => setTipo(chave)}
                className={cn(
                  'min-h-[44px] rounded-lg text-sm font-bold',
                  tipo === chave ? 'bg-[#203760] text-white' : cn('bg-transparent', TEXTO_SUAVE),
                )}
              >
                {nome}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="mensagem-do-convite" className="text-sm font-semibold">Mensagem pronta (você pode editar)</label>
          <Textarea
            id="mensagem-do-convite"
            value={mensagem}
            onChange={e => setEditada({ tipo, texto: e.target.value })}
            rows={6}
            className="rounded-xl bg-[#E1F7CB] text-[15px] leading-normal text-[#1F2937] dark:bg-emerald-900/30 dark:text-white"
          />
          <p className={cn('m-0 text-[13px] leading-normal', TEXTO_SUAVE)}>{AVISO_DO_LINK}</p>
        </div>

        <div className="flex flex-col gap-2.5">
          <Button type="button" className="min-h-[48px] rounded-xl bg-[#F2C45A] text-sm font-bold text-[#172745] hover:bg-[#F2C45A]/90" onClick={() => abrirWhatsapp(mensagem)}>
            Abrir o WhatsApp
          </Button>
          <Button type="button" variant="outline" className="min-h-[48px] rounded-xl border-[1.5px] border-[#203760] text-sm font-semibold text-[#203760] dark:border-white/40 dark:text-white" onClick={() => void copiar(mensagem, 'Mensagem copiada.')}>
            Copiar mensagem
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** A aba "Convidar": o link pessoal do cliente, a mensagem pronta e a lista de quem ele convidou (só o primeiro nome). */
export default function ConvidarAmigos({ pacienteId }: { pacienteId: string }) {
  const { data, isPending, isError, refetch } = useConvitesDoCliente(pacienteId, true);
  const [enviando, setEnviando] = useState(false);

  if (isPending) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true" aria-label="Carregando os convites">
        <Skeleton className="h-8 w-3/4" />
        <Skeleton className="h-20 w-full rounded-[14px]" />
        <Skeleton className="h-36 w-full rounded-2xl" />
      </div>
    );
  }
  if (isError || !data) {
    return <PortalErrorState mensagem="Não consegui abrir os seus convites agora. Confira a conexão e tente de novo." onRetry={() => void refetch()} />;
  }

  const base = getBaseUrl();
  if (!data.ativo || data.disponivel === false || !data.codigo) {
    return (
      <section className="flex flex-col gap-3">
        <h2 className="text-[22px] font-extrabold tracking-tight">Convide quem você gosta</h2>
        <div className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4">
          <Lock className={cn('mt-0.5 h-5 w-5 flex-none', TEXTO_SUAVE)} aria-hidden />
          <p className={cn('m-0 text-sm leading-normal', TEXTO_SUAVE)}>{textoDoMotivo(data.motivo)}</p>
        </div>
      </section>
    );
  }

  const codigo = data.codigo;
  const porMes = data.por_mes ?? 0;
  const usados = data.usados_no_mes ?? 0;
  const linkAmigo = linkDoConvite(base, codigo, 'amigo');

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2">
        <h2 className="text-[22px] font-extrabold tracking-tight">Convide quem você gosta</h2>
        <p className={cn('m-0 text-[14px] leading-normal', TEXTO_SUAVE)}>{textoDoQuando(data.quando)}</p>
      </section>

      <Recompensas dados={data} />

      <section aria-label="Seu link de convite" className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-[#E0B13C] bg-[#F7F8FB] px-4 py-5 dark:bg-white/5">
        <span className={cn('text-[13px]', TEXTO_SUAVE)}>Seu link de convite (só seu)</span>
        <span className="break-all text-center text-[17px] font-extrabold text-[#203760] dark:text-white">{linkDeExibicao(base, codigo)}</span>
        <div className="grid w-full grid-cols-2 gap-2.5">
          <Button type="button" className="min-h-[48px] rounded-xl bg-[#F2C45A] text-sm font-bold text-[#172745] hover:bg-[#F2C45A]/90" onClick={() => setEnviando(true)}>
            <MessageCircle className="mr-1.5 h-4 w-4" aria-hidden />
            Enviar pelo WhatsApp
          </Button>
          <Button type="button" variant="outline" className="min-h-[48px] rounded-xl border-[1.5px] border-[#203760] text-sm font-semibold text-[#203760] dark:border-white/40 dark:text-white" onClick={() => void copiar(linkAmigo, 'Link copiado.')}>
            <Link2 className="mr-1.5 h-4 w-4" aria-hidden />
            Copiar link
          </Button>
        </div>
      </section>

      {porMes > 0 && (
        <section className="flex flex-col gap-2" aria-label="Convites premiados neste mês">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className={TEXTO_SUAVE}>Neste mês</span>
            <span className="font-bold">{textoDoUsoDoMes(usados, porMes)}</span>
          </div>
          <div
            role="progressbar"
            aria-label="Convites premiados neste mês"
            aria-valuemin={0}
            aria-valuemax={porMes}
            aria-valuenow={Math.min(usados, porMes)}
            className="h-2 overflow-hidden rounded-full bg-[#E7EAF0] dark:bg-white/20"
          >
            <div className={cn('h-full rounded-full', OURO)} style={{ width: `${porcentagemDoMes(usados, porMes)}%` }} />
          </div>
          {chegouAoLimite(data) && (
            <p className="m-0 flex items-start gap-2 rounded-xl border border-[#E0B13C] bg-[#FFF8E1] px-3 py-2.5 text-[13px] leading-normal text-[#7A5600] dark:bg-yellow-900/20 dark:text-yellow-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" aria-hidden />
              {AVISO_DO_LIMITE}
            </p>
          )}
        </section>
      )}

      <ListaDeConvidados convidados={data.convidados ?? []} />

      <p className={cn('m-0 text-center text-[13px] leading-normal', TEXTO_SUAVE)}>{AVISO_DA_LISTA}</p>

      <EnviarConvite aberto={enviando} codigo={codigo} bonusDoConvidado={data.recompensas?.convidado ?? 0} aoFechar={() => setEnviando(false)} />
    </div>
  );
}
