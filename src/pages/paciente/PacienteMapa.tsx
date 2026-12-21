import { useNavigate } from 'react-router-dom';
import {
  Activity, AlertCircle, AlertTriangle, Brain, CheckCircle2, Compass, Fingerprint, Flag, Search,
} from 'lucide-react';
import PacienteLayout from '@/components/paciente/PacienteLayout';
import ProtectedPatientRoute from '@/components/paciente/ProtectedPatientRoute';
import PortalSkeleton from '@/components/paciente/PortalSkeleton';
import PortalErrorState from '@/components/paciente/PortalErrorState';
import PortalSemVinculoCard from '@/components/paciente/PortalSemVinculoCard';
import QuestionariosClinicosSection from '@/components/paciente/QuestionariosClinicosSection';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { usePacientePortal } from '@/hooks/usePacientePortal';
import { useMapaCliente } from '@/hooks/useMapaCliente';
import { CAMINHO_MYID } from '@/hooks/useCheckinSemanal';
import { caminhoProfissionais, type EixoId, type EixoMapa, type NivelEixo } from '@/utils/myid/mapaCliente';

const ICONE_EIXO: Record<EixoId, typeof Activity> = { corpo: Activity, mente: Brain, vida: Compass };

// Cor e ícone acompanham o texto do nível: a cor sozinha não pode ser a informação.
const ESTILO_NIVEL: Record<NivelEixo, { icone: typeof Activity; faixa: string; selo: string }> = {
  verde: {
    icone: CheckCircle2,
    faixa: 'border-emerald-500/30 bg-emerald-500/5',
    selo: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
  },
  amarelo: {
    icone: AlertTriangle,
    faixa: 'border-amber-500/40 bg-amber-500/5',
    selo: 'bg-amber-500/15 text-amber-900 dark:text-amber-300',
  },
  vermelho: {
    icone: AlertCircle,
    faixa: 'border-rose-500/40 bg-rose-500/5',
    selo: 'bg-rose-500/15 text-rose-900 dark:text-rose-300',
  },
};

