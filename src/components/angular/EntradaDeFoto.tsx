import type { ChangeEvent, ReactNode } from 'react';
import { Camera, ImagePlus, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { ACEITAR_IMAGEM, OPCOES_DO_AVISO, lerArquivoEscolhido, mensagemDaRecusa, mensagemDeVariosArquivos } from '@/lib/angular/arquivoDeImagem';

/**
 * Botão "escolher da galeria": um rótulo com cara de botão que embrulha o campo de arquivo (sem `capture`, `accept="image/*"`).
 * Tocar no rótulo abre o seletor pelo próprio navegador, sem código no meio. O arquivo passa por `lerArquivoEscolhido` (tipo, tamanho,
 * cópia na memória) e só depois o campo é zerado, para a mesma foto poder ser escolhida de novo. Recusas viram aviso com a causa.
 */
export function EscolherDaGaleria({ rotuloAria, title, comCamera = false, aoEscolher, aoLer, desabilitado = false, variant = 'outline', className, children }: {
  /** Nome para leitor de tela: precisa começar com o texto visível do botão. */
  rotuloAria: string;
  /** Dica ao passar o mouse (botão só com ícone). */
  title?: string;
  /** A tela tem o botão "Tirar a foto": as frases de recusa podem sugeri-lo. */
  comCamera?: boolean;
  /** Recebe só arquivos já conferidos e copiados. */
  aoEscolher: (arquivo: File) => void;
  /** Avisa quando a cópia do arquivo começa (`true`) e quando termina, com sucesso ou não (`false`): foto de nuvem pode demorar para ser lida. */
  aoLer?: (lendo: boolean) => void;
  desabilitado?: boolean;
  variant?: 'default' | 'outline' | 'ghost';
  className?: string;
  children: ReactNode;
}) {
  const aoMudar = (e: ChangeEvent<HTMLInputElement>) => {
    const campo = e.currentTarget;
    const lista = campo.files ? Array.from(campo.files) : [];
    const vaiLer = lista.length > 0;
    if (vaiLer) aoLer?.(true);
    lerArquivoEscolhido(lista, { comCamera }).then((r) => {
      campo.value = '';
      if (vaiLer) aoLer?.(false);
      if (r.tipo === 'nenhum') return;
      if (r.tipo === 'recusado') { toast.error(r.mensagem, OPCOES_DO_AVISO); return; }
      if (r.ignorados > 0) toast.info(mensagemDeVariosArquivos(r.ignorados + 1), OPCOES_DO_AVISO);
      aoEscolher(r.arquivo);
    }, () => {
      campo.value = '';
      if (vaiLer) aoLer?.(false);
      toast.error(mensagemDaRecusa('nao_consegui_ler'), OPCOES_DO_AVISO);
    });
  };

  return (
    <label
      title={title}
      aria-disabled={desabilitado || undefined}
      className={cn(
        buttonVariants({ variant }), 'h-auto min-h-11 min-w-11 cursor-pointer whitespace-normal py-2 leading-tight focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2',
        desabilitado && 'pointer-events-none opacity-50', className,
      )}
    >
      {children}
      <input type="file" accept={ACEITAR_IMAGEM} className="sr-only" aria-label={rotuloAria} disabled={desabilitado} onChange={aoMudar} />
    </label>
  );
}

/**
 * As duas ações de uma foto, sempre visíveis e separadas: "Escolher da galeria" e "Tirar a foto" (a câmera do app).
 * Os dois têm pelo menos 44 px de altura. Enquanto a foto é lida e preparada, os dois ficam desligados e um aviso diz o que está havendo.
 */
export function BotoesDeFoto({ nome, aoEscolherArquivo, aoLer, aoTirarFoto, preparando = false, escuro = false, className }: {
  /** O que a foto é ("Frente", "Pré"): vai no nome do botão para o leitor de tela. */
  nome: string;
  aoEscolherArquivo: (arquivo: File) => void;
  /** Repasse de `EscolherDaGaleria.aoLer`: quem guarda o estado (por posição) junta a leitura ao `preparando`. */
  aoLer?: (lendo: boolean) => void;
  aoTirarFoto: () => void;
  /** A foto está sendo lida ou preparada: as duas ações ficam desligadas e o aviso aparece. */
  preparando?: boolean;
  /** Sobre fundo preto (painel vazio do comparador, estreito): os dois botões ficam um sobre o outro. */
  escuro?: boolean;
  className?: string;
}) {
  const sobreEscuro = 'border-white/50 bg-transparent text-white hover:bg-white/10 hover:text-white';
  return (
    <div className={cn('w-full max-w-sm space-y-2', className)} data-testid="botoes-de-foto">
      <div className={cn('grid gap-2', escuro ? 'grid-cols-1' : 'grid-cols-2')}>
        <EscolherDaGaleria rotuloAria={`Escolher da galeria: ${nome}`} comCamera aoEscolher={aoEscolherArquivo} aoLer={aoLer} desabilitado={preparando} variant={escuro ? 'outline' : 'default'} className={cn('gap-1.5 px-2', escuro && sobreEscuro)}>
          <ImagePlus className="h-4 w-4" aria-hidden /> Escolher da galeria
        </EscolherDaGaleria>
        <Button type="button" variant="outline" className={cn('h-auto min-h-11 gap-1.5 whitespace-normal px-2 py-2 leading-tight', escuro && sobreEscuro)} aria-label="Tirar a foto no app" onClick={aoTirarFoto} disabled={preparando}>
          <Camera className="h-4 w-4" aria-hidden /> Tirar a foto
        </Button>
      </div>
      {preparando && (
        <p role="status" className={cn('flex items-center justify-center gap-1.5 text-xs font-medium', escuro ? 'text-white/80' : 'text-foreground/80')}>
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Preparando a foto…
        </p>
      )}
    </div>
  );
}
