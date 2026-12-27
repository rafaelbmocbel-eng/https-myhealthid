import { Archive, ArchiveRestore, Loader2, Lock } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useArquivarAvaliacaoPostural } from '@/hooks/useArquivarAvaliacaoPostural';
import { autoriaDaAvaliacao, type Avaliacao } from '@/lib/angular/avaliacoes';
import { TEXTO_DO_ERRO_DO_ARQUIVO, textoDoArquivo } from '@/lib/angular/arquivarAvaliacao';

/** O id da frase que explica a trava: quem a escreve é o botão "Excluir avaliação" da mesma avaliação, que vem logo depois. */
const idDoMotivo = (avaliacao: Avaliacao) => `motivo-${avaliacao.id}`;

/**
 * "Arquivar" tira a avaliação das listas, da comparação e da evolução sem apagar nada, e não pede confirmação porque dá para desfazer: o
 * aviso que aparece depois tem "Desfazer". Só quem fez a avaliação pode arquivar (regra do banco, a mesma da exclusão): para as de outro
 * profissional o botão fica travado, e a frase que explica o motivo é a do "Excluir avaliação" ao lado.
 */
export function ArquivarAvaliacao({ avaliacao, pacienteId }: { avaliacao: Avaliacao; pacienteId: string }) {
  const { user } = useAuth();
  const { arquivar, restaurar, ocupado } = useArquivarAvaliacaoPostural(pacienteId);
  const bloqueada = autoriaDaAvaliacao(avaliacao, user?.id) === 'outro';

  const desfazer = async () => {
    const r = await restaurar(avaliacao.id);
    if ('erro' in r) toast.error(TEXTO_DO_ERRO_DO_ARQUIVO.restaurar[r.erro]);
    else toast.success(textoDoArquivo(avaliacao, 'restaurar').titulo);
  };

  const clicar = async () => {
    const r = await arquivar(avaliacao.id);
    if ('erro' in r) {
      toast.error(TEXTO_DO_ERRO_DO_ARQUIVO.arquivar[r.erro]);
      return;
    }
    const texto = textoDoArquivo(avaliacao, 'arquivar');
    toast(texto.titulo, {
      ...(texto.descricao ? { description: texto.descricao } : {}),
      action: { label: 'Desfazer', onClick: () => { void desfazer(); } },
    });
  };

  if (bloqueada) {
    return (
      <Button type="button" variant="outline" size="sm" disabled className="h-9 gap-1.5" aria-describedby={idDoMotivo(avaliacao)}>
        <Lock className="h-3.5 w-3.5" /> Arquivar
      </Button>
    );
  }
  return (
    <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5" disabled={ocupado} onClick={() => { void clicar(); }}>
      {ocupado ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Archive className="h-3.5 w-3.5" />} Arquivar
    </Button>
  );
}

/** "Restaurar" devolve a avaliação arquivada às listas. Mesma regra de quem pode: só quem fez a avaliação. */
export function RestaurarAvaliacao({ avaliacao, pacienteId }: { avaliacao: Avaliacao; pacienteId: string }) {
  const { user } = useAuth();
  const { restaurar, ocupado } = useArquivarAvaliacaoPostural(pacienteId);
  const bloqueada = autoriaDaAvaliacao(avaliacao, user?.id) === 'outro';

  const clicar = async () => {
    const r = await restaurar(avaliacao.id);
    if ('erro' in r) toast.error(TEXTO_DO_ERRO_DO_ARQUIVO.restaurar[r.erro]);
    else toast.success(textoDoArquivo(avaliacao, 'restaurar').titulo);
  };

  if (bloqueada) {
    return (
      <Button type="button" variant="outline" size="sm" disabled className="h-9 gap-1.5" aria-describedby={idDoMotivo(avaliacao)}>
        <Lock className="h-3.5 w-3.5" /> Restaurar
      </Button>
    );
  }
  return (
    <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5" disabled={ocupado} onClick={() => { void clicar(); }}>
      {ocupado ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArchiveRestore className="h-3.5 w-3.5" />} Restaurar
    </Button>
  );
}
