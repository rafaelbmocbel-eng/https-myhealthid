import { CheckCircle2, Search } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { CVV_TELEFONE, SAMU_TELEFONE } from '@/lib/acolhimentoItem9';
import { INSTRUMENTOS, rotuloParaCliente, type InstrumentoId } from '@/lib/instrumentosClinicos';
import {
  TEXTO_TRIAGEM,
  faixaDoRetorno,
  mostraNumero,
  numeroBR,
  passoDoRetorno,
  posicaoNaBarra,
  segmentosDaBarra,
} from '@/lib/retornoQuestionario';
import { CAMINHO_MAPA, caminhoProfissionais } from '@/utils/myid/mapaCliente';

export interface RetornoDoQuestionario {
  instrumento: InstrumentoId;
  escore: number;
  classificacao: string;
  /** Última vez em que o cliente respondeu o mesmo questionário, quando houver. */
  anterior?: { escore: number; data: string } | null;
}

interface Props {
  retorno: RetornoDoQuestionario;
  /** Próximo questionário da fila do mapa, se houver. */
  proximo?: InstrumentoId | null;
  onProximo: (id: InstrumentoId) => void;
  onFechar: () => void;
}

// Aparece logo depois de enviar um questionário, no lugar do aviso curto. Triagem para orientar o cuidado, nunca diagnóstico.
export default function RetornoQuestionario({ retorno, proximo, onProximo, onFechar }: Props) {
  const navigate = useNavigate();
  const inst = INSTRUMENTOS[retorno.instrumento];
  const faixa = faixaDoRetorno(retorno.instrumento, retorno.classificacao);
  const segmentos = segmentosDaBarra(retorno.instrumento);
  const marca = posicaoNaBarra(retorno.instrumento, retorno.escore);
  const comNumero = mostraNumero(retorno.instrumento) && Number.isFinite(retorno.escore);
  const rotulo = rotuloParaCliente(retorno.classificacao);
  const passo = passoDoRetorno(retorno.instrumento, retorno.classificacao);
  const anterior = comNumero && retorno.anterior && Number.isFinite(retorno.anterior.escore) ? retorno.anterior : null;

  const ir = (caminho: string) => {
    onFechar();
    navigate(caminho);
  };
  const verMapa = () => ir(CAMINHO_MAPA);
  const proximoInst = proximo ? INSTRUMENTOS[proximo] : null;

  return (
    <section aria-labelledby="retorno-titulo" className="space-y-3.5">
      <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
        <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
        Respostas enviadas · {inst.sigla}
      </p>

      <h2 id="retorno-titulo" className="sr-only">Resultado de {inst.nome}</h2>

      {comNumero && (
        <p className="flex items-baseline gap-2">
          <span className="text-5xl font-bold leading-none tabular-nums">{numeroBR(retorno.escore)}</span>
          <span className="text-lg text-muted-foreground">de {inst.escoreMax}</span>
        </p>
      )}

      <p>
        <span className={`inline-block rounded-full px-3 py-1 text-[13px] font-semibold ${faixa ? `${faixa.cor} text-slate-900` : 'bg-muted text-foreground'}`}>
          {rotulo}
        </span>
      </p>

      {segmentos.length > 0 && marca !== null && (
        <div className="relative pt-3" aria-hidden="true">
          <span
            className="absolute top-0 h-0 w-0 -translate-x-[7px] border-x-[7px] border-t-[9px] border-x-transparent border-t-foreground"
            style={{ left: `${marca}%` }}
          />
          <div className="flex gap-[3px]">
            {segmentos.map((s) => (
              <i
                key={s.classificacao}
                className={`block h-2.5 rounded-full ${s.cor} ${s.classificacao === retorno.classificacao ? '' : 'opacity-40'}`}
                style={{ flex: s.tamanho }}
              />
            ))}
          </div>
          <div className="mt-1 flex justify-between text-xs tabular-nums text-muted-foreground">
            <span>0</span>
            <span>{inst.escoreMax}</span>
          </div>
        </div>
      )}

      {anterior && (
        <p className="rounded-xl bg-muted px-3 py-2 text-[13px] text-muted-foreground">
          Na última vez, em {anterior.data}, você tinha {numeroBR(anterior.escore)} {anterior.escore === 1 ? 'ponto' : 'pontos'}.
        </p>
      )}

      {faixa && <p className="text-[15.5px] leading-relaxed text-foreground">{faixa.texto}</p>}

      {faixa?.ajuda && (
        <p className="rounded-xl border border-warning/40 bg-warning/10 px-3.5 py-3 text-sm text-foreground">
          Se você sentir que está piorando ou em risco, ligue para o CVV no <strong>{CVV_TELEFONE}</strong> (gratuito, 24 horas). Em
          urgência, ligue para o SAMU no <strong>{SAMU_TELEFONE}</strong>.
        </p>
      )}

      <p className="text-[13px] text-muted-foreground">{TEXTO_TRIAGEM}</p>

      <div className="flex flex-col gap-2.5 pt-1.5">
        <h3 className="text-sm font-semibold text-muted-foreground">Seu próximo passo</h3>
        {passo.tipo === 'profissional' ? (
          <>
            <Button className="min-h-[52px] w-full gap-2 whitespace-normal text-base" onClick={() => ir(caminhoProfissionais(passo.categoria))}>
              <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
              Encontrar um profissional de {passo.categoria}
            </Button>
            <Button variant="outline" className="min-h-[52px] w-full text-base" onClick={verMapa}>
              Ver meu mapa
            </Button>
          </>
        ) : (
          <>
            <Button className="min-h-[52px] w-full text-base" onClick={verMapa}>
              Ver meu mapa
            </Button>
            {proximoInst && proximo ? (
              <Button variant="outline" className="min-h-[52px] w-full whitespace-normal text-base" onClick={() => onProximo(proximo)}>
                Próximo: {proximoInst.nome} · {proximoInst.tempoEstimado}
              </Button>
            ) : (
              <Button variant="outline" className="min-h-[52px] w-full text-base" onClick={onFechar}>
                Fechar
              </Button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
