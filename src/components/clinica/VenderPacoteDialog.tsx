import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { FORMAS_PAGAMENTO, lerValor, mensagemDeErro, reais, type FormaPagamento } from '@/lib/clinica/agendaClinica';

export interface AlvoDoPacote { terapeutaId: string; profissionalNome: string; pacienteId: string; clienteNome: string }

type Rpc = (nome: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: Error | null }>;
const rpc: Rpc = (nome, args) => (supabase as unknown as { rpc: Rpc }).rpc(nome, args);

/** A Recepção vende um pacote de sessões: o pacote e a venda são criados juntos pelo banco. */
export default function VenderPacoteDialog({ alvo, onClose, onSalvo }: { alvo: AlvoDoPacote | null; onClose: () => void; onSalvo: () => void }) {
  const { toast } = useToast();
  const [nome, setNome] = useState('Pacote');
  const [sessoes, setSessoes] = useState('10');
  const [valor, setValor] = useState('');
  const [forma, setForma] = useState<FormaPagamento>('pix');
  const [pago, setPago] = useState(true);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (alvo) {
      setNome('Pacote');
      setSessoes('10');
      setValor('');
      setForma('pix');
      setPago(true);
    }
  }, [alvo]);

  const qtd = Number.parseInt(sessoes, 10);
  const numero = lerValor(valor);
  const valido = !!alvo && Number.isFinite(qtd) && qtd >= 1 && qtd <= 200 && numero !== null;

  const salvar = async () => {
    if (!alvo || !valido) return;
    setSalvando(true);
    const { error } = await rpc('clinica_vender_pacote', {
      p_terapeuta: alvo.terapeutaId, p_paciente: alvo.pacienteId, p_nome: nome, p_sessoes: qtd,
      p_valor: numero, p_forma: forma, p_pago: pago,
    });
    setSalvando(false);
    if (error) {
      toast({ title: 'Não foi possível vender o pacote', description: mensagemDeErro(error), variant: 'destructive' });
      return;
    }
    toast({ title: pago ? 'Pacote vendido e pago ✅' : 'Pacote vendido (a receber)' });
    onSalvo();
    onClose();
  };

  return (
    <Dialog open={!!alvo} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Vender pacote</DialogTitle>
          <DialogDescription>{alvo ? `${alvo.clienteNome} · ${alvo.profissionalNome}` : ''}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="pacote-nome">Nome do pacote</Label>
            <Input id="pacote-nome" value={nome} onChange={(e) => setNome(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="pacote-sessoes">Sessões</Label>
              <Input id="pacote-sessoes" inputMode="numeric" value={sessoes} onChange={(e) => setSessoes(e.target.value.replace(/\D/g, ''))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pacote-valor">Valor total (R$)</Label>
              <Input id="pacote-valor" inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => setValor(e.target.value)} />
            </div>
          </div>
          {numero !== null && qtd > 0 && (
            <p className="text-[11px] text-muted-foreground">{reais(numero / qtd)} por sessão</p>
          )}
          <div className="space-y-1">
            <Label>Forma</Label>
            <Select value={forma} onValueChange={(v) => setForma(v as FormaPagamento)}>
              <SelectTrigger aria-label="Forma de pagamento do pacote"><SelectValue /></SelectTrigger>
              <SelectContent>{FORMAS_PAGAMENTO.map((f) => <SelectItem key={f.id} value={f.id}>{f.rotulo}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Situação do pagamento do pacote">
            <Button type="button" role="radio" aria-checked={pago} variant={pago ? 'default' : 'outline'} size="sm" onClick={() => setPago(true)}>Pago agora</Button>
            <Button type="button" role="radio" aria-checked={!pago} variant={!pago ? 'default' : 'outline'} size="sm" onClick={() => setPago(false)}>Cobrar depois</Button>
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={onClose}>Fechar</Button>
          <Button onClick={salvar} disabled={salvando || !valido}>
            {salvando && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}Vender pacote
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
