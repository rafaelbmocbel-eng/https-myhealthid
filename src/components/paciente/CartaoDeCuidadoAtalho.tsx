import { useNavigate } from 'react-router-dom';
import { ChevronRight, CalendarCheck } from 'lucide-react';
import { useCartaoCuidado } from '@/hooks/useCartaoCuidado';
import { useBonusDoCliente } from '@/hooks/useBonusDoCliente';
import { textoDoAtalhoDeBonus } from '@/lib/bonusDoCliente';
import { NOME_DA_CLASSIFICACAO, resumoParaAtalho } from '@/lib/cartaoCuidado';

/** Atalho do cartão de cuidado na Jornada: mostra o andamento do mês e abre a tela inteira. */
export default function CartaoDeCuidadoAtalho({ pacienteId }: { pacienteId: string }) {
  const navigate = useNavigate();
  const { data: cartao } = useCartaoCuidado(pacienteId);
  const { data: bonus } = useBonusDoCliente(pacienteId);
  const textoDoBonus = textoDoAtalhoDeBonus(bonus);

  const resumoDoCartao = cartao ? resumoParaAtalho(cartao) : 'Seus carimbos do mês e a sua classificação';
  const resumo = textoDoBonus ? `${resumoDoCartao} · ${textoDoBonus}` : resumoDoCartao;
  const classificacao = cartao && cartao.classificacao !== 'inicio' ? NOME_DA_CLASSIFICACAO[cartao.classificacao] : null;

  return (
    <button
      type="button"
      onClick={() => navigate('/paciente/cartao')}
      className="flex min-h-[44px] w-full items-center gap-3 rounded-xl border border-border/40 bg-card p-4 text-left transition-shadow hover:shadow-md active:scale-[0.99]"
    >
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E6EEF8] dark:bg-white/10">
        <CalendarCheck className="h-5 w-5 text-[#203760] dark:text-white" aria-hidden />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">Cartão de cuidado{classificacao ? ` · ${classificacao}` : ''}</div>
        <div className="text-[11px] text-muted-foreground">{resumo}</div>
      </div>
      <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />
    </button>
  );
}
