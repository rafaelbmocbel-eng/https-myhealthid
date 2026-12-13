import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Users, Loader2, Sparkles, Save, RefreshCw, ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { format, parseISO } from '@/lib/dateSafe';
import { ptBR } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import type { NotaProntuario } from '@/hooks/useNotasProntuario';

export interface FonteVisao { notaId: string; area: string }

export interface VisaoEquipe {
  resumo_integrado?: string;
  problemas_em_comum?: Array<{ problema: string; areas?: string[] }>;
  achados_exclusivos?: Array<{ area: string; achado: string }>;
  conflitos?: Array<{ descricao: string; areas?: string[]; sugestao?: string }>;
  prioridades?: Array<{ prioridade: string; area_responsavel?: string; justificativa?: string }>;
  alertas?: string[];
  areas_a_considerar?: Array<{ area: string; motivo: string }>;
}

const areas = (a?: string[]) => (a?.length ? ` (${a.join(', ')})` : '');

/** Texto da nota no prontuário: é o que o profissional revisa e edita antes de salvar. */
export function textoDaVisao(v: VisaoEquipe, fontes: FonteVisao[]): string {
  const partes: string[] = [];
  partes.push(`👥 VISÃO DA EQUIPE — a partir de: ${[...new Set(fontes.map((f) => f.area))].join(', ')}`);
  if (v.resumo_integrado) partes.push(`\n📋 RESUMO INTEGRADO\n${v.resumo_integrado}`);
  if (v.alertas?.length) partes.push(`\n⚠️ ALERTAS PARA A EQUIPE\n${v.alertas.map((a) => `• ${a}`).join('\n')}`);
  if (v.prioridades?.length) {
    partes.push(`\n🎯 PRIORIDADES\n${v.prioridades.map((p, i) => `${i + 1}. ${p.prioridade}${p.area_responsavel ? ` — conduz: ${p.area_responsavel}` : ''}${p.justificativa ? `\n   ${p.justificativa}` : ''}`).join('\n')}`);
  }
  if (v.problemas_em_comum?.length) {
    partes.push(`\n🔗 PROBLEMAS EM COMUM\n${v.problemas_em_comum.map((p) => `• ${p.problema}${areas(p.areas)}`).join('\n')}`);
  }
  if (v.achados_exclusivos?.length) {
    partes.push(`\n🔎 O QUE SÓ UMA ÁREA VIU\n${v.achados_exclusivos.map((a) => `• ${a.area}: ${a.achado}`).join('\n')}`);
  }
  if (v.conflitos?.length) {
    partes.push(`\n⚖️ CONFLITOS ENTRE CONDUTAS\n${v.conflitos.map((c) => `• ${c.descricao}${areas(c.areas)}${c.sugestao ? `\n   Sugestão: ${c.sugestao}` : ''}`).join('\n')}`);
  }
  if (v.areas_a_considerar?.length) {
    partes.push(`\n➕ ÁREAS A CONSIDERAR (sugestão para a equipe decidir)\n${v.areas_a_considerar.map((a) => `• ${a.area}: ${a.motivo}`).join('\n')}`);
  }
  return partes.join('\n');
}

interface Props {
  pacienteId: string;
  /** A avaliação atual de cada área, já com o rótulo da área. */
  fontes: Array<{ nota: NotaProntuario; area: string }>;
  /** A visão da equipe mais recente já salva, se houver. */
  ultima: NotaProntuario | null;
}

