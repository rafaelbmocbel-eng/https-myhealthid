import { useMemo } from 'react';
import { Loader2 } from 'lucide-react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { useExcluirAvaliacaoPostural } from '@/hooks/useExcluirAvaliacaoPostural';
import type { NotaProntuario } from '@/hooks/useNotasProntuario';
import { TEXTO_DO_ERRO_DA_EXCLUSAO, planejarExclusao, textoDaExclusao } from '@/lib/angular/excluirAvaliacao';
import { TIPO_NOTA_LAUDO } from '@/lib/angular/laudoPostural';

/**
 * O lixinho de um registro de avaliação postural por foto (uma posição ou o laudo) apaga a avaliação inteira: as notas de todas as
 * posições, o laudo e as fotos marcadas. Apagar só uma nota deixaria as fotos soltas na pasta do cliente. Só quem fez a avaliação pode
 * apagar; para as de outro profissional o aviso explica e nada é mexido.
 */
export default function ExcluirAvaliacaoDoRegistro({ pacienteId, sessaoId, notas, aoFechar }: {
  pacienteId: string; sessaoId: string; notas: readonly NotaProntuario[]; aoFechar: () => void;
}) {
  const { user } = useAuth();
  const { toast } = useToast();
  const { excluir, excluindo } = useExcluirAvaliacaoPostural(pacienteId);
  const planejado = useMemo(() => planejarExclusao({
    pacienteId, sessaoId, userId: user?.id,
    analises: notas.filter((n) => n.tipo === 'analise_angular'),
    laudos: notas.filter((n) => n.tipo === TIPO_NOTA_LAUDO),
  }), [notas, pacienteId, sessaoId, user?.id]);

  const confirmar = async () => {
    const r = await excluir(sessaoId);
    if ('erro' in r) toast({ title: 'Não consegui excluir', description: TEXTO_DO_ERRO_DA_EXCLUSAO[r.erro], variant: 'destructive' });
    else toast({ title: 'Avaliação excluída ✅' });
    aoFechar();
  };

  if ('erro' in planejado) {
    return (
      <AlertDialog open onOpenChange={(aberto) => { if (!aberto) aoFechar(); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Não dá para excluir esta avaliação</AlertDialogTitle>
            <AlertDialogDescription>{TEXTO_DO_ERRO_DA_EXCLUSAO[planejado.erro]}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Entendi</AlertDialogCancel></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  }

  const texto = textoDaExclusao(planejado.plano.resumo);
  return (
    <AlertDialog open onOpenChange={(aberto) => { if (!aberto && !excluindo) aoFechar(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{texto.titulo}</AlertDialogTitle>
          <AlertDialogDescription>
            Este registro faz parte de uma avaliação postural por foto: ela é excluída por inteira. {texto.texto}
            {texto.avisoDoLaudo ? ` ${texto.avisoDoLaudo}` : ''}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={excluindo}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            disabled={excluindo}
            onClick={(e) => { e.preventDefault(); void confirmar(); }}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            {excluindo ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Excluir avaliação
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
