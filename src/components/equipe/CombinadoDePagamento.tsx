import { useState } from 'react';
import { HandCoins, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { useDefinirCombinado } from '@/hooks/useEquipeDaClinica';
import { mensagemDeErro, reais } from '@/lib/clinica/agendaClinica';
import {
  AVISO_DO_COMBINADO, LIMITE_DA_OBSERVACAO, OPCOES_DO_COMBINADO, andamentoDaTroca, lerNumeroDigitado, rascunhoDoCombinado,
  rascunhoMudou, repartoDaPorcentagem, resumoDoCombinado, textoDoPercentual, validarCombinado,
  type EscolhaDoCombinado, type RascunhoDoCombinado,
} from '@/lib/equipeDaClinica/combinado';
import type { Combinado } from '@/lib/equipeDaClinica/tipos';
import { BarraDeProgresso, EtiquetaDaEquipe, LinhaDeValor, SecaoDaEquipe } from './pecas';

interface Props {
  userId: string;
  nome: string;
  combinado: Combinado | null;
  /** O que a pessoa recebeu no período da ficha (vendas confirmadas + sessões cobradas). */
  recebido: number;
  clientesNovos: number;
  periodoEhMes: boolean;
}

/** O administrador escolhe, para cada profissional, se o combinado é porcentagem, aluguel ou troca por indicações. */
export default function CombinadoDePagamento({ userId, nome, combinado, recebido, clientesNovos, periodoEhMes }: Props) {
  const { toast } = useToast();
  const definir = useDefinirCombinado();
  const [rascunho, setRascunho] = useState<RascunhoDoCombinado>(() => rascunhoDoCombinado(combinado));
  const [erros, setErros] = useState<Partial<Record<'percentual' | 'aluguel' | 'meta' | 'observacao', string>>>({});
  const mudou = rascunhoMudou(combinado, rascunho);
  const atual = resumoDoCombinado(combinado);

  const alterar = (parcial: Partial<RascunhoDoCombinado>) => {
    setRascunho((r) => ({ ...r, ...parcial }));
    setErros({});
  };

  const salvar = async () => {
    const r = validarCombinado(userId, rascunho);
    if (r.ok === false) {
      setErros(r.erros);
      return;
    }
    try {
      await definir.mutateAsync(r.argumentos);
      toast({ title: r.argumentos.p_modelo === 'nenhum' ? 'Combinado apagado' : 'Combinado salvo' });
    } catch (err) {
      toast({ title: 'Não foi possível salvar', description: mensagemDeErro(err), variant: 'destructive' });
    }
  };

  const percentual = lerNumeroDigitado(rascunho.percentual);
  const previaValida = rascunho.modelo === 'porcentagem' && percentual !== null && percentual >= 0 && percentual <= 100;

  return (
    <SecaoDaEquipe titulo="Combinado de pagamento" icone={<HandCoins className="h-4 w-4 text-muted-foreground" aria-hidden="true" />} nota={AVISO_DO_COMBINADO}>
      <div className="flex flex-wrap items-center gap-2">
        <EtiquetaDaEquipe tom={combinado ? 'info' : 'neutro'}>{atual.etiqueta}</EtiquetaDaEquipe>
      </div>
      <p className="text-xs text-muted-foreground">Como funciona o pagamento com {nome}? Só o administrador vê esta escolha.</p>

      <RadioGroup
        value={rascunho.modelo}
        onValueChange={(v) => alterar({ modelo: v as EscolhaDoCombinado })}
        aria-label="Combinado de pagamento"
        className="gap-2"
      >
        {OPCOES_DO_COMBINADO.map((o) => (
          <Label
            key={o.modelo}
            htmlFor={`combinado-modelo-${o.modelo}`}
            className="flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border p-3 font-normal has-[[data-state=checked]]:border-primary/50 has-[[data-state=checked]]:bg-primary/5"
          >
            <RadioGroupItem id={`combinado-modelo-${o.modelo}`} value={o.modelo} className="mt-0.5" />
            <span className="min-w-0 space-y-0.5">
              <span className="block text-sm font-semibold">{o.rotulo}</span>
              <span className="block text-[11px] leading-snug text-muted-foreground">{o.ajuda}</span>
            </span>
          </Label>
        ))}
      </RadioGroup>

      {rascunho.modelo === 'porcentagem' && (
        <div className="space-y-1.5">
          <Label htmlFor="combinado-percentual" className="text-xs font-medium">Quanto fica com o profissional (%)</Label>
          <Input
            id="combinado-percentual"
            inputMode="decimal"
            autoComplete="off"
            placeholder="Ex.: 60"
            className="h-11 rounded-xl"
            value={rascunho.percentual}
            aria-invalid={!!erros.percentual}
            aria-describedby={erros.percentual ? 'combinado-percentual-erro' : undefined}
            onChange={(e) => alterar({ percentual: e.target.value })}
          />
          {erros.percentual && <p id="combinado-percentual-erro" role="alert" className="text-xs text-destructive">{erros.percentual}</p>}
          {previaValida && percentual !== null && (
            <p className="text-xs text-muted-foreground" data-testid="previa-da-porcentagem">
              Fica com o profissional <b>{textoDoPercentual(percentual)}</b> · Fica com a clínica <b>{textoDoPercentual(Math.round((100 - percentual) * 100) / 100)}</b>
            </p>
          )}
        </div>
      )}

      {rascunho.modelo === 'aluguel' && (
        <div className="space-y-1.5">
          <Label htmlFor="combinado-aluguel" className="text-xs font-medium">Valor do aluguel por mês (R$)</Label>
          <Input
            id="combinado-aluguel"
            inputMode="decimal"
            autoComplete="off"
            placeholder="Ex.: 1.500,00"
            className="h-11 rounded-xl"
            value={rascunho.aluguel}
            aria-invalid={!!erros.aluguel}
            aria-describedby={erros.aluguel ? 'combinado-aluguel-erro' : undefined}
            onChange={(e) => alterar({ aluguel: e.target.value })}
          />
          {erros.aluguel && <p id="combinado-aluguel-erro" role="alert" className="text-xs text-destructive">{erros.aluguel}</p>}
        </div>
      )}

      {rascunho.modelo === 'troca' && (
        <div className="space-y-1.5">
          <Label htmlFor="combinado-meta" className="text-xs font-medium">Meta de clientes novos por mês (opcional)</Label>
          <Input
            id="combinado-meta"
            inputMode="numeric"
            autoComplete="off"
            placeholder="Ex.: 4"
            className="h-11 rounded-xl"
            value={rascunho.meta}
            aria-invalid={!!erros.meta}
            aria-describedby={erros.meta ? 'combinado-meta-erro' : undefined}
            onChange={(e) => alterar({ meta: e.target.value })}
          />
          {erros.meta && <p id="combinado-meta-erro" role="alert" className="text-xs text-destructive">{erros.meta}</p>}
        </div>
      )}

      {rascunho.modelo !== 'nenhum' && (
        <div className="space-y-1.5">
          <Label htmlFor="combinado-observacao" className="text-xs font-medium">Observação (opcional)</Label>
          <Textarea
            id="combinado-observacao"
            rows={2}
            maxLength={LIMITE_DA_OBSERVACAO + 50}
            className="rounded-xl text-sm"
            placeholder="Ex.: combinado em dezembro, revisar em março."
            value={rascunho.observacao}
            aria-invalid={!!erros.observacao}
            aria-describedby={erros.observacao ? 'combinado-observacao-erro' : undefined}
            onChange={(e) => alterar({ observacao: e.target.value })}
          />
          <div className="flex items-start justify-between gap-2">
            {erros.observacao
              ? <p id="combinado-observacao-erro" role="alert" className="text-xs text-destructive">{erros.observacao}</p>
              : <span />}
            <span className="shrink-0 text-[10px] text-muted-foreground">{rascunho.observacao.length}/{LIMITE_DA_OBSERVACAO}</span>
          </div>
        </div>
      )}

      <Button type="button" className="h-11 w-full" disabled={!mudou || definir.isPending} onClick={salvar}>
        {definir.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
        {rascunho.modelo === 'nenhum' ? 'Apagar combinado' : 'Salvar combinado'}
      </Button>

      <ResumoDoCombinadoNoPeriodo combinado={combinado} recebido={recebido} clientesNovos={clientesNovos} periodoEhMes={periodoEhMes} />
    </SecaoDaEquipe>
  );
}

function ResumoDoCombinadoNoPeriodo({ combinado, recebido, clientesNovos, periodoEhMes }: {
  combinado: Combinado | null; recebido: number; clientesNovos: number; periodoEhMes: boolean;
}) {
  if (!combinado) return null;
  if (combinado.modelo === 'porcentagem' && combinado.percentual_profissional !== null) {
    const partes = repartoDaPorcentagem(recebido, combinado.percentual_profissional);
    return (
      <div className="space-y-1.5 rounded-xl border border-dashed p-3" data-testid="resumo-do-combinado">
        <p className="text-xs font-semibold">Neste período, sobre {reais(recebido)} recebidos</p>
        <LinhaDeValor rotulo={`Fica com o profissional (${textoDoPercentual(combinado.percentual_profissional)})`} valor={reais(partes.profissional)} />
        <LinhaDeValor rotulo={`Fica com a clínica (${textoDoPercentual(Math.round((100 - combinado.percentual_profissional) * 100) / 100)})`} valor={reais(partes.clinica)} />
        <p className="text-[10px] leading-snug text-muted-foreground">
          Conta feita sobre vendas confirmadas e sessões cobradas na hora. Convênio fica de fora.
        </p>
      </div>
    );
  }
  if (combinado.modelo === 'aluguel' && combinado.aluguel_mensal !== null) {
    return (
      <div className="space-y-1.5 rounded-xl border border-dashed p-3" data-testid="resumo-do-combinado">
        <LinhaDeValor rotulo="Aluguel combinado por mês" valor={reais(combinado.aluguel_mensal)} forte />
        <p className="text-[10px] leading-snug text-muted-foreground">
          O aluguel é um valor fixo: não muda com o que a pessoa recebe. O app não registra se foi pago.
        </p>
      </div>
    );
  }
  if (combinado.modelo === 'troca') {
    const andamento = andamentoDaTroca(clientesNovos, combinado.meta_indicacoes, periodoEhMes);
    return (
      <div className="space-y-1.5 rounded-xl border border-dashed p-3" data-testid="resumo-do-combinado">
        <LinhaDeValor rotulo="Clientes novos no período" valor={andamento.texto} forte />
        {andamento.pct !== null && <BarraDeProgresso pct={andamento.pct} rotulo="Andamento da meta de clientes novos" />}
        {andamento.atingiu && <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">Meta do mês atingida.</p>}
        <p className="text-[10px] leading-snug text-muted-foreground">
          Contamos os clientes novos que entraram com essa pessoa no período. O app ainda não tem um registro de indicações feito à mão.
        </p>
      </div>
    );
  }
  return null;
}
