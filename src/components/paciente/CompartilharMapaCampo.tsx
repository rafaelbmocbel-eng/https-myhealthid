import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import ResumoMapaCompartilhado from '@/components/mapa/ResumoMapaCompartilhado';
import {
  CONSENTIMENTO_MAPA_CURTO,
  CONSENTIMENTO_MAPA_ITENS,
  CONSENTIMENTO_MAPA_TITULO,
  CONSENTIMENTO_MAPA_VERSAO,
} from '@/lib/lgpd/consentimentoMapa';
import {
  PARTES_MAPA,
  ROTULO_PARTE,
  montarMapaCompartilhado,
  partesDisponiveis,
  type MapaCliente,
  type ParteMapa,
} from '@/utils/myid/mapaCliente';

interface Props {
  idBase: string;
  mapa: MapaCliente | null;
  carregando: boolean;
  partes: ParteMapa[];
  onChange: (partes: ParteMapa[]) => void;
}

function dica(parte: ParteMapa, mapa: MapaCliente): string {
  if (parte === 'mapa') return mapa.eixos.map((e) => `${e.titulo}: ${e.rotuloNivel}`).join(' · ');
  if (parte === 'resultados') return mapa.resultados.map((r) => r.sigla).join(', ');
  return `${mapa.metas.length} ${mapa.metas.length === 1 ? 'meta' : 'metas'}`;
}

const SEM_DADO: Record<ParteMapa, string> = {
  mapa: '',
  resultados: 'Você ainda não respondeu nenhum questionário.',
  metas: 'Você ainda não escolheu metas.',
};

/** Escolha, opcional e específica, do que o profissional vê do mapa junto do pedido de contato. Nada vem marcado. */
export default function CompartilharMapaCampo({ idBase, mapa, carregando, partes, onChange }: Props) {
  const disponiveis = mapa ? partesDisponiveis(mapa) : [];
  const resumo = mapa ? montarMapaCompartilhado(mapa, partes) : null;

  const alternar = (parte: ParteMapa, marcado: boolean) => {
    const sem = partes.filter((p) => p !== parte);
    onChange(marcado ? [...sem, parte] : sem);
  };

  return (
    <fieldset className="space-y-2.5 rounded-xl border border-border/60 p-3">
      <legend className="px-1 text-xs font-bold text-foreground">
        {CONSENTIMENTO_MAPA_TITULO} <span className="font-normal text-muted-foreground">(opcional)</span>
      </legend>

      {carregando && <p className="text-xs text-muted-foreground">Carregando o seu mapa…</p>}

      {!carregando && !mapa && (
        <p className="text-xs text-muted-foreground">
          Quando você responder o MyID, poderá compartilhar o seu mapa por aqui. Por enquanto, o pedido segue só com a mensagem.
        </p>
      )}

      {mapa && (
        <>
          <ul className="space-y-2">
            {PARTES_MAPA.map((parte) => {
              const livre = disponiveis.includes(parte);
              const id = `${idBase}-${parte}`;
              return (
                <li key={parte} className="flex items-start gap-3">
                  <Checkbox
                    id={id}
                    checked={livre && partes.includes(parte)}
                    disabled={!livre}
                    onCheckedChange={(v) => alternar(parte, v === true)}
                    aria-describedby={`${id}-dica`}
                    className="mt-0.5"
                  />
                  <div className="min-w-0 flex-1">
                    <Label htmlFor={id} className="text-sm font-medium">{ROTULO_PARTE[parte]}</Label>
                    <p id={`${id}-dica`} className="text-xs text-muted-foreground">
                      {livre ? dica(parte, mapa) : SEM_DADO[parte]}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>

          {resumo && (
            <details className="rounded-lg bg-muted/30 px-3 py-2">
              <summary className="min-h-[44px] cursor-pointer py-2 text-xs font-semibold text-foreground sm:min-h-0 sm:py-0">
                Ver exatamente o que será enviado
              </summary>
              <div className="pt-2"><ResumoMapaCompartilhado resumo={resumo} previa /></div>
            </details>
          )}

          <details className="rounded-lg bg-muted/30 px-3 py-2" open={partes.length > 0}>
            <summary className="min-h-[44px] cursor-pointer py-2 text-xs font-semibold text-foreground sm:min-h-0 sm:py-0">
              Texto do compartilhamento (versão {CONSENTIMENTO_MAPA_VERSAO})
            </summary>
            <dl className="space-y-1.5 pt-2 text-xs">
              {CONSENTIMENTO_MAPA_ITENS.map((item) => (
                <div key={item.titulo}>
                  <dt className="font-semibold text-foreground">{item.titulo}</dt>
                  <dd className="text-muted-foreground">{item.texto}</dd>
                </div>
              ))}
            </dl>
          </details>

          {partes.length > 0 && (
            <p role="note" className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-foreground">
              {CONSENTIMENTO_MAPA_CURTO}
            </p>
          )}
        </>
      )}
    </fieldset>
  );
}
