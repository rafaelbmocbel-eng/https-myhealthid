import { useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useIsMobile } from '@/hooks/use-mobile';
import { useCartaoDaEquipe } from '@/hooks/useCartaoDaEquipe';
import CartaoNoPerfil from '@/components/cartao/CartaoNoPerfil';
import { nomeCompleto } from '@/lib/clientesSumidos';
import { textoDaAtualizacao } from '@/lib/cartaoDaEquipe';

interface Props {
  /** Cliente cujo cartão está aberto; vazio = fechada. */
  pacienteId: string | null;
  nomeDoCliente?: string;
  aoFechar: () => void;
  /** Na própria página dos cartões o botão "Ver todos os cartões" não faz sentido. */
  comVerTodos?: boolean;
}

function Cabecalho({ pacienteId, nomeDoCliente }: { pacienteId: string; nomeDoCliente?: string }) {
  const { data, dataUpdatedAt, isFetching } = useCartaoDaEquipe(pacienteId);
  const nome = data ? nomeCompleto(data.paciente) : nomeDoCliente;
  const atualizacao = textoDaAtualizacao(dataUpdatedAt || undefined, isFetching);
  return (
    <SheetHeader className="border-b border-border bg-background py-4 pl-5 pr-14 text-left">
      <SheetTitle className="text-lg font-bold tracking-tight">Cartão de cuidado</SheetTitle>
      <SheetDescription>{[nome, atualizacao].filter(Boolean).join(' · ')}</SheetDescription>
    </SheetHeader>
  );
}

export default function GavetaDoCartao({ pacienteId, nomeDoCliente, aoFechar, comVerTodos = true }: Props) {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  // Durante a animação de fechar o cliente já foi limpo: guarda o último para o conteúdo não sumir antes da hora.
  const ultimo = useRef<string | null>(pacienteId);
  if (pacienteId) ultimo.current = pacienteId;
  const id = ultimo.current;

  return (
    <Sheet open={pacienteId !== null} onOpenChange={aberto => { if (!aberto) aoFechar(); }}>
      <SheetContent
        side={isMobile ? 'bottom' : 'right'}
        className={isMobile
          ? 'flex h-[92dvh] flex-col gap-0 rounded-t-[22px] bg-muted/30 p-0'
          : 'flex w-full flex-col gap-0 bg-muted/30 p-0 sm:max-w-[500px]'}
      >
        {id && <Cabecalho pacienteId={id} nomeDoCliente={nomeDoCliente} />}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {id && <CartaoNoPerfil pacienteId={id} />}
        </div>
        <div className="flex gap-2.5 border-t border-border bg-background px-5 py-3.5">
          {comVerTodos && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 flex-1 rounded-xl border-[1.5px] border-[#203760] text-sm font-semibold text-[#203760] dark:border-white/40 dark:text-white"
              onClick={() => { aoFechar(); navigate('/cartoes-dos-clientes'); }}
            >
              Ver todos os cartões
            </Button>
          )}
          <SheetClose asChild>
            <Button type="button" className={comVerTodos ? 'min-h-11 rounded-xl px-6 text-sm font-semibold' : 'min-h-11 flex-1 rounded-xl text-sm font-semibold'}>
              Fechar
            </Button>
          </SheetClose>
        </div>
      </SheetContent>
    </Sheet>
  );
}