function CartaoEixo({ eixo }: { eixo: EixoMapa }) {
  const Icone = ICONE_EIXO[eixo.id];
  const estilo = ESTILO_NIVEL[eixo.nivel];
  const IconeNivel = estilo.icone;
  return (
    <li className={`rounded-2xl border p-3 ${estilo.faixa}`}>
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-background/70">
          <Icone className="h-5 w-5 text-foreground/70" aria-hidden="true" />
        </div>
        <h3 className="min-w-0 flex-1 text-sm font-bold text-foreground">{eixo.titulo}</h3>
        <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${estilo.selo}`}>
          <IconeNivel className="h-3.5 w-3.5" aria-hidden="true" />
          {eixo.rotuloNivel}
        </span>
      </div>
      {eixo.atencao.length > 0 && (
        <ul className="mt-2 space-y-0.5 pl-[3.25rem] text-xs text-muted-foreground">
          {eixo.atencao.map((linha) => <li key={linha}>{linha}</li>)}
        </ul>
      )}
    </li>
  );
}

export default function PacienteMapa() {
  const navigate = useNavigate();
  const portal = usePacientePortal();
  const paciente = portal.paciente;
  const { mapa, carregando, erro, refazer } = useMapaCliente(paciente?.id);

  if (portal.isLoading || carregando) {
    return (
      <ProtectedPatientRoute>
        <PacienteLayout>
          <PortalSkeleton />
        </PacienteLayout>
      </ProtectedPatientRoute>
    );
  }

  if (portal.isError || erro) {
    return (
      <ProtectedPatientRoute>
        <PacienteLayout>
          <PortalErrorState
            onRetry={() => { portal.refetch(); refazer(); }}
            mensagem="Não consegui carregar o seu mapa. Verifique sua internet e tente de novo."
          />
        </PacienteLayout>
      </ProtectedPatientRoute>
    );
  }

  if (!paciente) {
    return (
      <ProtectedPatientRoute>
        <PacienteLayout>
          <div className="mx-auto max-w-2xl p-4 md:p-6">
            <PortalSemVinculoCard recurso="o seu mapa" />
          </div>
        </PacienteLayout>
      </ProtectedPatientRoute>
    );
  }

  if (!mapa) {
    return (
      <ProtectedPatientRoute>
        <PacienteLayout>
          <div className="mx-auto max-w-2xl space-y-4 p-4 md:p-6">
            <h1 className="h-page">Seu mapa</h1>
            <Card className="border-primary/30 bg-primary/5">
              <CardContent className="flex items-start gap-3 p-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10">
                  <Fingerprint className="h-5 w-5 text-primary" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="text-sm font-bold text-foreground">O seu mapa nasce do MyID</p>
                  <p className="text-xs text-muted-foreground">
                    Responda o MyID e este espaço mostra como estão o seu corpo, a sua mente e a sua vida,
                    com os próximos passos.
                  </p>
                  <Button size="sm" className="min-h-[44px]" onClick={() => navigate(CAMINHO_MYID)}>
                    Fazer meu MyID
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </PacienteLayout>
      </ProtectedPatientRoute>
    );
  }

  const principal = mapa.categorias[0];
  const outras = mapa.categorias.slice(1);

  return (
    <ProtectedPatientRoute>
      <PacienteLayout>
        <div className="mx-auto max-w-2xl space-y-5 p-4 md:p-6">
          <div>
            <h1 className="h-page">Seu mapa</h1>
            <p className="text-xs text-muted-foreground">
              Como estão o seu corpo, a sua mente e a sua vida, segundo o que você respondeu.
            </p>
          </div>

          <section aria-labelledby="mapa-eixos" className="space-y-2">
            <h2 id="mapa-eixos" className="sr-only">Corpo, mente e vida</h2>
            <ul className="space-y-2">
              {mapa.eixos.map((eixo) => <CartaoEixo key={eixo.id} eixo={eixo} />)}
            </ul>
          </section>

          {mapa.metas.length > 0 && (
            <section aria-labelledby="mapa-metas">
              <Card>
                <CardContent className="space-y-2 p-4">
                  <h2 id="mapa-metas" className="flex items-center gap-2 text-sm font-bold text-foreground">
                    <Flag className="h-4 w-4 text-primary" aria-hidden="true" />
                    Suas metas, escolhidas por você
                  </h2>
                  <ul className="space-y-1.5">
                    {mapa.metas.map((meta) => (
                      <li key={meta.nome} className="flex items-baseline justify-between gap-3 rounded-lg bg-muted/40 px-3 py-1.5 text-sm">
                        <span className="min-w-0 flex-1 text-foreground">{meta.nome}</span>
                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                          hoje {meta.nota} de 10
                        </span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            </section>
          )}

          {mapa.resultados.length > 0 && (
            <section aria-labelledby="mapa-resultados">
              <Card>
                <CardContent className="space-y-2 p-4">
                  <h2 id="mapa-resultados" className="text-sm font-bold text-foreground">Resultados dos questionários</h2>
                  <dl className="space-y-1.5">
                    {mapa.resultados.map((r) => (
                      <div key={r.id} className="flex items-baseline justify-between gap-3 rounded-lg bg-muted/40 px-3 py-1.5 text-sm">
                        <dt className="min-w-0 flex-1 text-muted-foreground">
                          <span className="font-semibold text-foreground">{r.sigla}</span> · {r.nome}
                        </dt>
                        <dd className="shrink-0 text-right text-foreground">
                          {r.escore != null && r.escoreMax != null && (
                            <span className="tabular-nums">{r.escore} de {r.escoreMax} · </span>
                          )}
                          <span className="font-medium">{r.classificacao}</span>
                        </dd>
                      </div>
                    ))}
                  </dl>
                </CardContent>
              </Card>
            </section>
          )}

          <section aria-labelledby="mapa-funil">
            <h2 id="mapa-funil" className="sr-only">Questionários para responder</h2>
            <QuestionariosClinicosSection pacienteId={paciente.id} variante="funil" />
          </section>

          <section aria-labelledby="mapa-proximo">
            <Card className="border-primary/30">
              <CardContent className="space-y-3 p-4">
                <h2 id="mapa-proximo" className="text-sm font-bold text-foreground">Seu próximo passo</h2>
                {principal ? (
                  <>
                    <p className="text-xs text-muted-foreground">
                      Pelo seu mapa, o ponto que mais pede atenção hoje é da área de <strong className="text-foreground">{principal}</strong>.
                      Você pode conversar com um profissional dessa área aqui no app.
                    </p>
                    <Button className="min-h-[44px] w-full gap-1.5 sm:w-auto" onClick={() => navigate(caminhoProfissionais(principal))}>
                      <Search className="h-4 w-4" aria-hidden="true" />
                      Encontrar profissional de {principal}
                    </Button>
                    {outras.length > 0 && (
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        Também apareceu:
                        {outras.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => navigate(caminhoProfissionais(cat))}
                            className="min-h-[44px] rounded-full border border-border/60 px-3 text-xs font-medium text-foreground hover:bg-muted sm:min-h-0 sm:py-1"
                          >
                            {cat}
                          </button>
                        ))}
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <p className="text-xs text-muted-foreground">
                      Nada pede atenção especial agora. Veja as dicas do dia e refaça o MyID daqui a alguns meses para acompanhar.
                    </p>
                    <Button variant="outline" className="min-h-[44px] w-full sm:w-auto" onClick={() => navigate('/paciente/dicas')}>
                      Ver dicas
                    </Button>
                  </>
                )}
                {paciente.terapeuta_id && (
                  <p className="text-xs text-muted-foreground">
                    As suas respostas ficam disponíveis para o profissional que acompanha você.
                  </p>
                )}
              </CardContent>
            </Card>
          </section>

          <p className="text-[11px] text-muted-foreground">
            Isto é uma triagem para orientar o seu cuidado. Não é um diagnóstico e não substitui uma consulta.
          </p>
        </div>
      </PacienteLayout>
    </ProtectedPatientRoute>
  );
}
