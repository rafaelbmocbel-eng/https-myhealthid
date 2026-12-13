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
import { FORMAS_PAGAMENTO, lerValor, mensagemDeErro, type FormaPagamento } from '@/lib/clinica/agendaClinica';

export interface AlvoDaVenda {
  terapeutaId: string;
  profissionalNome: string;
  pacienteId: string | null;
  clienteNome: string;
  agendamentoId: string | null;
  servicoSugerido: string;
}

interface Props {
  alvo: AlvoDaVenda | null;
  onClose: () => void;
  onSalvo: () => void;
}

/** Registrar a venda de um atendimento: a Recepção, o administrador ou o profissional, sempre pelo profissional que atende. */
export default function VendaRapidaDialog({ alvo, onClose, onSalvo }: Props) {
  const { toast } = useToast();
  const [servico, setServico] = useState('');
  const [valor, setValor] = useState('');
  const [forma, setForma] = useState<FormaPagamento>('pix');
  const [pagoAgora, setPagoAgora] = useState(true);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (alvo) {
      setServico(alvo.servicoSugerido);
      setValor('');
      setForma('pix');
      setPagoAgora(true);
    }
  }, [alvo]);

  const numero = lerValor(valor);

  const salvar = async () => {
    if (!alvo || numero === null || !servico.trim()) return;
    setSalvando(true);
    try {
      const { error } = await supabase.from('vendas').insert({
        terapeuta_id: alvo.terapeutaId,
        paciente_id: alvo.pacienteId,
        cliente_nome: alvo.clienteNome,
        agendamento_id: alvo.agendamentoId,
        servico: servico.trim(),
        quantidade: 1,
        valor_unitario: numero,
        valor_total: numero,
        forma_pagamento: forma,
        status: pagoAgora ? 'confirmado' : 'pendente',
      });
      if (error) throw error;
      toast({ title: pagoAgora ? 'Pagamento registrado ✅' : 'Cobrança registrada (pendente)' });
      onSalvo();
      onClose();
    } catch (err) {
      toast({ title: 'Não foi possível registrar', description: mensagemDeErro(err), variant: 'destructive' });
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={!!alvo} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Receber</DialogTitle>
          <DialogDescription>{alvo ? `${alvo.clienteNome} · ${alvo.profissionalNome}` : ''}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="venda-servico">Serviço</Label>
            <Input id="venda-servico" value={servico} onChange={(e) => setServico(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="venda-valor">Valor (R$)</Label>
              <Input id="venda-valor" inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => setValor(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Forma</Label>
              <Select value={forma} onValueChange={(v) => setForma(v as FormaPagamento)}>
                <SelectTrigger aria-label="Forma de pagamento"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {FORMAS_PAGAMENTO.map((f) => <SelectItem key={f.id} value={f.id}>{f.rotulo}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Situação do pagamento">
            <Button type="button" role="radio" aria-checked={pagoAgora} variant={pagoAgora ? 'default' : 'outline'} size="sm" onClick={() => setPagoAgora(true)}>Pago agora</Button>
            <Button type="button" role="radio" aria-checked={!pagoAgora} variant={!pagoAgora ? 'default' : 'outline'} size="sm" onClick={() => setPagoAgora(false)}>Cobrar depois</Button>
          </div>
          <p className="text-[10px] text-muted-foreground">
            Depois de confirmada, a venda não muda de valor nem de forma de pagamento. Para corrigir, cancele com motivo e registre de novo.
          </p>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={onClose}>Fechar</Button>
          <Button onClick={salvar} disabled={salvando || numero === null || !servico.trim()}>
            {salvando && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}Registrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
