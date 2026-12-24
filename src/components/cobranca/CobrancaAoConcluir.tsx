import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { useCobrancaDaSessao, useRegistrarCobranca } from '@/hooks/useCobranca';
import { format, isToday, parseISO } from '@/lib/dateSafe';
import { formatBRL } from '@/lib/formatBRL';
import {
  avisoDoPacote, erroDaCobranca, formularioInicial, lerValor, montarArgumentos, ORDEM_DAS_FORMAS,
  ORDEM_DOS_MOTIVOS, pacoteAcabando, ROTULO_DA_FORMA, ROTULO_DO_MOTIVO, rotuloDoAtendimento, textoRestantes,
  type CobrancaDaSessao, type FormaDePagamento, type FormularioDaCobranca, type ModoDaCobranca,
} from '@/lib/cobranca';
import { cn } from '@/lib/utils';
import RenovacaoDialog, { type AlvoDaRenovacao } from './RenovacaoDialog';

type Escolha = ModoDaCobranca | 'depois';

interface Props {
  agendamentoId: string | null;
  pacienteId: string | null;
  telefone: string | null;
  onFechar: () => void;
}

function quandoFoi(iso: string): string {
  const d = parseISO(iso);
  return isToday(d) ? `hoje, ${format(d, 'HH:mm')}` : format(d, 'dd/MM, HH:mm');
}

function FormaDoPagamento({ valor, onChange, nome }: { valor: FormaDePagamento; onChange: (f: FormaDePagamento) => void; nome: string }) {
  return (
    <div role="group" aria-label={`Forma de pagamento: ${nome}`} className="flex flex-wrap gap-2">
      {ORDEM_DAS_FORMAS.map(f => (
        <button
          key={f}
          type="button"
          aria-pressed={valor === f}
          onClick={() => onChange(f)}
          className={cn(
            'min-h-11 px-4 rounded-full border text-sm font-semibold transition-colors',
            valor === f ? 'bg-primary text-primary-foreground border-primary' : 'bg-card text-primary border-border hover:bg-primary/5',
          )}
        >
          {ROTULO_DA_FORMA[f]}
        </button>
      ))}
    </div>
  );
}

function Opcao({ id, titulo, texto, escolhida, children }: {
  id: Escolha; titulo: string; texto: string; escolhida: boolean; children?: React.ReactNode;
}) {
  return (
    <div className={cn('rounded-xl border p-3 flex flex-col gap-3 transition-colors', escolhida ? 'border-primary bg-primary/5' : 'border-border bg-card')}>
      <div className="flex items-start gap-3">
        <RadioGroupItem value={id} id={`cobranca-${id}`} className="mt-0.5 shrink-0" />
        <Label htmlFor={`cobranca-${id}`} className="flex flex-col gap-0.5 cursor-pointer min-h-6">
          <span className="text-sm font-bold text-foreground">{titulo}</span>
          <span className="text-xs font-normal leading-relaxed text-muted-foreground">{texto}</span>
        </Label>
      </div>
      {escolhida && children ? <div className="pl-8 flex flex-col gap-3">{children}</div> : null}
    </div>
  );
}

