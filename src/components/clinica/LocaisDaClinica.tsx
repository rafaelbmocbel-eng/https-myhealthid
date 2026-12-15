import { useState } from 'react';
import { LayoutGrid, Loader2, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { useGerirLocais, useLocaisDaClinica } from '@/hooks/useLocaisDaClinica';
import type { EquipeClinica } from '@/hooks/useMinhaClinica';
import { locaisDoMembro } from '@/lib/clinica/locais';
import { cn } from '@/lib/utils';

/**
 * Setores da clínica (no banco, "locais"): as divisões dentro do endereço único, como musculação, pilates e hidroterapia. A equipe
 * toda vê a lista; só o administrador cadastra, desativa, apaga e diz em quais setores cada profissional atende (a regra de verdade está no banco; aqui só não mostramos o que o login não pode fazer).
 */
export function LocaisDaClinica({ equipe, meuUserId }: { equipe: EquipeClinica; meuUserId: string | undefined }) {
  const { toast } = useToast();
  const clinicaId = equipe.clinica.id;
  const souAdministrador = equipe.clinica.sou_dono;
  const { data, isLoading, isError } = useLocaisDaClinica(clinicaId);
  const { criar, mudar, apagar, alternarVinculo } = useGerirLocais(clinicaId);
  const [nome, setNome] = useState('');

  const locais = data?.locais ?? [];
  const vinculos = data?.vinculos ?? [];
  const ativos = locais.filter((l) => l.ativo);

  const avisarErro = (titulo: string) => (e: Error) => toast({ title: titulo, description: e.message, variant: 'destructive' });

  const adicionar = () => {
    criar.mutate({ nome }, {
      onSuccess: () => { setNome(''); toast({ title: 'Setor adicionado' }); },
      onError: avisarErro('Não foi possível adicionar o setor'),
    });
  };

  return (
    <>
      <Card className="p-4 space-y-3" data-testid="locais-da-clinica">
        <h2 className="text-sm font-bold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
          <LayoutGrid className="h-4 w-4" /> Setores da clínica
        </h2>

        {isLoading && <div className="flex justify-center py-3"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>}
        {isError && <p className="text-sm text-destructive">Não consegui carregar os setores agora. Tente de novo em instantes.</p>}
        {!isLoading && !isError && locais.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {souAdministrador
              ? 'Nenhum setor cadastrado ainda. Divida o espaço da clínica abaixo (por exemplo, musculação, pilates, hidroterapia, consultórios, nutrição); depois você diz em quais setores cada profissional atende.'
              : 'O administrador ainda não cadastrou os setores da clínica.'}
          </p>
        )}

        {locais.map((l) => (
          <div key={l.id} className="flex items-center gap-2 py-1.5 border-b border-border/40 last:border-0">
            <div className="flex-1 min-w-0">
              <div className={cn('text-sm font-medium truncate', !l.ativo && 'text-muted-foreground line-through')}>{l.nome}</div>
            </div>
            {!l.ativo && <Badge variant="outline" className="text-[10px]">Desativado</Badge>}
            {souAdministrador && (
              <>
                <Button
                  size="sm" variant="outline" className="h-9"
                  disabled={mudar.isPending}
                  aria-label={l.ativo ? `Desativar ${l.nome}` : `Reativar ${l.nome}`}
                  onClick={() => mudar.mutate({ id: l.id, ativo: !l.ativo }, { onError: avisarErro('Não foi possível mudar o setor') })}
                >
                  {l.ativo ? 'Desativar' : 'Reativar'}
                </Button>
                <Button
                  size="icon" variant="ghost" className="h-9 w-9"
                  disabled={apagar.isPending}
                  aria-label={`Apagar ${l.nome}`}
                  onClick={() => {
                    if (confirm(`Apagar o setor ${l.nome}? Os agendamentos dele continuam, só ficam sem setor.`)) {
                      apagar.mutate(l.id, { onError: avisarErro('Não foi possível apagar o setor') });
                    }
                  }}
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </>
            )}
          </div>
        ))}

        {souAdministrador && (
          <div className="space-y-2 pt-1">
            <div className="flex flex-col sm:flex-row gap-2">
              <Input placeholder="Nome do setor (ex.: Pilates)" aria-label="Nome do novo setor" value={nome} maxLength={80} onChange={(e) => setNome(e.target.value)} className="flex-1" />
              <Button className="gap-1.5" onClick={adicionar} disabled={criar.isPending || !nome.trim()}>
                {criar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Adicionar setor
              </Button>
            </div>
          </div>
        )}
      </Card>

      {souAdministrador && ativos.length > 0 && (
        <Card className="p-4 space-y-3" data-testid="locais-por-profissional">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">Em que setor cada um atende</h2>
            <p className="text-[11px] text-muted-foreground mt-1">
              Toque nos setores em que o profissional atende. Ao agendar, ele escolhe entre esses. Quem não tem nenhum marcado pode escolher qualquer setor ativo.
            </p>
          </div>
          {equipe.membros.filter((m) => m.papel !== 'recepcao').map((m) => {
            const meus = new Set(locaisDoMembro(vinculos, m.id));
            const rotulo = m.nome || m.email || 'Profissional';
            return (
              <div key={m.id} className="space-y-1.5">
                <div className="text-sm font-medium">{m.user_id === meuUserId ? `${rotulo} (você)` : rotulo}</div>
                <div className="flex flex-wrap gap-1.5">
                  {ativos.map((l) => {
                    const ligado = meus.has(l.id);
                    return (
                      <button
                        key={l.id} type="button" aria-pressed={ligado}
                        aria-label={`${rotulo} atende em ${l.nome}`}
                        disabled={alternarVinculo.isPending}
                        onClick={() => alternarVinculo.mutate({ membroId: m.id, localId: l.id, ligar: !ligado }, { onError: avisarErro('Não foi possível mudar o setor do profissional') })}
                        className={cn(
                          'h-10 px-3 rounded-lg border text-xs font-medium transition-all',
                          ligado ? 'border-primary bg-primary/10 text-primary ring-1 ring-primary/30' : 'bg-card border-border text-muted-foreground hover:bg-accent/30',
                        )}
                      >
                        {l.nome}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </Card>
      )}
    </>
  );
}
