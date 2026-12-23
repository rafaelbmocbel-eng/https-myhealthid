import { useEffect, useRef, useState } from 'react';
import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { Toaster } from '@/components/ui/toaster';
import { Toaster as Sonner } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useSessaoDoPainel } from '@/admin/useSessaoDoPainel';
import { CartaoDaEtapa, CLASSE_DO_BOTAO, CLASSE_DO_BOTAO_SECUNDARIO, QuadroDeEntrada, TelaDeEspera } from '@/admin/Quadro';
import Entrada from '@/admin/Entrada';
import Codigo from '@/admin/Codigo';
import PrimeiraVez from '@/admin/PrimeiraVez';
import PerdiCelular from '@/admin/PerdiCelular';
import SemAcesso from '@/admin/SemAcesso';
import Painel from '@/admin/Painel';

// Respostas de "não pode" do servidor (código vencido ou conta sem acesso): o banco decide, a tela só pergunta de novo.
const RECUSA_DO_SERVIDOR = /so_o_administrador_do_sistema|non-2xx|Acesso restrito|código do celular/i;

export default function AppAdmin() {
  const sessao = useSessaoDoPainel();
  const [perdi, setPerdi] = useState(false);
  const revalidarRef = useRef(sessao.revalidar);
  revalidarRef.current = sessao.revalidar;

  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
        queryCache: new QueryCache({
          onError: (erro) => {
            if (RECUSA_DO_SERVIDOR.test(erro instanceof Error ? erro.message : String(erro))) void revalidarRef.current();
          },
        }),
      }),
  );

  // Saiu do painel (código vencido, "Sair"): nada do que foi lido fica na memória da página.
  useEffect(() => {
    if (sessao.tela !== 'painel') queryClient.clear();
  }, [sessao.tela, queryClient]);

  useEffect(() => {
    if (sessao.tela !== 'codigo') setPerdi(false);
  }, [sessao.tela]);

  let conteudo: React.ReactNode;
  if (sessao.falhou) {
    conteudo = (
      <QuadroDeEntrada>
        <CartaoDaEtapa>
          <h1 className="text-[28px] font-bold leading-[1.15] tracking-[-0.01em]">Não consegui conferir a conta</h1>
          <p className="text-[15px] leading-normal text-[#566074]">Pode ser a internet. O painel continua fechado até a conferência dar certo.</p>
          <div className="flex flex-col gap-3">
            <button type="button" onClick={() => void sessao.revalidar()} className={CLASSE_DO_BOTAO}>Tentar de novo</button>
            <button type="button" onClick={() => void sessao.sair()} className={CLASSE_DO_BOTAO_SECUNDARIO}>Sair desta conta</button>
          </div>
        </CartaoDaEtapa>
      </QuadroDeEntrada>
    );
  } else if (sessao.tela === 'carregando') {
    conteudo = <TelaDeEspera />;
  } else if (sessao.tela === 'entrada') {
    conteudo = <Entrada />;
  } else if (sessao.tela === 'sem-acesso') {
    conteudo = <SemAcesso aoSair={() => void sessao.sair()} />;
  } else if (sessao.tela === 'primeira-vez') {
    conteudo = <PrimeiraVez aoAtivar={() => void sessao.revalidar()} aoSair={() => void sessao.sair()} />;
  } else if (sessao.tela === 'codigo') {
    conteudo = perdi ? (
      <PerdiCelular aoVoltar={() => setPerdi(false)} />
    ) : (
      <Codigo celulares={sessao.celulares} aoConfirmar={() => void sessao.revalidar()} aoVoltar={() => void sessao.sair()} aoPerdi={() => setPerdi(true)} />
    );
  } else {
    conteudo = <Painel expiraEm={sessao.expiraEm} aoSair={() => void sessao.sair()} aoMudarCelulares={() => void sessao.revalidar()} />;
  }

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        {/* O painel não troca de endereço; o roteador só existe porque PageHeader (compartilhado com o app) o exige. */}
        <MemoryRouter>{conteudo}</MemoryRouter>
        <Toaster />
        <Sonner />
      </TooltipProvider>
    </QueryClientProvider>
  );
}