function CobrancaDialog({ agendamentoId, dados, onFechar }: { agendamentoId: string; dados: CobrancaDaSessao; onFechar: () => void }) {
  const { toast } = useToast();
  const registrar = useRegistrarCobranca();
  const [escolha, setEscolha] = useState<Escolha | null>(null);
  const [form, setForm] = useState<FormularioDaCobranca>(() => formularioInicial(dados.preco));
  const [erro, setErro] = useState<string | null>(null);

  const mudar = (parte: Partial<FormularioDaCobranca>) => { setForm(f => ({ ...f, ...parte })); setErro(null); };

  const nSessoes = Number(form.sessoes);
  const valorDoPacote = lerValor(form.valorDoPacote);
  const cadaSessao = valorDoPacote && Number.isInteger(nSessoes) && nSessoes > 0 ? valorDoPacote / nSessoes : null;

  const detalheDoPacote = valorDoPacote && nSessoes > 0
    ? `${nSessoes} sessões por ${formatBRL(valorDoPacote)}${cadaSessao ? ` (${formatBRL(cadaSessao)} cada)` : ''}. Esta sessão já conta como a primeira.`
    : 'Esta sessão já conta como a primeira do pacote.';

  const confirmar = async () => {
    if (!escolha) { setErro('Escolha como foi a cobrança.'); return; }
    if (escolha === 'depois') {
      toast({ title: 'Fica na lista da tela Hoje', description: 'A sessão aparece em "Sessões sem cobrança" até alguém registrar.' });
      onFechar();
      return;
    }
    const montado = montarArgumentos(agendamentoId, { ...form, modo: escolha });
    if (montado.ok === false) { setErro(montado.erro); return; }
    try {
      await registrar.mutateAsync(montado.args);
    } catch (e) {
      setErro(erroDaCobranca(e instanceof Error ? e.message : null));
      return;
    }
    const { args } = montado;
    if (escolha === 'avulsa') toast({ title: 'Cobrança registrada', description: `${formatBRL(args.p_valor)} no ${ROTULO_DA_FORMA[form.forma]}.` });
    else if (escolha === 'pacote') toast({ title: 'Pacote vendido', description: `${args.p_sessoes} sessões. Resta ${(args.p_sessoes ?? 1) - 1} de ${args.p_sessoes}.` });
    else if (escolha === 'convenio') toast({ title: 'Sessão marcada como convênio' });
    else toast({ title: 'Registrado: sem cobrança', description: form.motivo ? ROTULO_DO_MOTIVO[form.motivo] : undefined });
    onFechar();
  };

  const linhaDaSessao = [
    dados.cliente,
    rotuloDoAtendimento(dados.tipo_atendimento),
    quandoFoi(dados.data_inicio),
    dados.profissional,
  ].filter(Boolean).join(' · ');

  return (
    <Dialog open onOpenChange={(aberto) => { if (!aberto) onFechar(); }}>
      <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Sessão concluída</DialogTitle>
          <DialogDescription>{linhaDaSessao}</DialogDescription>
        </DialogHeader>

        <div className="rounded-xl bg-warning/10 px-3 py-2 text-sm text-foreground">
          <strong>Sem pacote com saldo.</strong> Registre agora para a sessão não ficar sem cobrança.
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-bold mb-1">Como foi a cobrança?</legend>
          <RadioGroup value={escolha ?? ''} onValueChange={(v) => { setEscolha(v as Escolha); setErro(null); }} className="gap-2">
            <Opcao id="avulsa" titulo="Sessão avulsa" texto={dados.preco?.valor_sessao ? 'Valor que você usou da última vez. Você pode mudar.' : 'Digite o valor e como foi pago.'} escolhida={escolha === 'avulsa'}>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="cobranca-valor">Valor (R$)</Label>
                <Input id="cobranca-valor" inputMode="decimal" className="min-h-11 max-w-[11rem]" placeholder="0,00" value={form.valor} onChange={e => mudar({ valor: e.target.value })} />
              </div>
              <FormaDoPagamento valor={form.forma} onChange={f => mudar({ forma: f })} nome="sessão avulsa" />
              <label className="flex items-center gap-2 text-xs text-muted-foreground min-h-11">
                <Checkbox checked={form.guardarComoPadrao} onCheckedChange={v => mudar({ guardarComoPadrao: v === true })} />
                Usar este valor nas próximas sessões
              </label>
            </Opcao>

            <Opcao id="pacote" titulo="Vender um pacote" texto={detalheDoPacote} escolhida={escolha === 'pacote'}>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="cobranca-sessoes">Sessões</Label>
                  <Input id="cobranca-sessoes" inputMode="numeric" className="min-h-11" value={form.sessoes} onChange={e => mudar({ sessoes: e.target.value.replace(/\D/g, '').slice(0, 3) })} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="cobranca-valor-pacote">Valor do pacote (R$)</Label>
                  <Input id="cobranca-valor-pacote" inputMode="decimal" className="min-h-11" placeholder="0,00" value={form.valorDoPacote} onChange={e => mudar({ valorDoPacote: e.target.value })} />
                </div>
              </div>
              <FormaDoPagamento valor={form.forma} onChange={f => mudar({ forma: f })} nome="pacote" />
              <label className="flex items-center gap-2 text-xs text-muted-foreground min-h-11">
                <Checkbox checked={form.guardarComoPadrao} onCheckedChange={v => mudar({ guardarComoPadrao: v === true })} />
                Usar estes valores nos próximos pacotes
              </label>
            </Opcao>

            <Opcao id="convenio" titulo="Convênio" texto="CASSI ou outro plano. A sessão fica marcada como convênio." escolhida={escolha === 'convenio'}>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="cobranca-plano">Nome do plano (opcional)</Label>
                <Input id="cobranca-plano" className="min-h-11" placeholder="Ex.: CASSI" maxLength={80} value={form.plano} onChange={e => mudar({ plano: e.target.value })} />
              </div>
            </Opcao>

            <Opcao id="sem_cobranca" titulo="Sem cobrança" texto="Escolha o motivo: avaliação gratuita, cortesia ou reposição de falta." escolhida={escolha === 'sem_cobranca'}>
              <div role="group" aria-label="Motivo" className="flex flex-wrap gap-2">
                {ORDEM_DOS_MOTIVOS.map(m => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={form.motivo === m}
                    onClick={() => mudar({ motivo: m })}
                    className={cn(
                      'min-h-11 px-4 rounded-full border text-sm font-semibold transition-colors',
                      form.motivo === m ? 'bg-primary text-primary-foreground border-primary' : 'bg-card text-primary border-border hover:bg-primary/5',
                    )}
                  >
                    {ROTULO_DO_MOTIVO[m]}
                  </button>
                ))}
              </div>
            </Opcao>

            <Opcao id="depois" titulo="Cobrar depois" texto="A sessão fica na lista “Sessões sem cobrança” da tela Hoje até alguém registrar." escolhida={escolha === 'depois'} />
          </RadioGroup>
        </fieldset>

        {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="ghost" className="min-h-11" onClick={onFechar} disabled={registrar.isPending}>
            Decidir depois
          </Button>
          <Button type="button" className="min-h-11" onClick={confirmar} disabled={registrar.isPending}>
            {registrar.isPending ? 'Registrando…' : 'Registrar cobrança'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AvisoDoPacote({ dados, onRenovar, onFechar }: { dados: CobrancaDaSessao; onRenovar: () => void; onFechar: () => void }) {
  const pacote = dados.pacote;
  const aoFechar = useRef(onFechar);
  aoFechar.current = onFechar;
  useEffect(() => {
    const timer = window.setTimeout(() => aoFechar.current(), 30_000);
    return () => window.clearTimeout(timer);
  }, []);
  if (!pacote) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-3 bottom-24 sm:bottom-6 sm:left-auto sm:right-6 sm:w-[26rem] z-[60] rounded-2xl border border-border bg-card p-4 shadow-lg flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sessão concluída</span>
        <span className="inline-flex items-center min-h-6 px-2.5 rounded-full text-xs font-semibold bg-warning/15 text-amber-900 dark:text-amber-200">Acabando</span>
      </div>
      <p className="text-sm text-foreground">
        <strong>{pacote.nome}{dados.cliente ? ` de ${dados.cliente}` : ''}:</strong>{' '}
        {pacote.restantes > 0 ? `resta ${textoRestantes(pacote.restantes, pacote.total)}.` : avisoDoPacote(pacote)}
      </p>
      <div className="flex gap-2">
        <Button type="button" className="min-h-11 flex-1" onClick={onRenovar}>Oferecer renovação</Button>
        <Button type="button" variant="outline" className="min-h-11" onClick={onFechar}>Agora não</Button>
      </div>
    </div>
  );
}

/**
 * Entra logo depois de concluir uma sessão: pede a cobrança se o cliente não tem pacote,
 * ou avisa quando o pacote está nas últimas sessões. Nada é enviado ao cliente sem o profissional tocar.
 */
export default function CobrancaAoConcluir({ agendamentoId, pacienteId, telefone, onFechar }: Props) {
  const { toast } = useToast();
  const { data, error } = useCobrancaDaSessao(agendamentoId);
  const [renovar, setRenovar] = useState<AlvoDaRenovacao | null>(null);
  const jaAvisou = useRef<string | null>(null);
  const aoFechar = useRef(onFechar);
  aoFechar.current = onFechar;

  useEffect(() => {
    if (!agendamentoId) return;
    if (error) { aoFechar.current(); return; }
    if (!data || jaAvisou.current === agendamentoId) return;
    if (data.estado === 'registrada') { jaAvisou.current = agendamentoId; aoFechar.current(); return; }
    if (data.estado === 'pacote' && data.pacote && !pacoteAcabando(data.pacote)) {
      jaAvisou.current = agendamentoId;
      toast({ title: 'Sessão descontada do pacote', description: avisoDoPacote(data.pacote) });
      aoFechar.current();
    }
  }, [agendamentoId, data, error, toast]);

  if (!agendamentoId) return null;
  if (!data) {
    return error ? null : <Skeleton className="fixed bottom-24 right-6 h-10 w-40 rounded-full z-[60]" aria-label="Conferindo a cobrança" />;
  }

  if (data.estado === 'pendente') {
    return <CobrancaDialog agendamentoId={agendamentoId} dados={data} onFechar={onFechar} />;
  }

  if (data.estado === 'pacote' && data.pacote && pacoteAcabando(data.pacote)) {
    const pacote = data.pacote;
    const abrirRenovacao = () => {
      if (!pacienteId) { onFechar(); return; }
      setRenovar({
        pacienteId,
        cliente: data.cliente ?? 'cliente',
        telefone,
        restantes: pacote.restantes,
        total: pacote.total,
        ultimoPacote: pacote.nome,
        preco: data.preco,
      });
    };
    return (
      <>
        {!renovar && <AvisoDoPacote dados={data} onRenovar={abrirRenovacao} onFechar={onFechar} />}
        <RenovacaoDialog alvo={renovar} onFechar={() => { setRenovar(null); onFechar(); }} />
      </>
    );
  }

  return null;
}
