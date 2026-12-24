import AppLayout from '@/components/AppLayout';
import ConvitesDosClientes from '@/components/cartao/ConvitesDosClientes';
import TrocasDeBonus from '@/components/cartao/TrocasDeBonus';
import { TEXTO_SUAVE } from '@/components/cartao/Selos';
import { cn } from '@/lib/utils';

/** A tela da recepção: só as trocas de bônus que os clientes pediram. Quem não é da recepção usa a aba "Trocas e bônus" dos cartões. */
export default function PaginaDeTrocasDeBonus() {
  return (
    <AppLayout>
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6">
        <header className="flex flex-col gap-1.5">
          <h1 className="h-page">Trocas de bônus</h1>
          <p className={cn('m-0 max-w-[62ch] text-[15px] leading-normal', TEXTO_SUAVE)}>
            O que os clientes pediram com os bônus. Confira o código com o cliente, entregue o item e marque como entregue.
          </p>
        </header>
        <TrocasDeBonus />
        <section aria-label="Convites" className="flex flex-col gap-4">
          <h2 className="text-[19px] font-bold tracking-tight">Convites dos clientes</h2>
          <ConvitesDosClientes />
        </section>
      </div>
    </AppLayout>
  );
}
