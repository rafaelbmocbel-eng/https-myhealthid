import { CartaoDaEtapa, CLASSE_DO_LINK, QuadroDeEntrada } from '@/admin/Quadro';
import CadastroDeCelular from '@/admin/CadastroDeCelular';

export default function PrimeiraVez({ aoAtivar, aoSair }: { aoAtivar: () => void; aoSair: () => void }) {
  return (
    <QuadroDeEntrada>
      <CartaoDaEtapa largura="max-w-[560px]">
        <div className="flex flex-col gap-2.5">
          <span className="w-fit rounded-full bg-[#EEF2F9] px-2.5 py-1 text-xs font-bold uppercase tracking-[0.08em] text-[#203A60]">Só na primeira vez</span>
          <h1 className="text-[28px] font-bold leading-[1.15] tracking-[-0.01em]">Cadastre o seu celular</h1>
          <p className="text-[15px] leading-normal text-[#566074]">É o segundo cadeado do painel. Depois disso, toda entrada pede um código do celular.</p>
        </div>
        <CadastroDeCelular aoAtivar={aoAtivar} />
        <div className="rounded-xl border border-[#EBCB78] bg-[#FFF8E5] p-4 text-sm leading-normal text-[#4A3500]">
          <b>Cadastre também um segundo celular.</b>
          <span className="mt-0.5 block">Depois de entrar, vá em Segurança e adicione outro aparelho. Se você perder o primeiro, o segundo entra no lugar.</span>
        </div>
        <button type="button" onClick={aoSair} className={`${CLASSE_DO_LINK} self-start`}>Sair desta conta</button>
      </CartaoDaEtapa>
    </QuadroDeEntrada>
  );
}
