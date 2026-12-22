import { useEffect, useRef, useState } from 'react';
import { Check, CheckCircle2, ChevronLeft, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { perguntasVisiveis, valoresDasRespostas, type Instrumento } from '@/lib/instrumentosClinicos';
import { posicaoDasRespostas } from '@/lib/rascunhoQuestionario';
import FaixaRetomando from '@/components/paciente/FaixaRetomando';

interface Props {
  inst: Instrumento;
  /** Índice da opção escolhida em cada pergunta (o pai guarda, para poder avisar antes de sair). */
  respostas: Record<string, number>;
  onResponder: (perguntaId: string, indice: number) => void;
  onEnviar: () => void;
  enviando: boolean;
  /** Veio de um rascunho: mostra "Continuando de onde você parou" com a opção de recomeçar. */
  retomado?: boolean;
  onRecomecar?: () => void;
  /** O aparelho está guardando as respostas: mostra "Guardado neste aparelho". */
  guardado?: boolean;
}

const ATRASO_AVANCO_MS = 260;

// Uma pergunta por tela: tocar na resposta já avança, "Pergunta anterior" corrige, e uma tela de conferência
// vem antes de enviar. Perguntas condicionais (como a de dificuldade do PHQ-9) entram só quando a condição vale.
// Se já chega com respostas (rascunho), abre na primeira pergunta sem resposta.
export default function QuestionarioPorTela({ inst, respostas, onResponder, onEnviar, enviando, retomado = false, onRecomecar, guardado = false }: Props) {
  const [inicio] = useState(() => posicaoDasRespostas(inst, respostas));
  const [passo, setPasso] = useState(inicio.passo);
  const [conferindo, setConferindo] = useState(inicio.conferindo);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const moverFoco = useRef(false);

  const visiveis = perguntasVisiveis(inst, valoresDasRespostas(inst, respostas));
  const base = inst.perguntas.filter((p) => !p.condicao).length;
  const ultimo = useRef({ total: visiveis.length, passo });
  ultimo.current = { total: visiveis.length, passo };

  useEffect(() => () => {
    if (temporizador.current) clearTimeout(temporizador.current);
  }, []);

  useEffect(() => {
    if (moverFoco.current) {
      titulo.current?.focus({ preventScroll: true });
      moverFoco.current = false;
    }
  }, [passo, conferindo]);

  const pergunta = visiveis[Math.min(passo, visiveis.length - 1)];
  const extra = !!pergunta?.condicao;
  const rotulo = extra
    ? 'Pergunta extra, só aparece por causa das suas respostas'
    : `Pergunta ${Math.min(passo + 1, base)} de ${base}`;
  const respondidas = Math.min(passo, base) + (pergunta && respostas[pergunta.id] !== undefined ? 1 : 0);
  const percentual = conferindo ? 100 : Math.min(100, Math.round((respondidas / base) * 100));

  const avancar = () => {
    moverFoco.current = true;
    const { total, passo: atual } = ultimo.current;
    if (atual < total - 1) setPasso(atual + 1);
    else setConferindo(true);
  };

  const escolher = (indice: number) => {
    if (!pergunta) return;
    onResponder(pergunta.id, indice);
    if (temporizador.current) clearTimeout(temporizador.current);
    const reduzido = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    temporizador.current = setTimeout(avancar, reduzido ? 0 : ATRASO_AVANCO_MS);
  };

  const voltar = () => {
    if (temporizador.current) clearTimeout(temporizador.current);
    moverFoco.current = true;
    if (conferindo) {
      setConferindo(false);
      setPasso(Math.max(0, visiveis.length - 1));
    } else if (passo > 0) {
      setPasso(passo - 1);
    }
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <div
          role="progressbar"
          aria-label="Progresso"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percentual}
          className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
        >
          <div className="h-full rounded-full bg-primary transition-[width] duration-200 motion-reduce:transition-none" style={{ width: `${percentual}%` }} />
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <p role="status" className="text-xs text-muted-foreground tabular-nums">{conferindo ? 'Conferência final' : rotulo}</p>
          {guardado && (
            <p className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Guardado neste aparelho
            </p>
          )}
        </div>
      </div>

      {retomado && onRecomecar && <FaixaRetomando onRecomecar={onRecomecar} />}

      {conferindo ? (
        <div className="space-y-4 py-2">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <h3 ref={titulo} tabIndex={-1} className="text-xl font-bold leading-snug outline-none">Tudo pronto para enviar</h3>
          <p className="text-sm text-muted-foreground">
            Você respondeu {visiveis.length === base ? `as ${base} perguntas` : `as ${base} perguntas e a pergunta extra`}. Se quiser mudar alguma,
            volte e corrija. Depois de enviar, você vê o seu resultado.
          </p>
          <div className="flex flex-col gap-2.5">
            <Button className="min-h-[52px] w-full text-base" onClick={onEnviar} disabled={enviando}>
              {enviando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
              Enviar respostas
            </Button>
            <Button variant="outline" className="min-h-[52px] w-full text-base" onClick={voltar} disabled={enviando}>
              Voltar e conferir
            </Button>
          </div>
        </div>
      ) : (
        pergunta && (
          <div className="space-y-4">
            {inst.instrucao && !extra && (
              <p className="rounded-xl bg-muted px-3 py-2.5 text-[13px] text-muted-foreground">{inst.instrucao}</p>
            )}
            <h3 id="pergunta-atual" ref={titulo} tabIndex={-1} className="text-xl font-semibold leading-snug outline-none">
              {pergunta.texto}
            </h3>
            <div role="group" aria-labelledby="pergunta-atual" className="grid gap-2.5">
              {pergunta.opcoes.map((o, indice) => {
                const marcada = respostas[pergunta.id] === indice;
                return (
                  <button
                    key={indice}
                    type="button"
                    aria-pressed={marcada}
                    onClick={() => escolher(indice)}
                    className={`flex min-h-[56px] w-full items-center justify-between gap-3 rounded-2xl border-[1.5px] px-4 py-3 text-left text-base transition-colors ${
                      marcada ? 'border-primary bg-primary/10 font-semibold' : 'border-border hover:bg-muted'
                    }`}
                  >
                    <span>{o.rotulo}</span>
                    {marcada && <CheckCircle2 className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
            {passo === 0 && <p className="text-[13px] text-muted-foreground">Toque na resposta para seguir. Você pode voltar e mudar.</p>}
          </div>
        )
      )}

      {!conferindo && (
        <Button type="button" variant="ghost" className="min-h-[44px] gap-1 px-2 text-muted-foreground" onClick={voltar} disabled={passo === 0}>
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Pergunta anterior
        </Button>
      )}
    </div>
  );
}
