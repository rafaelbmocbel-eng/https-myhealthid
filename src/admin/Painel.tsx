import { Suspense, useEffect, useState } from 'react';
import { Loader2, LogOut, ShieldCheck } from 'lucide-react';
import { useAdminPagamentosPendentes } from '@/hooks/useAdminPagamentosPlano';
import { lazyWithRetry } from '@/lib/lazyWithRetry';
import { textoDeTempoRestante } from '@/admin/painelEstado';
import Seguranca from '@/admin/Seguranca';

// As telas de métricas só são baixadas depois das duas etapas: quem para na entrada nunca recebe esse código.
const Admin = lazyWithRetry(() => import('@/pages/Admin'));

type AbaId = 'visao-geral' | 'receitas' | 'pagamentos' | 'profissionais' | 'seguranca';

function Aba({ id, ativa, aoEscolher, children }: { id: AbaId; ativa: boolean; aoEscolher: (id: AbaId) => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      id={`aba-${id}`}
      aria-selected={ativa}
      aria-controls="painel-da-aba"
      onClick={() => aoEscolher(id)}
      className={`flex flex-none items-center gap-2 border-b-[3px] px-4 py-3 text-sm font-semibold whitespace-nowrap focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[-3px] focus-visible:outline-[#F5A70A] ${
        ativa ? 'border-[#F5A70A] text-[#131F36]' : 'border-transparent text-[#566074] hover:text-[#131F36]'
      }`}
    >
      {children}
    </button>
  );
}

export default function Painel({ expiraEm, aoSair, aoMudarCelulares }: { expiraEm: number | null; aoSair: () => void; aoMudarCelulares: () => void }) {
  const [aba, setAba] = useState<AbaId>('visao-geral');
  const [agora, setAgora] = useState(() => Date.now());
  const pagamentosAConfirmar = useAdminPagamentosPendentes(true);

  useEffect(() => {
    const relogio = window.setInterval(() => setAgora(Date.now()), 30_000);
    return () => window.clearInterval(relogio);
  }, []);

  const segundosRestantes = expiraEm === null ? 0 : Math.max(0, Math.round((expiraEm - agora) / 1000));

  return (
    <div className="min-h-screen bg-[#F4F6FA] font-sans text-[#141A26]">
      <header className="border-b border-[#D9DEE8] bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="text-[17px] font-bold text-[#131F36]">My Health ID</span>
            <span className="rounded-full bg-[#F5A70A] px-2.5 py-1 text-xs font-bold uppercase tracking-[0.08em] text-[#131F36]">Painel do dono</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5 rounded-full bg-[#E8F4EC] px-3 py-1 text-xs font-semibold text-[#1B5E35]">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Duas etapas ativas · {textoDeTempoRestante(segundosRestantes)}
            </span>
            <button type="button" onClick={aoSair} className="flex items-center gap-1.5 text-sm font-semibold text-[#203A60] hover:text-[#131F36]">
              <LogOut className="h-4 w-4" aria-hidden="true" /> Sair
            </button>
          </div>
        </div>
        <div className="mx-auto max-w-7xl overflow-x-auto px-2">
          <div role="tablist" aria-label="Seções do painel" className="flex min-w-max">
            <Aba id="visao-geral" ativa={aba === 'visao-geral'} aoEscolher={setAba}>Visão geral</Aba>
            <Aba id="receitas" ativa={aba === 'receitas'} aoEscolher={setAba}>Receitas e vencimentos</Aba>
            <Aba id="pagamentos" ativa={aba === 'pagamentos'} aoEscolher={setAba}>
              Pagamentos a confirmar
              {pagamentosAConfirmar > 0 && (
                <span className="rounded-full bg-[#F5A70A] px-2 py-0.5 text-xs font-bold text-[#131F36]" aria-label={`${pagamentosAConfirmar} aguardando`}>{pagamentosAConfirmar}</span>
              )}
            </Aba>
            <Aba id="profissionais" ativa={aba === 'profissionais'} aoEscolher={setAba}>Profissionais</Aba>
            <Aba id="seguranca" ativa={aba === 'seguranca'} aoEscolher={setAba}>Segurança</Aba>
          </div>
        </div>
      </header>

      <main id="painel-da-aba" role="tabpanel" aria-labelledby={`aba-${aba}`} className="mx-auto max-w-7xl px-4 py-6">
        {aba === 'seguranca' ? (
          <Seguranca aoMudarCelulares={aoMudarCelulares} />
        ) : (
          <Suspense fallback={<div className="flex justify-center py-24 text-[#566074]"><Loader2 className="h-6 w-6 animate-spin" /></div>}>
            <Admin aba={aba} aoAbrirPagamentos={() => setAba('pagamentos')} />
          </Suspense>
        )}
      </main>
    </div>
  );
}
