import { useId, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import AppLayout from '@/components/AppLayout';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { TEXTO_SUAVE } from '@/components/cartao/Selos';
import { RecusaDoBonus, useProgramaDeBonus, useSalvarItem, useSalvarPrograma } from '@/hooks/useBonusDaEquipe';
import {
  LIMITES_DO_PROGRAMA, PERIODOS_DO_LIMITE, TIPOS_DE_ITEM, cenariosDeCusto, estaLigandoAgora, itemEmBranco, itemParaEnvio,
  lerNumero, programaMudou, programaParaEnvio, rascunhoDoItem, rascunhoDoPrograma, textoDoErroDaEquipe, textoDoLimiteDoItem,
  validarItem, validarPrograma,
  type ErrosDoFormulario, type ItemDoCatalogo, type ProgramaComCatalogo, type ProgramaDeBonus, type RascunhoDoItem, type RascunhoDoPrograma,
} from '@/lib/bonusDaEquipe';
import { dataComAno, type PeriodoDoLimite, type TipoDeItem } from '@/lib/bonusDoCliente';
import { cn } from '@/lib/utils';

const CARTAO = 'rounded-2xl border border-border bg-card';
const CAMPO = 'min-h-11 rounded-xl border border-[#C9CFDA] bg-card px-3 text-sm tabular-nums';

function Numero({ rotulo, dica, sufixo, valor, aoMudar, erro, decimal, largura = 'w-24' }: {
  rotulo: string;
  dica?: string;
  sufixo?: string;
  valor: string;
  aoMudar: (v: string) => void;
  erro?: string;
  decimal?: boolean;
  largura?: string;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5 border-b border-border px-5 py-3.5 last:border-b-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label htmlFor={id} className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-bold">{rotulo}</span>
          {dica && <span className={cn('text-[13px] leading-snug', TEXTO_SUAVE)}>{dica}</span>}
        </label>
        <span className="flex items-center gap-2">
          <input
            id={id}
            type="text"
            inputMode={decimal ? 'decimal' : 'numeric'}
            value={valor}
            onChange={e => aoMudar(e.target.value)}
            aria-invalid={erro ? true : undefined}
            aria-describedby={erro ? `${id}-erro` : undefined}
            className={cn(CAMPO, 'text-center font-bold', largura, erro && 'border-[#A32626]')}
          />
          {sufixo && <span className={cn('text-[13px]', TEXTO_SUAVE)}>{sufixo}</span>}
        </span>
      </div>
      {erro && <span id={`${id}-erro`} role="alert" className="text-[13px] text-[#A32626] dark:text-red-300">{erro}</span>}
    </div>
  );
}

function Quadro({ titulo, descricao, children, rotuloDaRegiao }: { titulo: string; descricao?: string; children: ReactNode; rotuloDaRegiao?: string }) {
  return (
    <section aria-label={rotuloDaRegiao ?? titulo} className={cn(CARTAO, 'overflow-hidden')}>
      <div className="flex flex-col gap-1 px-5 pb-3 pt-5">
        <h2 className="text-[17px] font-bold tracking-tight">{titulo}</h2>
        {descricao && <p className={cn('m-0 max-w-[62ch] text-[13.5px] leading-normal', TEXTO_SUAVE)}>{descricao}</p>}
      </div>
      <div className="border-t border-border">{children}</div>
    </section>
  );
}

function FormularioDoItem({ item, descontoMaximo, aoFechar }: { item: RascunhoDoItem | null; descontoMaximo: number; aoFechar: () => void }) {
  const salvar = useSalvarItem();
  const idDoForm = useId();
  const [rascunho, setRascunho] = useState<RascunhoDoItem | null>(item);
  const [tentou, setTentou] = useState(false);
  const [anterior, setAnterior] = useState<RascunhoDoItem | null>(item);
  if (item !== anterior) {
    setAnterior(item);
    if (item) {
      setRascunho(item);
      setTentou(false);
    }
  }
  const r = rascunho;
  const erros: ErrosDoFormulario = r ? validarItem(r, descontoMaximo) : {};
  const mostrar = (campo: string) => (tentou ? erros[campo] : undefined);
  const mudar = <K extends keyof RascunhoDoItem>(campo: K, valor: RascunhoDoItem[K]) => setRascunho(atual => (atual ? { ...atual, [campo]: valor } : atual));

  const gravar = async () => {
    if (!r) return;
    setTentou(true);
    if (Object.keys(erros).length > 0) return;
    try {
      await salvar.mutateAsync(itemParaEnvio(r));
      toast.success(r.id ? 'Item atualizado.' : 'Item criado no catálogo.');
      aoFechar();
    } catch (e) {
      console.error('[ConfiguracoesBonus] salvar item falhou:', e);
      toast.error(textoDoErroDaEquipe(e instanceof Error ? e.message : undefined));
    }
  };

  const campoDeTexto = (campo: 'nome' | 'descricao' | 'quem_entrega' | 'custo' | 'desconto_pct' | 'limite_qtd', rotulo: string, extra?: { dica?: string; numerico?: boolean }) => (
    <div className="flex flex-col gap-1.5 text-sm">
      <label htmlFor={`${idDoForm}-${campo}`} className="font-semibold">{rotulo}</label>
      <input
        id={`${idDoForm}-${campo}`}
        type="text"
        inputMode={extra?.numerico ? 'numeric' : undefined}
        value={r ? r[campo] : ''}
        onChange={e => mudar(campo, e.target.value)}
        aria-invalid={mostrar(campo) ? true : undefined}
        className={cn(CAMPO, mostrar(campo) && 'border-[#A32626]')}
      />
      {extra?.dica && !mostrar(campo) && <span className={cn('text-xs', TEXTO_SUAVE)}>{extra.dica}</span>}
      {mostrar(campo) && <span role="alert" className="text-[13px] text-[#A32626] dark:text-red-300">{erros[campo]}</span>}
    </div>
  );

  return (
    <Dialog open={item !== null} onOpenChange={o => { if (!o) aoFechar(); }}>
      <DialogContent className="max-h-[92dvh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{r?.id ? 'Editar item' : 'Novo item do catálogo'}</DialogTitle>
          <DialogDescription>O que o cliente pode pedir com os bônus. Itens nunca são apagados: para tirar da lista, desligue.</DialogDescription>
        </DialogHeader>
        {r && (
          <div className="flex flex-col gap-4">
            {campoDeTexto('nome', 'Nome')}
            {campoDeTexto('descricao', 'Descrição (opcional)', { dica: 'Aparece embaixo do nome para o cliente.' })}
            <div className="flex flex-col gap-1.5 text-sm">
              <label htmlFor={`${idDoForm}-tipo`} className="font-semibold">Tipo</label>
              <select id={`${idDoForm}-tipo`} value={r.tipo} onChange={e => mudar('tipo', e.target.value as TipoDeItem)} className={cn(CAMPO, 'tabular-nums')}>
                {TIPOS_DE_ITEM.map(([chave, nome]) => <option key={chave} value={chave}>{nome}</option>)}
              </select>
            </div>
            {campoDeTexto('custo', 'Custo em bônus', { numerico: true })}
            {r.tipo === 'desconto' && campoDeTexto('desconto_pct', 'Desconto (%)', { numerico: true, dica: `Máximo por sessão: ${descontoMaximo}%.` })}
            {campoDeTexto('quem_entrega', 'Quem entrega', { dica: 'Por exemplo: Recepção, Profissional, Pilates.' })}
            <div className="grid grid-cols-2 gap-3">
              {campoDeTexto('limite_qtd', 'Limite (quantas vezes)', { numerico: true, dica: 'Vazio = sem limite.' })}
              <div className="flex flex-col gap-1.5 text-sm">
                <label htmlFor={`${idDoForm}-periodo`} className="font-semibold">Por</label>
                <select
                  id={`${idDoForm}-periodo`}
                  value={r.limite_periodo}
                  onChange={e => mudar('limite_periodo', e.target.value as PeriodoDoLimite | '')}
                  aria-invalid={mostrar('limite_periodo') ? true : undefined}
                  className={CAMPO}
                >
                  <option value="">sem período</option>
                  {PERIODOS_DO_LIMITE.map(([chave, nome]) => <option key={chave} value={chave}>{nome}</option>)}
                </select>
                {mostrar('limite_periodo') && <span role="alert" className="text-[13px] text-[#A32626] dark:text-red-300">{erros.limite_periodo}</span>}
              </div>
            </div>
            <label className="flex items-center justify-between gap-3 text-sm">
              <span className="font-semibold">Disponível para o cliente</span>
              <Switch checked={r.ativo} onCheckedChange={v => mudar('ativo', v)} aria-label="Disponível para o cliente" />
            </label>
          </div>
        )}
        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="outline" className="min-h-11" onClick={aoFechar}>Cancelar</Button>
          <Button type="button" className="min-h-11" disabled={salvar.isPending} onClick={() => void gravar()}>Salvar item</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Catalogo({ programa, itens }: { programa: ProgramaDeBonus; itens: ItemDoCatalogo[] }) {
  const salvar = useSalvarItem();
  const [editando, setEditando] = useState<RascunhoDoItem | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const alternar = async (item: ItemDoCatalogo, ativo: boolean) => {
    setOcupado(item.id);
    try {
      await salvar.mutateAsync({ id: item.id, ativo });
      toast.success(ativo ? `${item.nome} voltou para o catálogo.` : `${item.nome} saiu do catálogo. Pedidos já feitos continuam valendo.`);
    } catch (e) {
      console.error('[ConfiguracoesBonus] alternar item falhou:', e);
      toast.error(textoDoErroDaEquipe(e instanceof Error ? e.message : undefined));
    } finally {
      setOcupado(null);
    }
  };

  return (
    <Quadro titulo="Catálogo de trocas" descricao="O que o cliente pode pedir e quem entrega. Dá para desligar um item sem apagar.">
      {itens.length === 0 ? (
        <p className="m-0 p-6 text-center text-sm">O catálogo está vazio. Crie o primeiro item.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="table w-full min-w-[640px] border-collapse text-left">
            <caption className="sr-only">Itens que o cliente pode trocar por bônus</caption>
            <thead>
              <tr className="bg-[#F3F5F8] text-xs font-semibold uppercase tracking-[0.06em] text-[#566074] dark:bg-white/5 dark:text-muted-foreground">
                <th scope="col" className="px-4 py-3">Item</th>
                <th scope="col" className="px-4 py-3">Bônus</th>
                <th scope="col" className="px-4 py-3">Quem entrega</th>
                <th scope="col" className="px-4 py-3">Limite</th>
                <th scope="col" className="px-4 py-3">Ativo</th>
                <th scope="col" className="px-4 py-3"><span className="sr-only">Editar</span></th>
              </tr>
            </thead>
            <tbody>
              {itens.map(item => (
                <tr key={item.id} className={cn('border-t border-border align-middle', !item.ativo && 'opacity-70')}>
                  <td className="px-4 py-3 text-sm font-bold">
                    {item.nome}
                    {item.tipo === 'desconto' && item.desconto_pct ? <span className={cn('ml-1.5 text-xs font-normal', TEXTO_SUAVE)}>({item.desconto_pct}%)</span> : null}
                  </td>
                  <td className="px-4 py-3 text-sm font-bold tabular-nums text-[#7A5600] dark:text-[#F2C45A]">{item.custo.toLocaleString('pt-BR')}</td>
                  <td className="px-4 py-3 text-sm">{item.quem_entrega}</td>
                  <td className={cn('px-4 py-3 text-sm', TEXTO_SUAVE)}>{textoDoLimiteDoItem(item)}</td>
                  <td className="px-4 py-3">
                    <Switch
                      checked={item.ativo}
                      disabled={ocupado === item.id}
                      aria-label={`${item.nome}: disponível para o cliente`}
                      onCheckedChange={v => void alternar(item, v)}
                    />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button type="button" variant="outline" size="sm" className="min-h-10" aria-label={`Editar ${item.nome}`} onClick={() => setEditando(rascunhoDoItem(item))}>
                      Editar
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="border-t border-border p-4">
        <Button type="button" variant="outline" className="min-h-11 rounded-xl border-[1.5px] border-[#203760] font-semibold text-[#203760] dark:border-white/40 dark:text-white" onClick={() => setEditando(itemEmBranco())}>
          + Novo item
        </Button>
      </div>
      <FormularioDoItem item={editando} descontoMaximo={programa.desconto_maximo_pct} aoFechar={() => setEditando(null)} />
    </Quadro>
  );
}

function CustoEstimado({ programa, itens, rascunho }: { programa: ProgramaDeBonus; itens: ItemDoCatalogo[]; rascunho: RascunhoDoPrograma }) {
  const cenarios = useMemo(() => {
    const lido = (campo: keyof typeof LIMITES_DO_PROGRAMA): number => {
      const n = lerNumero(rascunho[campo], LIMITES_DO_PROGRAMA[campo].decimal);
      return Number.isNaN(n) ? programa[campo] : n;
    };
    const aoVivo: ProgramaDeBonus = {
      ...programa,
      valor_do_bonus: lido('valor_do_bonus'), v_carimbo: lido('v_carimbo'), v_mes_completo: lido('v_mes_completo'),
      v_mes_sem_faltar: lido('v_mes_sem_faltar'), v_pagamento: lido('v_pagamento'), max_pagamentos_mes: lido('max_pagamentos_mes'),
      teto_mensal: lido('teto_mensal'),
    };
    return cenariosDeCusto(aoVivo, itens);
  }, [programa, itens, rascunho]);
  return (
    <ul className="m-0 flex list-none flex-col gap-2.5 p-5 pt-3">
      {cenarios.map(c => (
        <li key={c.titulo} className="flex items-start justify-between gap-3 rounded-xl bg-[#F3F5F8] px-4 py-3 dark:bg-white/5">
          <span className="flex min-w-0 flex-col">
            <span className="text-sm font-bold">{c.titulo}</span>
            <span className={cn('text-xs', TEXTO_SUAVE)}>{c.detalhe}</span>
          </span>
          <span className="flex flex-none flex-col items-end">
            <span className="text-sm font-bold tabular-nums text-[#7A5600] dark:text-[#F2C45A]">{c.principal}</span>
            <span className={cn('text-xs tabular-nums', TEXTO_SUAVE)}>{c.secundario}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function Formulario({ dados }: { dados: ProgramaComCatalogo }) {
  const { programa, itens } = dados;
  const salvar = useSalvarPrograma();
  const [r, setR] = useState<RascunhoDoPrograma>(() => rascunhoDoPrograma(programa));
  const [tentou, setTentou] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const erros = validarPrograma(r);
  const mudou = programaMudou(programa, r);
  const mudar = (campo: keyof RascunhoDoPrograma) => (valor: string) => setR(atual => ({ ...atual, [campo]: valor }));
  const erroDe = (campo: string) => (tentou ? erros[campo] : undefined);
  const numero = (campo: Exclude<keyof RascunhoDoPrograma, 'ativo'>, rotulo: string, dica?: string, sufixo?: string, largura?: string) => (
    <Numero
      rotulo={rotulo}
      dica={dica}
      sufixo={sufixo}
      valor={r[campo]}
      aoMudar={mudar(campo)}
      erro={erroDe(campo)}
      decimal={LIMITES_DO_PROGRAMA[campo].decimal}
      largura={largura}
    />
  );

  const gravar = async () => {
    try {
      await salvar.mutateAsync(programaParaEnvio(r));
      toast.success(r.ativo ? 'Regras salvas.' : 'Regras salvas. O programa está desligado.');
      setTentou(false);
    } catch (e) {
      console.error('[ConfiguracoesBonus] salvar programa falhou:', e);
      toast.error(textoDoErroDaEquipe(e instanceof Error ? e.message : undefined));
    }
  };

  const aoSalvar = () => {
    setTentou(true);
    if (Object.keys(erros).length > 0) {
      toast.error('Confira os campos marcados em vermelho.');
      return;
    }
    if (estaLigandoAgora(programa, r)) {
      setConfirmando(true);
      return;
    }
    void gravar();
  };

  return (
    <>
      <PageHeader
        back="/configuracoes"
        eyebrow="Configurações · Clientes"
        title="Bônus do cliente"
        subtitle="Só o administrador altera. Mudou uma regra? Vale dali em diante, sem mexer no que o cliente já ganhou."
        actions={(
          <Button type="button" className="min-h-11 rounded-xl px-6 font-semibold" disabled={salvar.isPending || !mudou} onClick={aoSalvar}>
            Salvar regras
          </Button>
        )}
      />

      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 pb-10 sm:px-6">
        {tentou && Object.keys(erros).length > 0 && (
          <div role="alert" className="rounded-2xl border border-[#A32626]/40 bg-[#FBE4E4] p-4 text-sm text-[#7A1B1B] dark:bg-red-900/20 dark:text-red-200">
            <strong>Antes de salvar, corrija:</strong>
            <ul className="mb-0 mt-1.5 list-disc pl-5">
              {Object.values(erros).map(m => <li key={m}>{m}</li>)}
            </ul>
          </div>
        )}

        <section aria-label="Programa ligado" className={cn(CARTAO, 'flex flex-wrap items-center justify-between gap-4 p-5')}>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 className="text-[17px] font-bold tracking-tight">Programa ligado</h2>
            <p className={cn('m-0 max-w-[62ch] text-[13.5px] leading-normal', TEXTO_SUAVE)}>
              {programa.ativo
                ? `Os clientes ganham e trocam bônus${programa.desde ? ` desde ${dataComAno(programa.desde)}` : ''}.`
                : 'Desligado: ninguém ganha nem troca bônus e a aba Bônus não aparece para o cliente. Ao ligar, só vale o que acontecer dali em diante.'}
            </p>
          </div>
          <Switch
            checked={r.ativo}
            onCheckedChange={v => setR(atual => ({ ...atual, ativo: v }))}
            aria-label="Programa de bônus ligado"
          />
        </section>

        <div className="grid items-start gap-5 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-5">
            <Quadro titulo="Como o cliente ganha bônus" descricao='Cada bônus nasce de um fato que o servidor confere. O cliente não consegue "marcar" nada. Zero desliga a forma de ganhar.'>
              {numero('v_carimbo', 'Carimbo do cartão', `sessão feita, check-in, treino ou MyID refeito (até ${programa.meta} por mês)`, 'por carimbo')}
              {numero('v_mes_completo', 'Mês completo', `quando fecha os ${programa.meta} carimbos do mês`)}
              {numero('v_mes_sem_faltar', 'Mês sem faltar', 'pelo menos 1 sessão e nenhuma falta sem aviso')}
              {numero('v_pagamento', 'Pagamento em dia', 'quando a cobrança da sessão é registrada como paga', 'por sessão')}
              {numero('max_pagamentos_mes', 'Pagamentos que contam por mês', 'depois disso, o pagamento deixa de render bônus no mês', 'por mês')}
              <div className="border-t border-border px-5 py-3.5 text-sm font-bold">Chegar a um nível novo</div>
              {numero('v_nivel_bronze', 'Bronze', undefined, 'bônus')}
              {numero('v_nivel_prata', 'Prata', undefined, 'bônus')}
              {numero('v_nivel_ouro', 'Ouro', undefined, 'bônus')}
              {numero('v_nivel_platina', 'Platina', undefined, 'bônus')}
              {numero('v_nivel_diamante', 'Diamante', undefined, 'bônus')}
            </Quadro>

            <Quadro titulo="Quanto isso custa" descricao="Uma conta simples do que o programa custa, para você ajustar os valores com segurança. É só uma estimativa.">
              <Numero
                rotulo="Quanto custa 1 bônus para você, em média"
                dica="Você define. Usado só nas estimativas desta tela e no custo do mês."
                sufixo="reais"
                decimal
                largura="w-28"
                valor={r.valor_do_bonus}
                aoMudar={mudar('valor_do_bonus')}
                erro={erroDe('valor_do_bonus')}
              />
              <CustoEstimado programa={programa} itens={itens} rascunho={r} />
            </Quadro>

            <section aria-label="Como evitamos fraude" className="rounded-2xl border border-[#E0B13C] bg-[#FFF8E1] p-5 text-[#5C4300] dark:bg-yellow-900/20 dark:text-yellow-100">
              <h2 className="text-[17px] font-bold tracking-tight">Como evitamos fraude</h2>
              <ul className="mb-0 mt-2 flex list-disc flex-col gap-1.5 pl-5 text-[13.5px] leading-normal">
                <li>Bônus só nasce de fato registrado pelo servidor: sessão feita, pagamento registrado, check-in ou treino.</li>
                <li>A troca só sai do saldo de vez quando a equipe marca como entregue. O pedido do cliente só reserva o saldo.</li>
                <li>Bônus não passa de uma pessoa para outra e não vira dinheiro.</li>
                <li>Cada ganho, troca e ajuste fica no extrato com data e quem fez. Ajuste manual pede motivo.</li>
              </ul>
            </section>
          </div>

          <div className="flex min-w-0 flex-col gap-5">
            <Catalogo programa={programa} itens={itens} />

            <Quadro titulo="Regras gerais" descricao="Limites que protegem você: validade, teto por mês, desconto máximo e prazo do pedido.">
              {numero('validade_meses', 'Validade dos bônus', 'contam do dia em que foram ganhos; os mais antigos saem primeiro', 'meses')}
              {numero('teto_mensal', 'Teto de ganho por mês', 'para ninguém acumular de forma estranha (não vale para nível nem ajuste)', 'bônus', 'w-28')}
              {numero('desconto_maximo_pct', 'Desconto máximo por sessão', 'nenhum item de desconto pode passar disso', '%')}
              {numero('pedido_validade_dias', 'Pedido de troca vale por', 'depois disso os bônus voltam para o saldo do cliente', 'dias')}
            </Quadro>
          </div>
        </div>
      </div>

      <AlertDialog open={confirmando} onOpenChange={setConfirmando}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Ligar o programa de bônus?</AlertDialogTitle>
            <AlertDialogDescription>
              O programa começa a valer hoje. O que os clientes fizeram antes de hoje não gera bônus. A aba Bônus passa a aparecer no app dos clientes.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Voltar</AlertDialogCancel>
            <AlertDialogAction className="min-h-11" onClick={() => void gravar()}>Ligar e salvar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export default function ConfiguracoesBonus() {
  const { data, isPending, isError, error, refetch } = useProgramaDeBonus();
  const semPermissao = error instanceof RecusaDoBonus && error.code === '42501';
  // Muda a chave quando o servidor devolve outros valores (depois de salvar), para o formulário recomeçar do que foi gravado.
  const chave = data ? JSON.stringify(data.programa) : 'vazio';

  return (
    <AppLayout>
      <div className="flex flex-col gap-5 py-6">
        {isPending && !isError && (
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 sm:px-6" aria-busy="true" aria-label="Carregando as regras">
            <Skeleton className="h-16 w-full rounded-2xl" />
            <Skeleton className="h-72 w-full rounded-2xl" />
          </div>
        )}

        {isError && semPermissao && (
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-4 sm:px-6">
            <h1 className="h-page">Bônus do cliente</h1>
            <p role="status" className={cn(CARTAO, 'm-0 p-5 text-sm leading-normal')}>
              Só o administrador da clínica define as regras dos bônus. Você acompanha e entrega as trocas na aba Trocas e bônus dos cartões.
            </p>
            <Button asChild variant="outline" className="min-h-11 self-start"><Link to="/cartoes-dos-clientes?visao=trocas">Abrir as trocas</Link></Button>
          </div>
        )}

        {isError && !semPermissao && (
          <div className="mx-auto w-full max-w-3xl px-4 sm:px-6">
            <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
              <span>Não consegui abrir as regras dos bônus agora. Confira a conexão e tente de novo.</span>
              <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => void refetch()}>Tentar de novo</Button>
            </div>
          </div>
        )}

        {data && <Formulario key={chave} dados={data} />}
      </div>
    </AppLayout>
  );
}