export default function VisaoEquipeCard({ pacienteId, fontes, ultima }: Props) {
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [gerando, setGerando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [rascunho, setRascunho] = useState<{ texto: string; visao: VisaoEquipe; fontes: FonteVisao[] } | null>(null);
  const [aberta, setAberta] = useState(false);

  const areasDistintas = new Set(fontes.map((f) => f.area)).size;
  const usadas = new Set(((ultima?.dados_extras as { fontes?: FonteVisao[] } | null)?.fontes ?? []).map((f) => f.notaId));
  const desatualizada = !!ultima && fontes.some((f) => !usadas.has(f.nota.id));

  const gerar = async () => {
    setGerando(true);
    try {
      const { data, error } = await supabase.functions.invoke('visao-equipe', {
        body: { pacienteId, fontes: fontes.map((f) => ({ notaId: f.nota.id, area: f.area })) },
      });
      if (error || !data?.visao) throw new Error(data?.error || error?.message || 'Sem resposta');
      setRascunho({ texto: textoDaVisao(data.visao, data.fontes), visao: data.visao, fontes: data.fontes });
    } catch (err) {
      toast({ title: 'Não consegui gerar a visão da equipe', description: err instanceof Error ? err.message : 'Tente de novo.', variant: 'destructive' });
    } finally {
      setGerando(false);
    }
  };

  const salvar = async () => {
    if (!rascunho || !user) return;
    setSalvando(true);
    try {
      const { error } = await supabase.from('notas_prontuario').insert({
        paciente_id: pacienteId,
        terapeuta_id: user.id,
        tipo: 'visao_equipe',
        titulo: `Visão da equipe — ${new Date().toLocaleDateString('pt-BR')}`,
        descricao: rascunho.texto,
        dados_extras: JSON.parse(JSON.stringify({ estrutura: rascunho.visao, fontes: rascunho.fontes })),
      });
      if (error) throw error;
      qc.invalidateQueries({ queryKey: ['notas-prontuario'] });
      qc.invalidateQueries({ queryKey: ['timeline_completa', pacienteId] });
      setRascunho(null);
      setAberta(true);
      toast({ title: '✅ Visão da equipe salva no prontuário' });
    } catch (err) {
      toast({ title: 'Erro ao salvar', description: err instanceof Error ? err.message : 'Tente de novo.', variant: 'destructive' });
    } finally {
      setSalvando(false);
    }
  };

  if (fontes.length === 0) return null;

  return (
    <section aria-label="Visão da equipe">
      <div className="flex items-center gap-2 mb-2">
        <Users className="h-4 w-4 text-primary" />
        <h3 className="text-sm font-black">Visão da equipe</h3>
      </div>
      <div className="rounded-2xl border border-primary/20 bg-primary/[0.03] p-3.5 space-y-2">
        {ultima ? (
          <>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[13px] font-bold leading-tight truncate">{ultima.titulo}</p>
                <p className="text-[10px] text-muted-foreground">
                  {format(parseISO(ultima.created_at), "dd 'de' MMMM, yyyy 'às' HH:mm", { locale: ptBR })}
                </p>
              </div>
            </div>
            {desatualizada && (
              <p className="text-[11px] rounded-lg bg-amber-500/10 text-amber-800 dark:text-amber-200 px-2 py-1">
                Há avaliação nova desde esta visão. Gere de novo para incluir.
              </p>
            )}
            <pre className={cn('whitespace-pre-wrap break-words text-[11px] text-foreground/75 leading-relaxed font-sans', !aberta && 'line-clamp-4')}>
              {ultima.descricao}
            </pre>
            <button
              className="text-[11px] font-semibold text-primary flex items-center gap-1 hover:underline"
              onClick={() => setAberta((v) => !v)}
            >
              {aberta ? <><ChevronUp className="h-3 w-3" /> Ver menos</> : <><ChevronDown className="h-3 w-3" /> Ver mais</>}
            </button>
          </>
        ) : (
          <p className="text-[12px] text-muted-foreground">
            Junta a avaliação atual de cada área num resumo único: problemas em comum, o que só uma área viu, conflitos entre condutas e prioridades. A IA monta o rascunho e você revisa antes de salvar.
          </p>
        )}
        {areasDistintas < 2 && (
          <p className="text-[11px] text-muted-foreground italic">
            Só uma área avaliou este cliente até agora. A visão fica mais útil quando outras áreas avaliarem.
          </p>
        )}
        <Button size="sm" variant={ultima ? 'outline' : 'default'} className="h-8 text-xs gap-1.5" onClick={gerar} disabled={gerando}>
          {gerando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : ultima ? <RefreshCw className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
          {gerando ? 'Juntando as avaliações...' : ultima ? 'Gerar de novo' : 'Gerar visão da equipe'}
        </Button>
      </div>

      <Dialog open={!!rascunho} onOpenChange={(o) => { if (!o) setRascunho(null); }}>
        <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>Revisar visão da equipe</DialogTitle>
            <DialogDescription>Rascunho da IA a partir das avaliações atuais. Corrija o que precisar antes de salvar no prontuário.</DialogDescription>
          </DialogHeader>
          <Textarea
            value={rascunho?.texto ?? ''}
            onChange={(e) => setRascunho((r) => (r ? { ...r, texto: e.target.value } : r))}
            className="flex-1 min-h-[50vh] text-xs font-sans"
          />
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setRascunho(null)}>Descartar</Button>
            <Button onClick={salvar} disabled={salvando || !rascunho?.texto.trim()} className="gap-1.5">
              {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Salvar no prontuário
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
