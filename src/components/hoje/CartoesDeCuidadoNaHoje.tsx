import { useNavigate } from 'react-router-dom';
import { Award, ChevronRight, Gift } from 'lucide-react';
import { useClinicaContext } from '@/hooks/useClinicaContext';
import { useTrocasPendentes } from '@/hooks/useBonusDaEquipe';

/** A recepção não vê o cartão dos clientes: o mesmo lugar abre só as trocas de bônus (mesma regra do menu). */
export default function CartoesDeCuidadoNaHoje() {
  const navigate = useNavigate();
  const { contexto } = useClinicaContext();
  const trocas = useTrocasPendentes();
  const recepcao = contexto?.papel === 'recepcao';

  const titulo = recepcao ? 'Trocas de bônus' : 'Cartões de cuidado';
  const subtitulo = recepcao ? 'Pedidos dos clientes para entregar' : 'Classificação, pontos e trocas de bônus';
  const Icone = recepcao ? Gift : Award;
  const aviso = trocas > 0
    ? `${trocas === 1 ? '1 troca de bônus' : `${trocas} trocas de bônus`} para entregar`
    : null;

  return (
    <button
      type="button"
      onClick={() => navigate(recepcao ? '/trocas-de-bonus' : '/cartoes-dos-clientes')}
      aria-label={aviso ? `${titulo}: ${aviso}` : titulo}
      className="flex w-full items-center gap-3 rounded-2xl bg-gradient-to-br from-[#203760] to-[#122443] px-4 py-3.5 text-left text-white shadow-md transition hover:shadow-lg active:scale-[0.99] sm:gap-4 sm:px-5"
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-white/12 text-[#F2C45A] sm:h-12 sm:w-12" aria-hidden>
        <Icone className="h-6 w-6" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#C9D4E8]">{recepcao ? 'Bônus' : 'Cartões'}</span>
        <span className="text-[17px] font-bold leading-tight">{titulo}</span>
        <span className="truncate text-xs text-[#C9D4E8]">{subtitulo}</span>
      </span>
      {trocas > 0 && (
        <span
          className="flex h-[26px] min-w-[26px] shrink-0 items-center justify-center rounded-full bg-[#F2C45A] px-1.5 text-[13px] font-extrabold tabular-nums text-[#3B2A00]"
          aria-hidden
        >
          {trocas > 99 ? '99+' : trocas}
        </span>
      )}
      <ChevronRight className="h-5 w-5 shrink-0 text-[#C9D4E8]" aria-hidden />
    </button>
  );
}
