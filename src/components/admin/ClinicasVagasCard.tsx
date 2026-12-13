import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { mensagemErroVagas } from '@/lib/clinica/vagas';

export interface ClinicaAdmin {
  id: string;
  nome: string;
  ativa: boolean;
  criada_em: string;
  vagas: number;
  em_uso: number;
  reservadas: number;
  plano_ativo: boolean;
  dono_nome: string | null;
  dono_email: string | null;
}

type Rpc = { rpc: (nome: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: Error | null }> };
const banco = () => supabase as unknown as Rpc;

function LinhaDaClinica({ clinica }: { clinica: ClinicaAdmin }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [texto, setTexto] = useState(String(clinica.vagas));
  const valor = Number(texto);
  const valido = /^\d+$/.test(texto.trim()) && valor >= 1 && valor <= 500;

  const salvar = useMutation({
    mutationFn: async () => {
      const { error } = await banco().rpc('admin_definir_vagas_clinica', { p_clinica_id: clinica.id, p_vagas: valor });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: 'Vagas atualizadas', description: `${clinica.nome}: ${valor} ${valor === 1 ? 'vaga' : 'vagas'} de profissional.` });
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
          {clinica.em_uso} em uso{clinica.reservadas > 0 ? ` · ${clinica.reservadas} em convite` : ''} · {clinica.vagas} contratadas
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Input
          aria-label={`Vagas contratadas de ${clinica.nome}`}
          inputMode="numeric"
          className="h-9 w-20"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <Button size="sm" onClick={() => salvar.mutate()} disabled={salvar.isPending || !valido || valor === clinica.vagas}>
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

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm"><Building2 className="h-4 w-4 text-primary" /> Clínicas e vagas de profissional</CardTitle>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Cada clínica nasce com 2 vagas (o administrador conta como uma). Quando o pagamento de vagas extras for confirmado, aumente aqui. O administrador da clínica não consegue alterar este número.
        </p>
      </CardHeader>
      <CardContent className="space-y-2">
        {isLoading && <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>}
        {error && <p className="text-xs text-destructive">Não foi possível carregar as clínicas.</p>}
        {data && data.length === 0 && <p className="text-xs text-muted-foreground">Nenhuma clínica criada ainda.</p>}
        {data?.map((c) => <LinhaDaClinica key={`${c.id}-${c.vagas}`} clinica={c} />)}
      </CardContent>
    </Card>
  );
}
