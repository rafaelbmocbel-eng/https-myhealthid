import { useQuery } from '@tanstack/react-query';
import { format, startOfDay, subDays, addDays } from 'date-fns';
import { Loader2, ShieldCheck, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { mensagemDeErro } from '@/lib/clinica/agendaClinica';
import type { AlvoDaVenda } from './VendaRapidaDialog';

export interface AtendidoSemVenda {
  agendamento_id: string;
  data_inicio: string;
  status: string;
  terapeuta_id: string;
  profissional_nome: string | null;
  paciente_id: string | null;
  cliente_nome: string | null;
  tipo_atendimento: string | null;
}

type Rpc = (nome: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;

/**
 * Só para o administrador: atendimentos dos últimos 30 dias que aconteceram sem venda e sem pacote. É a trava principal
 * contra venda por fora — a agenda mostra que o cliente foi atendido; se não entrou dinheiro, aparece aqui.
 */
export default function AtendidosSemVenda({ onReceber }: { onReceber: (alvo: AlvoDaVenda) => void }) {
  const { data = [], isLoading, error } = useQuery({
    queryKey: ['clinica-atendidos-sem-venda'],
    queryFn: async () => {
      const hoje = startOfDay(new Date());
      const { data: linhas, error: e } = await (supabase as unknown as { rpc: Rpc }).rpc('clinica_atendidos_sem_venda', {
        p_inicio: subDays(hoje, 30).toISOString(),
        p_fim: addDays(hoje, 1).toISOString(),
      });
      if (e) throw new Error(e.message);
      return (linhas as AtendidoSemVenda[]) ?? [];
    },
  });

  if (isLoading) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  if (error) return <p className="text-sm text-destructive">{mensagemDeErro(error)}</p>;

  return (
    <section aria-label="Atendidos sem venda" className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Últimos 30 dias: atendimentos concluídos (ou confirmados que já passaram) sem venda registrada e sem pacote. Registre a venda ou confira com o profissional.
      </p>
      {data.length === 0 ? (
        <div className="text-center py-8 text-sm text-muted-foreground">
          <ShieldCheck className="h-8 w-8 mx-auto mb-2 text-emerald-600" />
          Todo atendimento dos últimos 30 dias tem venda ou pacote.
        </div>
      ) : (
        <>
          <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
            <AlertTriangle className="h-3.5 w-3.5" /> {data.length} atendimento(s) sem venda
          </p>
          <div className="space-y-2">
            {data.map((a) => (
              <div key={a.agendamento_id} className="rounded-xl border bg-card p-3 text-xs flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold truncate">{a.cliente_nome || 'Sem nome'}</p>
                  <p className="text-muted-foreground truncate">
                    {format(new Date(a.data_inicio), 'dd/MM HH:mm')} · {a.profissional_nome || 'Profissional'}
                  </p>
                </div>
                <Button size="sm" variant="outline" className="h-7 text-[11px] shrink-0"
                  onClick={() => onReceber({
                    terapeutaId: a.terapeuta_id,
                    profissionalNome: a.profissional_nome || 'Profissional',
                    pacienteId: a.paciente_id,
                    clienteNome: a.cliente_nome || 'Sem nome',
                    agendamentoId: a.agendamento_id,
                    servicoSugerido: 'Atendimento',
                  })}>
                  Registrar venda
                </Button>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
