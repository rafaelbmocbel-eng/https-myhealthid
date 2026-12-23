import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, ShieldCheck, Smartphone } from 'lucide-react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { listarCelulares, removerCelular, type Celular } from '@/admin/celulares';
import CadastroDeCelular from '@/admin/CadastroDeCelular';
import { MensagemDeErro } from '@/admin/Quadro';

const CHAVE_DOS_CELULARES = ['painel-celulares'] as const;

function dataCurta(iso: string): string {
  const data = new Date(iso);
  return Number.isNaN(data.getTime()) ? '' : data.toLocaleDateString('pt-BR');
}

export default function Seguranca({ aoMudarCelulares }: { aoMudarCelulares: () => void }) {
  const qc = useQueryClient();
  const { data: celulares, isLoading, error } = useQuery({ queryKey: CHAVE_DOS_CELULARES, queryFn: listarCelulares, staleTime: 0 });
  const [adicionando, setAdicionando] = useState(false);
  const [paraRemover, setParaRemover] = useState<Celular | null>(null);
  const [removendo, setRemovendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const total = celulares?.length ?? 0;

  async function depoisDeAdicionar() {
    setAdicionando(false);
    await qc.invalidateQueries({ queryKey: CHAVE_DOS_CELULARES });
    aoMudarCelulares();
  }

  async function remover() {
    if (!paraRemover) return;
    setRemovendo(true);
    setErro(null);
    try {
      await removerCelular(paraRemover.id);
      setParaRemover(null);
      await qc.invalidateQueries({ queryKey: CHAVE_DOS_CELULARES });
      aoMudarCelulares();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não consegui remover este celular.');
    } finally {
      setRemovendo(false);
    }
  }

  return (
    <section className="flex max-w-2xl flex-col gap-4 rounded-xl border border-[#D9DEE8] bg-white p-5" aria-labelledby="titulo-seguranca">
      <div className="flex items-start gap-3">
        <ShieldCheck className="mt-0.5 h-5 w-5 flex-none text-[#203A60]" aria-hidden="true" />
        <div>
          <h2 id="titulo-seguranca" className="text-base font-bold text-[#141A26]">Segurança do painel</h2>
          <p className="text-sm leading-normal text-[#566074]">
            {total === 1
              ? '1 celular cadastrado. Cadastre um segundo: se perder o primeiro, o segundo entra no lugar.'
              : `${total} celulares cadastrados. Se perder um, o outro entra no lugar.`}
          </p>
        </div>
      </div>

      {isLoading && <div className="flex items-center gap-2 text-sm text-[#566074]"><Loader2 className="h-4 w-4 animate-spin" /> Carregando…</div>}
      {error && <MensagemDeErro texto="Não consegui ler os celulares cadastrados." />}

      <ul className="flex flex-col gap-2">
        {(celulares ?? []).map((celular, i) => (
          <li key={celular.id} className="flex items-center justify-between gap-3 rounded-lg border border-[#E6EAF1] px-3.5 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <Smartphone className="h-5 w-5 flex-none text-[#566074]" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{i === 0 ? 'Celular principal' : 'Outro celular'}</p>
                <p className="truncate text-xs text-[#566074]">{celular.nome}{dataCurta(celular.criadoEm) ? ` · cadastrado em ${dataCurta(celular.criadoEm)}` : ''}</p>
              </div>
            </div>
            <button
              type="button"
              disabled={total <= 1}
              title={total <= 1 ? 'Cadastre outro celular antes de remover este' : undefined}
              onClick={() => setParaRemover(celular)}
              className="flex-none text-sm font-semibold text-[#6B1A10] underline underline-offset-2 disabled:cursor-not-allowed disabled:no-underline disabled:opacity-40"
            >
              Remover
            </button>
          </li>
        ))}
      </ul>

      {adicionando ? (
        <div className="rounded-xl border border-[#D9DEE8] p-4">
          <CadastroDeCelular aoAtivar={depoisDeAdicionar} aoCancelar={() => setAdicionando(false)} />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setAdicionando(true)}
          className="flex h-11 w-fit items-center gap-2 rounded-[10px] border border-[#203A60] bg-white px-4 text-sm font-semibold text-[#203A60] hover:bg-[#F4F6FA]"
        >
          Adicionar celular
        </button>
      )}

      <AlertDialog open={!!paraRemover} onOpenChange={(aberto) => { if (!aberto && !removendo) setParaRemover(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover este celular?</AlertDialogTitle>
            <AlertDialogDescription>
              O código dele deixa de valer. Você continua entrando com {total - 1 === 1 ? 'o outro celular cadastrado' : 'os outros celulares cadastrados'}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <MensagemDeErro texto={erro} />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removendo}>Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={removendo} onClick={(e) => { e.preventDefault(); void remover(); }}>
              {removendo ? 'Removendo…' : 'Remover celular'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
