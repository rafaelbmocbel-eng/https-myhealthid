import type { ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

export const CLASSE_DO_BOTAO =
  'flex h-12 w-full items-center justify-center gap-2 rounded-[10px] bg-[#203A60] text-base font-semibold text-white transition-colors hover:bg-[#131F36] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#F5A70A]';
export const CLASSE_DO_BOTAO_SECUNDARIO =
  'flex h-12 w-full items-center justify-center gap-2 rounded-[10px] border border-[#AEB8CB] bg-white text-base font-semibold text-[#203A60] transition-colors hover:bg-[#F4F6FA] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#F5A70A]';
export const CLASSE_DO_CAMPO =
  'h-12 w-full rounded-[10px] border border-[#AEB8CB] bg-white px-3.5 text-base text-[#141A26] placeholder:text-[#5E687B] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#F5A70A]';
export const CLASSE_DO_LINK =
  'text-sm font-semibold text-[#203A60] underline underline-offset-2 hover:text-[#131F36] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#F5A70A]';

/** Moldura das telas de entrada: faixa azul com a marca, e o cartão da etapa ao lado (em cima, no celular). */
export function QuadroDeEntrada({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-[#F4F6FA] font-sans text-[#141A26] lg:flex-row">
      <aside className="flex flex-none flex-col justify-between gap-8 bg-[#131F36] px-6 py-8 lg:w-[440px] lg:px-[52px] lg:py-14">
        <div className="flex items-center gap-3">
          <span className="text-[19px] font-bold text-white">My Health ID</span>
          <span className="rounded-full bg-[#F5A70A] px-2.5 py-1 text-xs font-bold uppercase tracking-[0.08em] text-[#131F36]">Dono</span>
        </div>
        <div className="flex flex-col gap-3.5">
          <p className="text-balance text-[30px] font-bold leading-[1.1] tracking-[-0.02em] text-white lg:text-[40px]">Painel do dono</p>
          <p className="max-w-[320px] text-[17px] leading-[1.55] text-[#C3CEE3]">Assinaturas, receitas e vencimentos do aplicativo.</p>
        </div>
        <p className="hidden max-w-[300px] text-sm leading-normal text-[#A9B6CF] lg:block">Área restrita. Este endereço é só para o dono do aplicativo.</p>
      </aside>
      <main className="flex flex-1 items-start justify-center p-4 lg:items-center lg:p-8">{children}</main>
    </div>
  );
}

export function CartaoDaEtapa({ children, largura = 'max-w-[420px]' }: { children: ReactNode; largura?: string }) {
  return (
    <div className={`flex w-full ${largura} flex-col gap-6 rounded-2xl border border-[#D9DEE8] bg-white p-6 sm:p-9`}>{children}</div>
  );
}

export function EtapaChip({ etapa, rotulo }: { etapa: 1 | 2; rotulo?: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex gap-1" aria-hidden="true">
        <span className="h-1 w-7 rounded-sm bg-[#203A60]" />
        <span className={`h-1 w-7 rounded-sm ${etapa === 2 ? 'bg-[#203A60]' : 'bg-[#D9DEE8]'}`} />
      </div>
      <span className="text-[13px] font-semibold text-[#566074]">{rotulo ?? `Etapa ${etapa} de 2`}</span>
    </div>
  );
}

export function TelaDeEspera() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#131F36] text-white" role="status" aria-label="Carregando o painel">
      <Loader2 className="h-6 w-6 animate-spin" />
    </div>
  );
}

export function MensagemDeErro({ texto }: { texto: string | null }) {
  if (!texto) return null;
  return (
    <p role="alert" className="rounded-[10px] border border-[#EDB4AB] bg-[#FDF1EF] px-3.5 py-2.5 text-sm font-medium text-[#6B1A10]">
      {texto}
    </p>
  );
}
