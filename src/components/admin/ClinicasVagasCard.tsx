import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { cobrancaMensal, formatarReais, mensagemErroRegra, mensagemErroVagas } from '@/lib/clinica/vagas';

export interface ClinicaAdmin {
  id: string;
  nome: string;
  ativa: boolean;
  criada_em: string;
  vagas: number;
  incluidas: number;
  extras: number;
  em_uso: number;
  reservadas: number;
  plano_ativo: boolean;
  plano_nome: string | null;
  plano_preco: number | null;
  preco_extra: number | null;
  dono_nome: string | null;
  dono_email: string | null;
}

export interface PlanoDeClinica {
  id: string;
  nome: string;
  preco_mensal: number;
  profissionais_inclusos: number | null;
  preco_profissional_extra: number | null;
}

type Rpc = { rpc: (nome: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: Error | null }> };
const banco = () => supabase as unknown as Rpc;

const LIMITE_VAGAS = 500;
const LIMITE_VALOR = 100000;

/** "40" ou "40,5" ou "40.50" → número; qualquer outra coisa → null. */
function lerValor(texto: string): number | null {
  const t = texto.trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return n <= LIMITE_VALOR ? n : null;
}

function RegraDoPlano({ plano }: { plano: PlanoDeClinica }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [inclusos, setInclusos] = useState(plano.profissionais_inclusos === null ? '' : String(plano.profissionais_inclusos));
  const [extra, setExtra] = useState(plano.preco_profissional_extra === null ? '' : String(plano.preco_profissional_extra).replace('.', ','));
  const n = /^\d+$/.test(inclusos.trim()) ? Number(inclusos) : null;
  const v = lerValor(extra);
  const valido = n !== null && n >= 1 && n <= LIMITE_VAGAS && v !== null;
  const mudou = n !== plano.profissionais_inclusos || v !== plano.preco_profissional_extra;

  const salvar = useMutation({
    mutationFn: async () => {
      const { error } = await banco().rpc('admin_definir_regra_clinica', { p_plano_id: plano.id, p_inclusos: n, p_extra: v });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: 'Regra do plano atualizada', description: `${plano.nome}: até ${n} profissionais incluídos; cada profissional a mais ${formatarReais(v ?? 0)} por mês. Vale para clínicas novas.` });
      qc.invalidateQueries({ queryKey: ['admin-planos-clinica'] });
    },
    onError: (e: Error) => toast({ title: 'Não foi possível salvar a regra', description: mensagemErroRegra(e.message), variant: 'destructive' }),
  });

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border/50 p-3 sm:flex-row sm:items-end" data-testid="regra-plano-clinica">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">{plano.nome}</div>
        <div className="text-[11px] text-muted-foreground">Valor fixo da clínica: {formatarReais(plano.preco_mensal)} por mês</div>
      </div>
      <label className="text-[11px] text-muted-foreground">
        Profissionais incluídos
        <Input aria-label={`Profissionais incluídos no plano ${plano.nome}`} inputMode="numeric" className="mt-1 h-9 w-28" value={inclusos} onChange={(e) => setInclusos(e.target.value)} />
      </label>
      <label className="text-[11px] text-muted-foreground">
        Valor por profissional extra (R$/mês)
        <Input aria-label={`Valor do profissional extra no plano ${plano.nome}`} inputMode="decimal" className="mt-1 h-9 w-32" value={extra} onChange={(e) => setExtra(e.target.value)} />
      </label>
      <Button size="sm" onClick={() => salvar.mutate()} disabled={salvar.isPending || !valido || !mudou}>
        {salvar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Salvar regra'}
      </Button>
    </div>
  );
}

