import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import DetalheDaEvolucao, { EtiquetaDaEvolucao, Tracinho } from '@/components/paciente/EvolucaoQuestionario';
import {
  AREA_DO_INSTRUMENTO,
  linhaDaEvolucao,
  subtituloParaCliente,
  temHistorico,
  type EvolucaoDoResultado,
} from '@/lib/evolucaoQuestionario';
import { numeroBR } from '@/lib/formatoQuestionario';
import { INSTRUMENTOS, type InstrumentoId } from '@/lib/instrumentosClinicos';
import { caminhoProfissionais, type MapaCliente, type ResultadoDoMapa } from '@/utils/myid/mapaCliente';

interface Props {
  resultados: ResultadoDoMapa[];
  evolucoes: MapaCliente['evolucoes'];
  agora?: Date;
}

function ConteudoDaLinha({ r, evolucao, agora }: { r: ResultadoDoMapa; evolucao: EvolucaoDoResultado | undefined; agora: Date }) {
  const comHistorico = temHistorico(evolucao);
  return (
    <div className="w-full space-y-1.5">
      <div className="flex items-center justify-between gap-2.5">
        <p className="min-w-0 text-[13px] text-muted-foreground">
          <span className="font-semibold text-foreground">{r.sigla}</span> · {AREA_DO_INSTRUMENTO[r.id]}
        </p>
        {evolucao && <EtiquetaDaEvolucao tipo={evolucao.tipo} />}
      </div>
      <div className="flex min-h-[26px] items-center gap-2.5">
        <p className="min-w-0 flex-1 text-sm text-foreground">
          {r.escore != null && r.escoreMax != null && (
            <span className="tabular-nums">{numeroBR(r.escore)} de {r.escoreMax} · </span>
          )}
          <span className="font-semibold">{r.classificacao}</span>
        </p>
        {comHistorico && <Tracinho evolucao={evolucao} />}
        {comHistorico && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
      </div>
      {evolucao && <p className="text-xs text-muted-foreground">{linhaDaEvolucao(evolucao, agora)}</p>}
    </div>
  );
}

/** "Resultados dos questionários" do mapa: o último de cada um e, quando já houve mais de uma resposta, a evolução. */
export default function ResultadosDoMapa({ resultados, evolucoes, agora }: Props) {
  const navigate = useNavigate();
  const [aberto, setAberto] = useState<InstrumentoId | null>(null);
  const hoje = agora ?? new Date();
  const evolucaoAberta = aberto ? evolucoes[aberto] : undefined;

  return (
    <section aria-labelledby="mapa-resultados">
      <Card>
        <CardContent className="space-y-2 p-4">
          <h2 id="mapa-resultados" className="text-sm font-bold text-foreground">Resultados dos questionários</h2>
          <ul className="space-y-1.5">
            {resultados.map((r) => {
              const evolucao = evolucoes[r.id];
              const comHistorico = temHistorico(evolucao);
              const classe = 'flex w-full rounded-xl bg-muted/40 px-3 py-2.5 text-left';
              return (
                <li key={r.id}>
                  {comHistorico ? (
                    <button
                      type="button"
                      className={`${classe} min-h-[56px] transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                      onClick={() => setAberto(r.id)}
                    >
                      <ConteudoDaLinha r={r} evolucao={evolucao} agora={hoje} />
                      <span className="sr-only">Ver evolução</span>
                    </button>
                  ) : (
                    <div className={classe}>
                      <ConteudoDaLinha r={r} evolucao={evolucao} agora={hoje} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

      <Sheet open={!!evolucaoAberta} onOpenChange={(aberta) => { if (!aberta) setAberto(null); }}>
        <SheetContent side="bottom" className="max-h-[92vh] overflow-y-auto rounded-t-2xl px-5 pb-8 pt-5 sm:mx-auto sm:max-w-lg">
          {evolucaoAberta && (
            <>
              <SheetHeader>
                <SheetTitle className="text-left text-[17px]">
                  {INSTRUMENTOS[evolucaoAberta.instrumento].sigla} · {AREA_DO_INSTRUMENTO[evolucaoAberta.instrumento]}
                </SheetTitle>
                <SheetDescription className="text-left text-xs">{subtituloParaCliente(evolucaoAberta.instrumento)}</SheetDescription>
              </SheetHeader>
              <div className="mt-3">
                <DetalheDaEvolucao
                  evolucao={evolucaoAberta}
                  agora={hoje}
                  onProfissional={(categoria) => { setAberto(null); navigate(caminhoProfissionais(categoria)); }}
                />
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </section>
  );
}
