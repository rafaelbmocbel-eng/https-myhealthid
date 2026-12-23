import { Link } from 'react-router-dom';
import { Sparkles, Clock, X } from 'lucide-react';
import { useState, useEffect } from 'react';
import { usePlanoAtivo } from '@/hooks/usePlanoAtivo';
import { Button } from '@/components/ui/button';
import { DIAS_PARA_RENOVAR } from '@/lib/assinatura/planoProfissional';

const DISMISS_KEY = 'mhid.trial-banner-dismissed-day';
const MEU_PLANO = '/configuracoes?secao=ia';
const DIA_EM_MS = 1000 * 60 * 60 * 24;

/**
 * Banner global do plano. Não bloqueia uso e pode ser fechado por dia (reaparece no dia seguinte).
 *  - teste grátis: dias restantes + "Assinar agora" (abre Meu plano);
 *  - plano pago perto de vencer ou vencido: "Renovar" (abre Meu plano).
 */
export default function TrialBanner() {
  const { data: plano } = usePlanoAtivo();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const today = new Date().toDateString();
    if (localStorage.getItem(DISMISS_KEY) === today) setDismissed(true);
  }, []);

  if (dismissed || !plano || !plano.data_fim) return null;

  const restanteEmMs = new Date(plano.data_fim).getTime() - Date.now();
  const diasRestantes = Math.max(0, Math.ceil(restanteEmMs / DIA_EM_MS));
  const emTeste = plano.status === 'trial';
  const pagoPertoDeVencer = plano.status === 'ativa' && diasRestantes <= DIAS_PARA_RENOVAR;
  if (!emTeste && !pagoPertoDeVencer) return null;

  const vencido = !emTeste && restanteEmMs <= 0;
  const urgente = vencido || diasRestantes <= 3;

  const handleDismiss = () => {
    localStorage.setItem(DISMISS_KEY, new Date().toDateString());
    setDismissed(true);
  };

  const quando = diasRestantes === 0
    ? 'expira hoje'
    : diasRestantes === 1
    ? '1 dia restante'
    : `${diasRestantes} dias restantes`;

  return (
    <div
      className={`relative flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-xs sm:text-sm ${
        urgente
          ? 'border-destructive/30 bg-destructive/5 text-destructive-foreground'
          : 'border-primary/20 bg-primary/5'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        {urgente ? (
          <Clock className="h-4 w-4 shrink-0 text-destructive" />
        ) : (
          <Sparkles className="h-4 w-4 shrink-0 text-primary" />
        )}
        <span className="truncate">
          <strong className="font-semibold">{emTeste ? 'Trial Profissional' : `Plano ${plano.plano_nome}`}</strong>{' '}
          <span className="text-muted-foreground">
            — {emTeste ? quando : vencido ? 'venceu, renove para não perder os recursos' : `vence em ${diasRestantes === 0 ? 'poucas horas' : diasRestantes === 1 ? '1 dia' : `${diasRestantes} dias`}`}
          </span>
        </span>
      </div>
      <div className="flex items-center gap-1">
        <Link to={MEU_PLANO}>
          <Button size="sm" variant={urgente ? 'destructive' : 'default'} className="h-7 px-3 text-xs">
            {emTeste ? 'Assinar agora' : 'Renovar'}
          </Button>
        </Link>
        <button
          onClick={handleDismiss}
          aria-label="Fechar"
          className="ml-1 inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-foreground/5"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