function LinhaDaClinica({ clinica }: { clinica: ClinicaAdmin }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [texto, setTexto] = useState(String(clinica.extras));
  const extras = Number(texto);
  const valido = /^\d+$/.test(texto.trim()) && extras >= 0 && clinica.incluidas + extras <= LIMITE_VAGAS;
  const totalNovo = clinica.incluidas + extras;
  const cobranca = cobrancaMensal({ plano_preco: clinica.plano_preco, extras: clinica.extras, preco_extra: clinica.preco_extra });

  const salvar = useMutation({
    mutationFn: async () => {
      const { error } = await banco().rpc('admin_definir_vagas_clinica', { p_clinica_id: clinica.id, p_vagas: totalNovo });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: 'Vagas atualizadas', description: `${clinica.nome}: ${totalNovo} ${totalNovo === 1 ? 'vaga' : 'vagas'} de profissional (${clinica.incluidas} incluídas + ${extras} ${extras === 1 ? 'extra' : 'extras'}).` });
      qc.invalidateQueries({ queryKey: ['admin-clinicas'] });
    },
    onError: (e: Error) => toast({ title: 'Não foi possível salvar as vagas', description: mensagemErroVagas(e.message), variant: 'destructive' }),
  });

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border/50 p-3 sm:flex-row sm:items-center" data-testid="linha-clinica">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-sm font-semibold">{clinica.nome}</span>
          <Badge variant={clinica.plano_ativo ? 'secondary' : 'destructive'} className="text-[10px]">
            {clinica.plano_ativo ? 'Plano em dia' : 'Plano fora do dia'}
          </Badge>
        </div>
        <div className="truncate text-[11px] text-muted-foreground">
          {clinica.dono_nome || 'Administrador'}{clinica.dono_email ? ` · ${clinica.dono_email}` : ''}
        </div>
        <div className="text-[11px] text-muted-foreground">
          {clinica.em_uso} em uso{clinica.reservadas > 0 ? ` · ${clinica.reservadas} em convite` : ''} · {clinica.vagas} contratadas ({clinica.incluidas} incluídas + {clinica.extras} {clinica.extras === 1 ? 'extra' : 'extras'})
        </div>
        {cobranca && <div className="text-[11px] font-medium" data-testid="cobranca-clinica">{cobranca}</div>}
      </div>
      <div className="flex items-center gap-2">
        <Input
          aria-label={`Vagas extras de ${clinica.nome}`}
          inputMode="numeric"
          className="h-9 w-20"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <Button size="sm" onClick={() => salvar.mutate()} disabled={salvar.isPending || !valido || extras === clinica.extras}>
          {salvar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Salvar vagas'}
        </Button>
      </div>
    </div>
  );
}

export default function ClinicasVagasCard() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-clinicas'],
    queryFn: async () => {
      const { data, error } = await banco().rpc('admin_clinicas');
      if (error) throw error;
      return (data as ClinicaAdmin[] | null) ?? [];
    },
  });
  const { data: planos } = useQuery({
    queryKey: ['admin-planos-clinica'],
    queryFn: async () => {
      const { data, error } = await banco().rpc('admin_planos_clinica');
      if (error) throw error;
      return (data as PlanoDeClinica[] | null) ?? [];
    },
  });

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm"><Building2 className="h-4 w-4 text-primary" /> Clínicas e vagas de profissional</CardTitle>
        <p className="mt-1 text-[11px] text-muted-foreground">
          A clínica paga o valor fixo do plano, que inclui um número de profissionais (o administrador conta como um). Cada profissional além disso é uma vaga extra, cobrada à parte. Depois que o pagamento do extra for confirmado, libere as vagas extras de cada clínica abaixo. O administrador da clínica não consegue alterar esses números.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {planos && planos.length > 0 && (
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Regra do plano</div>
            {planos.map((p) => <RegraDoPlano key={`${p.id}-${p.profissionais_inclusos}-${p.preco_profissional_extra}`} plano={p} />)}
            <p className="text-[11px] text-muted-foreground">A regra vale para clínicas criadas daqui para frente. As que já existem mantêm as vagas que contrataram. Enquanto não houver número definido, a clínica nova nasce com 2 vagas.</p>
          </div>
        )}
        <div className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Clínicas</div>
          {isLoading && <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>}
          {error && <p className="text-xs text-destructive">Não foi possível carregar as clínicas.</p>}
          {data && data.length === 0 && <p className="text-xs text-muted-foreground">Nenhuma clínica criada ainda.</p>}
          {data?.map((c) => <LinhaDaClinica key={`${c.id}-${c.vagas}`} clinica={c} />)}
        </div>
      </CardContent>
    </Card>
  );
}
