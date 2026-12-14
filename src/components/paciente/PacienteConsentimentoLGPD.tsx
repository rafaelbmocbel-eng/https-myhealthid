import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Shield, FileCheck, CheckCircle2, Loader2 } from 'lucide-react';
import { format, parseISO } from '@/lib/dateSafe';
import { ptBR } from 'date-fns/locale';
import { TERMO_LGPD_PADRAO, TERMO_LGPD_VERSAO } from '@/lib/lgpd/termo';

interface Props {
  pacienteId: string;
  terapeutaId: string;
}

export default function PacienteConsentimentoLGPD({ pacienteId, terapeutaId }: Props) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [aceito, setAceito] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const { data: termos = [], isLoading } = useQuery({
    queryKey: ['paciente-termos-lgpd', pacienteId],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('termos_consentimento')
        .select('*')
        .eq('paciente_id', pacienteId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data || [];
    },
    enabled: !!pacienteId,
  });

  // Um aceite de versão antiga não vale para o termo atual (que inclui o cuidado em equipe): pede o aceite de novo.
  const termoAtivo = termos.find((t: any) => t.aceito && t.versao === TERMO_LGPD_VERSAO);
  const aceiteAntigo = !termoAtivo ? termos.find((t: any) => t.aceito) : undefined;
  const termoPendente = termos.find((t: any) => !t.aceito && t.versao === TERMO_LGPD_VERSAO);

  const aceitarPendente = async (termoId: string) => {
    setSalvando(true);
    try {
      const { error } = await (supabase as any)
        .from('termos_consentimento')
        .update({ aceito: true, data_aceite: new Date().toISOString() })
        .eq('id', termoId);
      if (error) throw error;
      qc.invalidateQueries({ queryKey: ['paciente-termos-lgpd', pacienteId] });
      toast({ title: 'Consentimento registrado! ✅', description: 'Obrigado pelo seu aceite.' });
    } catch (err: any) {
      toast({ title: 'Erro', description: err.message, variant: 'destructive' });
    } finally {
      setSalvando(false);
    }
  };

  const criarEAceitar = async () => {
    setSalvando(true);
    try {
      const { error } = await (supabase as any).from('termos_consentimento').insert({
        paciente_id: pacienteId,
        terapeuta_id: terapeutaId,
        tipo: 'lgpd',
        versao: TERMO_LGPD_VERSAO,
        texto_termo: TERMO_LGPD_PADRAO,
        aceito: true,
        data_aceite: new Date().toISOString(),
      });
      if (error) throw error;
      qc.invalidateQueries({ queryKey: ['paciente-termos-lgpd', pacienteId] });
      toast({ title: 'Consentimento registrado! ✅' });
    } catch (err: any) {
      toast({ title: 'Erro', description: err.message, variant: 'destructive' });
    } finally {
      setSalvando(false);
    }
  };

  if (isLoading) return null;

  return (
    <Card className="border-primary/20">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm flex items-center gap-2">
          <Shield className="h-4 w-4 text-primary" />
          Consentimento LGPD
          {termoAtivo && (
            <Badge className="bg-emerald-100 dark:bg-emerald-900/25 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/40 text-[10px] gap-1 ml-auto">
              <CheckCircle2 className="h-3 w-3" /> Aceito
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {termoAtivo ? (
          <p className="text-xs text-muted-foreground">
            ✅ Você aceitou o termo em {format(parseISO(termoAtivo.data_aceite || termoAtivo.created_at), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })} (versão {termoAtivo.versao}).
          </p>
        ) : (
          <>
            {aceiteAntigo ? (
              <p className="text-xs text-muted-foreground">
                <strong className="text-foreground">O termo foi atualizado.</strong> Você aceitou a versão {aceiteAntigo.versao}; a nova
                versão inclui o cuidado em equipe, com profissionais de outras áreas que participem do seu atendimento. Leia e dê seu aval.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Leia atentamente o termo abaixo e dê seu aval para o tratamento dos seus dados pessoais.
              </p>
            )}
            <ScrollArea className="h-56 rounded-md border p-3 bg-muted/20">
              <pre className="text-xs whitespace-pre-wrap font-sans text-foreground/80 leading-relaxed">
                {termoPendente?.texto_termo || TERMO_LGPD_PADRAO}
              </pre>
            </ScrollArea>
            <div className="flex items-start gap-2">
              <Checkbox id="aceite-paciente" checked={aceito} onCheckedChange={(c) => setAceito(!!c)} />
              <label htmlFor="aceite-paciente" className="text-xs text-muted-foreground leading-tight cursor-pointer">
                Li, compreendi e <strong>concordo</strong> com os termos acima.
              </label>
            </div>
            <Button
              onClick={() => termoPendente ? aceitarPendente(termoPendente.id) : criarEAceitar()}
              disabled={!aceito || salvando}
              className="w-full gap-2"
            >
              {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileCheck className="h-4 w-4" />}
              Dar meu aval
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
