import { useState } from 'react';
import { Package } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { useMeuPacote, usePedirRenovacao } from '@/hooks/useCobranca';
import { SESSOES_PARA_AVISAR, type PacoteDoCliente } from '@/lib/cobranca';
import { format, parseISO } from '@/lib/dateSafe';
import { cn } from '@/lib/utils';

export function situacaoDoPacote(p: Pick<PacoteDoCliente, 'restantes' | 'vencido'>): 'vencido' | 'acabando' | 'em_dia' {
  if (p.vencido) return 'vencido';
  return p.restantes <= SESSOES_PARA_AVISAR ? 'acabando' : 'em_dia';
}

export function textoDasSessoes(p: Pick<PacoteDoCliente, 'restantes' | 'total'>): string {
  if (p.restantes === 1) return `Resta 1 sessão de ${p.total}`;
  return `${p.restantes} de ${p.total} sessões restantes`;
}

function textoDaValidade(p: PacoteDoCliente): string {
  const quando = p.valido_ate ? format(parseISO(p.valido_ate), 'dd/MM/yyyy') : '';
  const com = p.profissional ? ` Com ${p.profissional}.` : '';
  if (!quando) return com.trim();
  return `${p.vencido ? 'Venceu em' : 'Vale até'} ${quando}.${com}`;
}

const CHIP: Record<'vencido' | 'acabando', { rotulo: string; cor: string }> = {
  vencido: { rotulo: 'Vencido', cor: 'bg-destructive/10 text-destructive' },
  acabando: { rotulo: 'Acabando', cor: 'bg-warning/15 text-amber-900 dark:text-amber-200' },
};

/** Saldo do pacote de sessões no app do cliente. "Quero renovar" só avisa o profissional: nada é cobrado pelo app. */
export default function MeuPacoteCard({ pacienteId }: { pacienteId: string }) {
  const { data: pacote } = useMeuPacote(pacienteId);
  const pedir = usePedirRenovacao(pacienteId);
  const [resposta, setResposta] = useState<'avisado' | 'ja_avisou' | null>(null);

  if (!pacote) return null;
  const situacao = situacaoDoPacote(pacote);
  const usadas = Math.max(pacote.total - pacote.restantes, 0);
  const porcento = pacote.total > 0 ? Math.min(100, Math.round((usadas / pacote.total) * 100)) : 0;
  const podeRenovar = situacao !== 'em_dia';

  const renovar = async () => {
    try {
      const r = await pedir.mutateAsync();
      setResposta(r.avisado ? 'avisado' : 'ja_avisou');
    } catch {
      // O erro aparece na linha abaixo do botão; o cliente pode tocar de novo.
    }
  };

  return (
    <section aria-labelledby="meu-pacote-titulo" className="rounded-xl border border-border/40 bg-card p-4 flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E6EEF8] dark:bg-white/10">
          <Package className="h-5 w-5 text-[#203760] dark:text-white" aria-hidden />
        </div>
        <div className="min-w-0 flex-1 flex flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id="meu-pacote-titulo" className="text-sm font-semibold">Meu pacote de sessões</h3>
            {situacao !== 'em_dia' && (
              <span className={cn('inline-flex items-center min-h-6 px-2.5 rounded-full text-xs font-semibold', CHIP[situacao].cor)}>
                {CHIP[situacao].rotulo}
              </span>
            )}
          </div>
          <p className="text-base font-bold text-foreground">{textoDasSessoes(pacote)}</p>
        </div>
      </div>

      <Progress value={porcento} aria-label={`${usadas} de ${pacote.total} sessões usadas`} className="h-2" />

      <p className="text-xs text-muted-foreground">{textoDaValidade(pacote)}</p>

      {podeRenovar && (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-foreground">
            Quer continuar sem pausa? Avise seu profissional e ele combina a renovação com você.
          </p>
          {resposta === 'avisado' && (
            <p role="status" className="text-sm font-semibold text-primary">Pronto! Seu profissional foi avisado.</p>
          )}
          {resposta === 'ja_avisou' && (
            <p role="status" className="text-sm font-semibold text-primary">Você já avisou há pouco. Seu profissional vai falar com você.</p>
          )}
          {!resposta && (
            <Button type="button" className="min-h-11 self-start" onClick={renovar} disabled={pedir.isPending}>
              {pedir.isPending ? 'Avisando…' : 'Quero renovar'}
            </Button>
          )}
          {pedir.isError && !resposta && (
            <p role="alert" className="text-sm text-destructive">Não consegui avisar agora. Tente de novo.</p>
          )}
          <p className="text-xs text-muted-foreground">Isso só avisa o seu profissional. Nada é cobrado pelo app.</p>
        </div>
      )}
    </section>
  );
}
