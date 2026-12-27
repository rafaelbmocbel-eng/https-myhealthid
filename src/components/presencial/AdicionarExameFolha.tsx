import { useNavigate } from 'react-router-dom';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { EXAMES_PARA_COLAR_TEXTO, OPCOES_DE_EXAME, type CategoriaDoExame, type OpcaoDeExame } from '@/lib/examesHub';
import { IconeDoExame } from './examesVisual';

const CATEGORIA_DA_OPCAO: Record<string, CategoriaDoExame> = {
  biofotogrametria: 'biofotogrametria',
  video: 'video',
  dinamometria: 'dinamometria',
  eletromiografia: 'eletromiografia',
  bioimpedancia: 'bioimpedancia',
  pisada: 'pisada_e_baropodometria',
};

interface Props {
  aberto: boolean;
  pacienteId: string;
  aoFechar: () => void;
  aoAbrirFormulario: (exames: string[], titulo: string) => void;
}

/** "Adicionar exame": cada tipo abre a ferramenta certa, já com este cliente; os mais simples abrem o formulário da própria tela. */
export default function AdicionarExameFolha({ aberto, pacienteId, aoFechar, aoAbrirFormulario }: Props) {
  const navegar = useNavigate();

  const escolher = (o: OpcaoDeExame) => {
    if (o.destino.tipo === 'rota') {
      aoFechar();
      navegar(o.destino.caminho(pacienteId));
      return;
    }
    aoAbrirFormulario(o.destino.exames, o.nome);
  };

  return (
    <Sheet open={aberto} onOpenChange={(a) => { if (!a) aoFechar(); }}>
      <SheetContent side="bottom" className="mx-auto flex max-h-[92dvh] max-w-xl flex-col gap-4 overflow-y-auto rounded-t-[22px] p-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
        <div data-fechar-reserva="" className="space-y-1">
          <SheetTitle className="text-left text-xl font-bold">Adicionar exame</SheetTitle>
          <SheetDescription className="text-left text-[13px]">Escolha o tipo. Ao salvar, o resultado entra na lista como “Aguardando sua revisão”.</SheetDescription>
        </div>
        <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0">
          {OPCOES_DE_EXAME.map((o) => (
            <li key={o.id}>
              <button
                type="button"
                onClick={() => escolher(o)}
                className="flex h-full min-h-[132px] w-full flex-col items-start gap-2 rounded-2xl border border-border bg-card p-3.5 text-left transition-colors hover:bg-muted/50"
              >
                <IconeDoExame categoria={CATEGORIA_DA_OPCAO[o.id] ?? 'outro'} />
                <span className="text-[15px] font-bold leading-tight">{o.nome}</span>
                <span className="text-[12.5px] leading-snug text-muted-foreground">{o.ajuda}</span>
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => aoAbrirFormulario(EXAMES_PARA_COLAR_TEXTO, 'Colar o texto de um laudo')}
          className="min-h-11 text-center text-[13.5px] font-semibold text-primary underline-offset-2 hover:underline"
        >
          Colar o texto de um laudo de dinamometria ou eletromiografia
        </button>
      </SheetContent>
    </Sheet>
  );
}
