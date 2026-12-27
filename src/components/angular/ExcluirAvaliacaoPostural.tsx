import { useState } from 'react';
import { Loader2, Lock, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useExcluirAvaliacaoPostural } from '@/hooks/useExcluirAvaliacaoPostural';
import { autoriaDaAvaliacao, type Avaliacao } from '@/lib/angular/avaliacoes';
import { MOTIVO_DE_NAO_EXCLUIR, TEXTO_DO_ERRO_DA_EXCLUSAO, resumoParaExcluir, textoDaExclusao } from '@/lib/angular/excluirAvaliacao';

/**
 * "Excluir avaliação" com a confirmação logo abaixo do botão. Apaga as medidas das posições, as fotos marcadas e o laudo da avaliação, sem
 * volta. Só quem fez a avaliação pode excluir (regra do banco): para as de outro profissional o botão fica travado e diz por quê.
 */
export function ExcluirAvaliacao({ avaliacao, pacienteId, motivoDaTrava = MOTIVO_DE_NAO_EXCLUIR }: {
  avaliacao: Avaliacao; pacienteId: string;
  /** A frase da trava. Quando o "Arquivar" ou o "Restaurar" também está travado ao lado, a frase diz a regra dos dois. */
  motivoDaTrava?: string;
}) {
  const { user } = useAuth();
  const { excluir, excluindo } = useExcluirAvaliacaoPostural(pacienteId);
  const [confirmando, setConfirmando] = useState(false);
  const bloqueada = autoriaDaAvaliacao(avaliacao, user?.id) === 'outro';
  const texto = textoDaExclusao(resumoParaExcluir(avaliacao));

  const confirmar = async () => {
    const r = await excluir(avaliacao.id);
    if ('erro' in r) {
      toast.error(TEXTO_DO_ERRO_DA_EXCLUSAO[r.erro]);
      // Falha de rede ou de apagar as fotos: a confirmação fica aberta para tentar de novo. Nos outros casos não há o que repetir.
      if (r.erro !== 'fotos_nao_removidas' && r.erro !== 'falhou') setConfirmando(false);
      return;
    }
    toast.success('Avaliação excluída');
    setConfirmando(false);
  };

  if (bloqueada) {
    return (
      <div className="space-y-1">
        <Button type="button" variant="outline" size="sm" disabled className="h-9 gap-1.5" aria-describedby={`motivo-${avaliacao.id}`}>
          <Lock className="h-3.5 w-3.5" /> Excluir avaliação
        </Button>
        <p id={`motivo-${avaliacao.id}`} className="text-[11px] text-muted-foreground">{motivoDaTrava}</p>
      </div>
    );
  }
  if (!confirmando) {
    return (
      <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5 border-destructive/40 text-destructive hover:text-destructive" onClick={() => setConfirmando(true)}>
        <Trash2 className="h-3.5 w-3.5" /> Excluir avaliação
      </Button>
    );
  }
  return (
    <div role="alert" className="w-full space-y-2 rounded-xl border border-destructive/40 bg-destructive/5 p-3" data-testid="confirmar-exclusao-avaliacao">
      <p className="text-sm font-semibold">{texto.titulo}</p>
      <p className="text-xs text-foreground/80">{texto.texto}</p>
      {texto.avisoDoLaudo && <p className="text-xs font-medium text-destructive">{texto.avisoDoLaudo}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="destructive" size="sm" className="h-9 gap-1.5" disabled={excluindo} onClick={() => { void confirmar(); }}>
          {excluindo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />} Excluir avaliação
        </Button>
        <Button type="button" variant="outline" size="sm" className="h-9" disabled={excluindo} onClick={() => setConfirmando(false)}>Cancelar</Button>
      </div>
    </div>
  );
}
