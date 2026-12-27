import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, ChevronDown } from 'lucide-react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { tabela } from '@/lib/dosagem/db';
import { cn } from '@/lib/utils';
import { resumoCurto, tipoExame } from '@/lib/examesPresenciais';
import { dataCurta, lerRevisao } from '@/lib/examesHub';

interface ExameLiberadoInteiro {
  id: string;
  tipo: string;
  data_exame: string;
  dados: Record<string, unknown> | null;
  resumo: string | null;
  visivel_paciente: boolean;
  revisao: unknown;
}

/**
 * Exames presenciais que o profissional já tinha liberado inteiros ao cliente, antes da revisão por linha: o cliente continua lendo esses
 * como estão. O que passa pela revisão chega ao cliente só pelas linhas confirmadas (ver ExamesConfirmados). Só leitura: o profissional
 * registra e revisa exames no cartão "Exames e testes".
 */
export default function ExamesPresenciaisCard({ pacienteId, defaultAberto = false }: { pacienteId: string; defaultAberto?: boolean }) {
  const [aberto, setAberto] = useState(defaultAberto);

  const { data: exames = [] } = useQuery({
    queryKey: ['exames-presenciais', pacienteId],
    queryFn: async () => {
      const { data } = await tabela('exames_presenciais')
        .select('id, tipo, data_exame, dados, resumo, created_at, visivel_paciente, revisao')
        .eq('paciente_id', pacienteId)
        .order('data_exame', { ascending: false });
      return (data || []) as ExameLiberadoInteiro[];
    },
  });

  // Para o cliente o banco já entrega só estes; para o profissional que espia o portal, o filtro esconde o que o cliente não lê.
  const liberados = useMemo(() => exames.filter((e) => e.visivel_paciente && !lerRevisao(e.revisao)), [exames]);

  // Agrupa por tipo para leitura clara.
  const porTipo = useMemo(() => {
    const m = new Map<string, ExameLiberadoInteiro[]>();
    for (const e of liberados) {
      const arr = m.get(e.tipo) || [];
      arr.push(e);
      m.set(e.tipo, arr);
    }
    return [...m.entries()];
  }, [liberados]);

  if (liberados.length === 0) return null;

  return (
    <Card className="border-border/40 shadow-xs">
      <CardHeader className="pb-3">
        <button
          type="button"
          onClick={() => setAberto((a) => !a)}
          className="flex items-center gap-2 w-full text-left"
          title={aberto ? 'Fechar' : 'Abrir exames presenciais'}
        >
          <Activity className="icon-sm text-teal-600 shrink-0" />
          <span className="text-base font-semibold truncate">Exames presenciais</span>
          <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-teal-100 text-teal-700 text-[11px] font-bold shrink-0">
            {liberados.length}
          </span>
          <ChevronDown className={cn('icon-sm text-muted-foreground shrink-0 ml-auto transition-transform', aberto && 'rotate-180')} />
        </button>
        {!aberto && (
          <p className="text-[11px] text-muted-foreground mt-1.5">
            Bioimpedância, teste de pisada e outros exames liberados pelo seu profissional. Toque para ver {liberados.length}.
          </p>
        )}
      </CardHeader>

      {aberto && (
        <CardContent className="space-y-4 pt-0">
          <div className="space-y-3">
            {porTipo.map(([tipo, lista]) => (
              <div key={tipo} className="space-y-0.5">
                <span className="text-[10px] font-bold uppercase tracking-wide text-teal-700">
                  {tipoExame(tipo)?.nome || tipo}
                </span>
                <ul className="pl-1">
                  {lista.map((e) => (
                    <li key={e.id} className="py-1 border-b border-border/30 last:border-0" data-testid="exame-liberado-inteiro">
                      <p className="text-[13px] text-foreground">{resumoCurto(e.tipo, e.dados || {})}</p>
                      <p className="text-[10px] text-muted-foreground">{dataCurta(e.data_exame)}</p>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </CardContent>
      )}
    </Card>
  );
}
