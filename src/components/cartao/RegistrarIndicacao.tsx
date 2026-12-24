import { useEffect, useId, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { TEXTO_SUAVE } from '@/components/cartao/Selos';
import { useBuscaParaConvite, useRegistrarIndicacao } from '@/hooks/useConvitesDaEquipe';
import { textoDoErroDaEquipe } from '@/lib/bonusDaEquipe';
import {
  MOTIVO_MAXIMO_DO_CONVITE, NOME_DO_TIPO, validarIndicacao, type ClienteDaBusca, type ModoDaBusca,
} from '@/lib/convitesDaEquipe';
import type { TipoDeConvite } from '@/lib/convitesDoCliente';
import { cn } from '@/lib/utils';

const ESPERA_DA_BUSCA_MS = 300;

function useTextoCalmo(texto: string): string {
  const [calmo, setCalmo] = useState(texto);
  useEffect(() => {
    const espera = window.setTimeout(() => setCalmo(texto), ESPERA_DA_BUSCA_MS);
    return () => window.clearTimeout(espera);
  }, [texto]);
  return calmo;
}

function EscolherCliente({ rotulo, modo, escolhido, aoEscolher, erro, fixo }: {
  rotulo: string;
  modo: ModoDaBusca;
  escolhido: ClienteDaBusca | null;
  aoEscolher: (c: ClienteDaBusca | null) => void;
  erro?: string;
  fixo?: boolean;
}) {
  const id = useId();
  const [busca, setBusca] = useState('');
  const calma = useTextoCalmo(busca);
  const { data, isFetching, isError } = useBuscaParaConvite(calma, modo, escolhido === null);
  const resultados = busca.trim() === calma.trim() ? data ?? [] : [];
  const pesquisou = calma.trim().length >= 2 && busca.trim() === calma.trim() && !isFetching;

  if (escolhido) {
    return (
      <div className="flex flex-col gap-1.5 text-sm">
        <span className="font-semibold">{rotulo}</span>
        <div className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-[#C9CFDA] bg-card px-3.5">
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-semibold">{escolhido.nome}</span>
            {escolhido.profissional_nome && <span className={cn('truncate text-xs', TEXTO_SUAVE)}>{escolhido.profissional_nome}</span>}
          </span>
          {!fixo && (
            <button type="button" className="min-h-10 flex-none px-1 text-[13px] font-semibold text-[#203760] underline dark:text-white" onClick={() => aoEscolher(null)}>
              Trocar
            </button>
          )}
        </div>
        {erro && <span role="alert" className="text-[13px] text-[#A32626] dark:text-red-300">{erro}</span>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <label htmlFor={id} className="font-semibold">{rotulo}</label>
      <input
        id={id}
        type="search"
        autoComplete="off"
        placeholder="Digite o nome"
        value={busca}
        onChange={e => setBusca(e.target.value)}
        aria-invalid={erro ? true : undefined}
        className={cn('min-h-11 rounded-xl border border-[#C9CFDA] bg-card px-3.5 text-sm', erro && 'border-[#A32626]')}
      />
      {resultados.length > 0 && (
        <ul aria-label={`Resultados para ${rotulo}`} className="m-0 flex list-none flex-col overflow-hidden rounded-xl border border-border bg-card p-0">
          {resultados.map(c => (
            <li key={c.id} className="border-b border-border last:border-b-0">
              <button type="button" className="flex min-h-11 w-full flex-col items-start px-3.5 py-2 text-left hover:bg-muted" onClick={() => { aoEscolher(c); setBusca(''); }}>
                <span className="text-sm font-semibold">{c.nome}</span>
                {c.profissional_nome && <span className={cn('text-xs', TEXTO_SUAVE)}>{c.profissional_nome}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {pesquisou && resultados.length === 0 && !isError && (
        <span role="status" className={cn('text-[13px]', TEXTO_SUAVE)}>
          {modo === 'convidado'
            ? 'Ninguém encontrado. Só aparece quem ainda não fez a 1ª sessão e não entrou por convite.'
            : 'Ninguém encontrado. Só aparece quem já fez uma sessão e tem vínculo ativo.'}
        </span>
      )}
      {isError && <span role="alert" className="text-[13px] text-[#A32626] dark:text-red-300">Não consegui buscar agora. Tente de novo em instantes.</span>}
      {erro && <span role="alert" className="text-[13px] text-[#A32626] dark:text-red-300">{erro}</span>}
    </div>
  );
}

/** "Registrar quem indicou": para o cliente novo que veio por alguém e não usou o link. O servidor confere tudo; o motivo é obrigatório. */
export default function RegistrarIndicacao({ aberto, aoFechar, convidado: convidadoFixo }: {
  aberto: boolean;
  aoFechar: () => void;
  convidado?: ClienteDaBusca | null;
}) {
  const registrar = useRegistrarIndicacao();
  const idDoMotivo = useId();
  const [convidado, setConvidado] = useState<ClienteDaBusca | null>(convidadoFixo ?? null);
  const [convidador, setConvidador] = useState<ClienteDaBusca | null>(null);
  const [tipo, setTipo] = useState<TipoDeConvite>('amigo');
  const [motivo, setMotivo] = useState('');
  const [tentou, setTentou] = useState(false);
  const [anterior, setAnterior] = useState<ClienteDaBusca | null | undefined>(convidadoFixo);
  if ((convidadoFixo?.id ?? null) !== (anterior?.id ?? null)) {
    setAnterior(convidadoFixo);
    setConvidado(convidadoFixo ?? null);
  }

  const erros = validarIndicacao(convidado, convidador, motivo);
  const mostrar = (campo: string) => (tentou ? erros[campo] : undefined);

  const fechar = () => {
    setConvidado(convidadoFixo ?? null);
    setConvidador(null);
    setTipo('amigo');
    setMotivo('');
    setTentou(false);
    aoFechar();
  };

  const gravar = async () => {
    setTentou(true);
    if (Object.keys(erros).length > 0 || !convidado || !convidador) return;
    try {
      await registrar.mutateAsync({ convidadoId: convidado.id, convidadorId: convidador.id, tipo, motivo });
      toast.success('Indicação registrada. Os bônus saem quando a 1ª sessão for marcada como atendida.');
      fechar();
    } catch (e) {
      console.error('[RegistrarIndicacao] registrar falhou:', e);
      toast.error(textoDoErroDaEquipe(e instanceof Error ? e.message : undefined));
    }
  };

  return (
    <Dialog open={aberto} onOpenChange={o => { if (!o) fechar(); }}>
      <DialogContent className="max-h-[92dvh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Registrar quem indicou</DialogTitle>
          <DialogDescription>
            Para quando o cliente novo diz que veio por alguém e não usou o link. Só vale antes da 1ª sessão.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <EscolherCliente
            rotulo="Cliente novo, que veio por indicação"
            modo="convidado"
            escolhido={convidado}
            aoEscolher={setConvidado}
            erro={mostrar('convidado')}
            fixo={convidadoFixo != null}
          />
          <EscolherCliente rotulo="Quem indicou" modo="convidador" escolhido={convidador} aoEscolher={setConvidador} erro={mostrar('convidador')} />
          <div role="group" aria-label="Quem é a pessoa indicada" className="flex rounded-2xl bg-[#EEF1F6] p-1 dark:bg-white/10">
            {(['amigo', 'familiar'] as TipoDeConvite[]).map(chave => (
              <button
                key={chave}
                type="button"
                aria-pressed={tipo === chave}
                onClick={() => setTipo(chave)}
                className={cn(
                  'min-h-11 flex-1 rounded-xl px-3 text-sm font-semibold',
                  tipo === chave ? 'bg-card text-foreground shadow-sm' : 'text-[#566074] dark:text-muted-foreground',
                )}
              >
                {NOME_DO_TIPO[chave]}
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-1.5 text-sm">
            <label htmlFor={idDoMotivo} className="font-semibold">Motivo (obrigatório)</label>
            <input
              id={idDoMotivo}
              type="text"
              value={motivo}
              maxLength={MOTIVO_MAXIMO_DO_CONVITE}
              placeholder="Ex.: disse na recepção que veio pela indicação dela"
              onChange={e => setMotivo(e.target.value)}
              aria-invalid={mostrar('motivo') ? true : undefined}
              className={cn('min-h-11 rounded-xl border border-[#C9CFDA] bg-card px-3.5 text-sm', mostrar('motivo') && 'border-[#A32626]')}
            />
            {mostrar('motivo') && <span role="alert" className="text-[13px] text-[#A32626] dark:text-red-300">{erros.motivo}</span>}
          </div>
          <p className={cn('m-0 text-xs leading-normal', TEXTO_SUAVE)}>
            O registro fica com o seu nome e conta no limite mensal de quem indicou, como os convites feitos pelo link.
          </p>
        </div>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="outline" className="min-h-11" onClick={fechar}>Cancelar</Button>
          <Button type="button" className="min-h-11" disabled={registrar.isPending} onClick={() => void gravar()}>Registrar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
