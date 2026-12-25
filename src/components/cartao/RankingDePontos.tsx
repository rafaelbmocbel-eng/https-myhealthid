import { Button } from '@/components/ui/button';
import { SeloDaClassificacao, TEXTO_SUAVE } from '@/components/cartao/Selos';
import {
  larguraDaBarraDoRanking, maiorDoRanking, maisConstantes, nomeDoItem, quaseLa, textoDoValorDoRanking,
  textoSecundarioDoRanking, type DestaqueDoRanking, type ItemDoCartao, type ListaDeCartoes, type OrdemDosCartoes,
} from '@/lib/cartaoDaEquipe';
import { cn } from '@/lib/utils';

interface Props {
  /** Já filtrada pelo profissional e ordenada pela métrica escolhida. */
  itens: ItemDoCartao[];
  ordem: OrdemDosCartoes;
  niveis: ListaDeCartoes['niveis'];
  visiveis: number;
  porPagina: number;
  aoMostrarMais: () => void;
  aoVer: (item: ItemDoCartao) => void;
}

const COR_DA_POSICAO = [
  'bg-[#F2C45A] text-[#3B2A00]',
  'bg-[#C9CFDA] text-[#2B3445]',
  'bg-[#D9A36A] text-[#3B2200]',
];
const COR_DAS_DEMAIS = 'bg-[#EEF0F4] text-[#566074] dark:bg-white/10 dark:text-muted-foreground';

function Destaques({ titulo, vazio, itens }: { titulo: string; vazio: string; itens: DestaqueDoRanking[] }) {
  return (
    <section aria-label={titulo} className="flex flex-1 flex-col gap-2 rounded-2xl border border-border bg-card p-5">
      <h3 className="text-[15px] font-bold tracking-tight">{titulo}</h3>
      {itens.length === 0 ? (
        <p className={cn('m-0 text-[13px]', TEXTO_SUAVE)}>{vazio}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {itens.map(d => <li key={d.paciente_id} className={cn('text-[13px] leading-normal', TEXTO_SUAVE)}>{d.texto}</li>)}
        </ul>
      )}
    </section>
  );
}

export default function RankingDePontos({ itens, ordem, niveis, visiveis, porPagina, aoMostrarMais, aoVer }: Props) {
  const pagina = itens.slice(0, visiveis);
  const maior = maiorDoRanking(itens, ordem);

  if (itens.length === 0) {
    return (
      <p className="m-0 rounded-2xl border border-border bg-card p-8 text-center text-sm">
        Ainda não há clientes para o ranking.
      </p>
    );
  }

  return (
    <>
      <section aria-label="Ranking dos clientes" className="rounded-2xl border border-border bg-card px-5 py-2">
        <ol className="m-0 list-none p-0">
          {pagina.map((item, i) => (
            <li
              key={item.paciente_id}
              className="flex flex-wrap items-center gap-x-3.5 gap-y-2 border-t border-[#E7EAF0] py-3 first:border-t-0 dark:border-border"
            >
              <span
                className={cn('flex h-[34px] w-[34px] flex-none items-center justify-center rounded-full text-sm font-extrabold tabular-nums', COR_DA_POSICAO[i] ?? COR_DAS_DEMAIS)}
                aria-label={`${i + 1}º lugar`}
              >
                {i + 1}
              </span>
              <div className="flex min-w-0 flex-[1_1_9rem] flex-col sm:w-[200px] sm:flex-none">
                <button
                  type="button"
                  className="max-w-full self-start whitespace-normal break-words text-left text-sm font-bold underline-offset-2 hover:underline focus-visible:underline sm:truncate sm:whitespace-nowrap"
                  aria-label={`Ver o cartão de ${nomeDoItem(item)}`}
                  onClick={() => aoVer(item)}
                >
                  {nomeDoItem(item)}
                </button>
                {item.profissional_nome && <span className={cn('break-words text-xs sm:truncate', TEXTO_SUAVE)}>{item.profissional_nome}</span>}
                <span className={cn('text-xs sm:hidden', TEXTO_SUAVE)}>{textoSecundarioDoRanking(item, ordem)}</span>
              </div>
              <span className="flex-none sm:w-[84px]"><SeloDaClassificacao classificacao={item.classificacao} /></span>
              <span className="order-last h-2.5 basis-full overflow-hidden rounded-full bg-[#E7EAF0] sm:order-none sm:basis-0 sm:flex-1 dark:bg-white/15" aria-hidden>
                <span
                  className="block h-full rounded-full bg-[#F2C45A]"
                  style={{ width: `${larguraDaBarraDoRanking(item, ordem, maior)}%` }}
                />
              </span>
              <span className="flex-none text-right text-[17px] font-extrabold tabular-nums sm:w-[84px]">
                {textoDoValorDoRanking(item, ordem)}
              </span>
              <span className={cn('hidden w-[130px] flex-none text-right text-[13px] sm:block', TEXTO_SUAVE)}>
                {textoSecundarioDoRanking(item, ordem)}
              </span>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E7EAF0] py-3 dark:border-border">
          <span className={cn('text-[13px]', TEXTO_SUAVE)}>
            Mostrando {pagina.length} de {itens.length} {itens.length === 1 ? 'cliente' : 'clientes'}
          </span>
          {itens.length > pagina.length && (
            <Button type="button" variant="outline" className="min-h-10 rounded-[10px] border-[#C9CFDA] px-4 text-[13px] font-semibold" onClick={aoMostrarMais}>
              Mostrar mais {porPagina}
            </Button>
          )}
        </div>
      </section>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-stretch">
        <Destaques titulo="Mais constantes" vazio="Ainda não há cliente com sequência de meses." itens={maisConstantes(itens, niveis)} />
        <Destaques titulo="Quase lá" vazio="Ninguém está perto da próxima classificação agora." itens={quaseLa(itens)} />
      </div>
    </>
  );
}
