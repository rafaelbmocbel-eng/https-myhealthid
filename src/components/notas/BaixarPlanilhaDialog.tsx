import { useState } from 'react';
import { FileSpreadsheet, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { buscarPlanilha } from '@/hooks/useNotasFiscais';
import { mensagemDeErro, reais } from '@/lib/clinica/agendaClinica';
import { hojeLocalISO } from '@/lib/dataLocal';
import { baixarBlob } from '@/lib/pdf/entrega';
import { formatarDia, mesPorExtensoComMaiuscula } from '@/lib/notasFiscais/meses';
import { montarPlanilha, nomeDoArquivo, rotuloDaForma } from '@/lib/notasFiscais/planilha';
import { ROTULO_DA_SITUACAO, nomeDoCliente, pluralizar } from '@/lib/notasFiscais/regras';
import type { CobrancaDoMes } from '@/lib/notasFiscais/tipos';

interface Props {
  aberto: boolean;
  onClose: () => void;
  mes: string;
  /** Cobranças do mês que a tela está mostrando (já com o filtro de profissional). */
  itens: CobrancaDoMes[];
  profissional: { id: string; nome: string } | null;
  clinicaToda: boolean;
}

const LINHAS_DA_PREVIA = 3;

export default function BaixarPlanilhaDialog({ aberto, onClose, mes, itens, profissional, clinicaToda }: Props) {
  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent
        semFolha onOpenAutoFocus={(e) => e.preventDefault()}
        className="flex h-[100dvh] max-h-[100dvh] w-full max-w-lg flex-col gap-0 overflow-hidden rounded-none p-0 sm:h-auto sm:max-h-[94dvh] sm:w-[calc(100%-2rem)] sm:rounded-lg [&>button]:top-[calc(env(safe-area-inset-top,0px)+0.75rem)] sm:[&>button]:top-3"
      >
        {aberto && <Conteudo mes={mes} itens={itens} profissional={profissional} clinicaToda={clinicaToda} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function Conteudo({ mes, itens, profissional, clinicaToda, onClose }: Omit<Props, 'aberto'>) {
  const { toast } = useToast();
  const [somenteFaltando, setSomenteFaltando] = useState(false);
  const [incluirCpf, setIncluirCpf] = useState(false);
  const [baixando, setBaixando] = useState(false);

  const faltando = itens.filter((c) => c.situacao === 'falta');
  const linhas = somenteFaltando ? faltando : itens;
  const escopo = profissional ? profissional.nome : clinicaToda ? 'clínica toda' : 'suas cobranças';

  const baixar = async () => {
    setBaixando(true);
    try {
      const dados = await buscarPlanilha({ mes, profissionalId: profissional?.id ?? null, somenteFaltando, incluirCpf });
      const modelo = montarPlanilha(dados, { incluirCpf, somenteFaltando, profissional: profissional?.nome ?? null, geradaEm: hojeLocalISO() });
      const { gerarPlanilhaXlsx } = await import('@/lib/notasFiscais/xlsx');
      baixarBlob(await gerarPlanilhaXlsx(modelo), modelo.arquivo);
      toast({ title: 'Planilha pronta', description: `${pluralizar(modelo.linhas.length, 'cobrança', 'cobranças')} em ${modelo.arquivo}.` });
      onClose();
    } catch (err) {
      toast({ title: 'Não foi possível baixar a planilha', description: mensagemDeErro(err), variant: 'destructive' });
    } finally {
      setBaixando(false);
    }
  };

  return (
    <>
      <DialogHeader className="shrink-0 border-b border-border/60 px-4 py-3" style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}>
        <DialogTitle className="flex items-center gap-2 text-base"><FileSpreadsheet className="h-5 w-5 text-primary" aria-hidden="true" />Planilha para a contabilidade</DialogTitle>
        <DialogDescription className="text-xs">{`${mesPorExtensoComMaiuscula(mes)} · ${escopo}`}</DialogDescription>
      </DialogHeader>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4">
        <RadioGroup
          aria-label="O que entra na planilha" className="gap-2"
          value={somenteFaltando ? 'faltando' : 'todas'} onValueChange={(v) => setSomenteFaltando(v === 'faltando')}
        >
          {[
            { id: 'todas', texto: 'Todas as cobranças pagas do mês', qtd: itens.length },
            { id: 'faltando', texto: 'Só as que faltam nota', qtd: faltando.length },
          ].map((o) => (
            <label
              key={o.id} htmlFor={`planilha-${o.id}`}
              className="flex min-h-[52px] cursor-pointer items-center gap-3 rounded-xl border bg-background px-3.5 py-2 text-sm font-medium has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5"
            >
              <RadioGroupItem id={`planilha-${o.id}`} value={o.id} className="h-5 w-5" />
              <span>{o.texto} · {o.qtd}</span>
            </label>
          ))}
        </RadioGroup>

        <div className="space-y-1.5">
          <div className="flex min-h-14 items-center justify-between gap-3 rounded-xl border bg-background px-3.5">
            <Label htmlFor="planilha-cpf" className="flex-1 cursor-pointer text-sm font-semibold">Incluir o CPF do cliente</Label>
            <Switch id="planilha-cpf" checked={incluirCpf} onCheckedChange={setIncluirCpf} />
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            O CPF é dado pessoal e sai do app dentro da planilha. Ligue só se a contabilidade precisar. Onde o cliente não tem CPF cadastrado, a célula fica em branco.
          </p>
        </div>

        <section aria-label="Como fica" className="space-y-2">
          <h3 className="text-sm font-semibold">Como fica</h3>
          <div className="overflow-x-auto rounded-xl border">
            <table className="table w-full min-w-[320px] border-collapse text-xs">
              <thead className="bg-muted/60 text-left">
                <tr>
                  <th scope="col" className="px-2.5 py-2 font-semibold">Data</th>
                  <th scope="col" className="px-2.5 py-2 font-semibold">Cliente</th>
                  <th scope="col" className="px-2.5 py-2 text-right font-semibold">Valor (R$)</th>
                  <th scope="col" className="px-2.5 py-2 font-semibold">Situação</th>
                </tr>
              </thead>
              <tbody>
                {linhas.slice(0, LINHAS_DA_PREVIA).map((c) => (
                  <tr key={c.venda_id} className="border-t">
                    <td className="px-2.5 py-2 tabular-nums">{formatarDia(c.data)}</td>
                    <td className="max-w-[9rem] truncate px-2.5 py-2" title={`${nomeDoCliente(c)} · ${rotuloDaForma(c.forma)}`}>{nomeDoCliente(c)}</td>
                    <td className="px-2.5 py-2 text-right tabular-nums">{reais(c.valor).replace(/^R\$\s?/, '')}</td>
                    <td className="px-2.5 py-2">{ROTULO_DA_SITUACAO[c.situacao]}</td>
                  </tr>
                ))}
                {linhas.length === 0 && (
                  <tr><td colSpan={4} className="px-2.5 py-3 text-center text-muted-foreground">Nenhuma cobrança com essa escolha.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          {linhas.length > 0 && (
            <p className="text-xs text-muted-foreground">Mostrando {Math.min(LINHAS_DA_PREVIA, linhas.length)} de {linhas.length} {linhas.length === 1 ? 'linha' : 'linhas'}.</p>
          )}
        </section>

        <p className="text-xs text-muted-foreground">
          <span className="font-mono">{nomeDoArquivo(mes)}</span> · abre no Excel e no Google Planilhas
        </p>
      </div>

      <div className="shrink-0 space-y-2 border-t border-border/60 px-4 pt-3" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
        <Button type="button" className="h-12 w-full gap-2" disabled={baixando || linhas.length === 0} onClick={baixar}>
          {baixando && <Loader2 className="animate-spin" aria-hidden="true" />}
          Baixar planilha · {pluralizar(linhas.length, 'cobrança', 'cobranças')}
        </Button>
        <p className="text-center text-xs text-muted-foreground">O app guarda quem baixou a planilha e quando.</p>
      </div>
    </>
  );
}
