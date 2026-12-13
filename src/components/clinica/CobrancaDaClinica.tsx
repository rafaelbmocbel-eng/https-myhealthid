import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { mensagemDeErro } from '@/lib/clinica/agendaClinica';

interface Dados { pix_chave: string | null; pix_tipo: string | null; pix_nome: string | null; link_cartao: string | null }

type Rpc = (nome: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: Error | null }>;
const rpc: Rpc = (nome, args) => (supabase as unknown as { rpc: Rpc }).rpc(nome, args);

const TIPOS_PIX = ['CNPJ', 'CPF', 'E-mail', 'Telefone', 'Chave aleatória'];

/** O administrador cadastra o Pix e o link de cartão da clínica: é para eles que a cobrança manda o cliente pagar. */
export default function CobrancaDaClinica() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [form, setForm] = useState<Dados>({ pix_chave: '', pix_tipo: 'CNPJ', pix_nome: '', link_cartao: '' });
  const [salvando, setSalvando] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['clinica-dados-cobranca'],
    queryFn: async () => {
      const { data, error } = await rpc('clinica_dados_cobranca');
      if (error) throw error;
      return ((data as Dados[] | null) ?? [])[0] ?? null;
    },
  });

  useEffect(() => {
    if (data) setForm({ pix_chave: data.pix_chave ?? '', pix_tipo: data.pix_tipo ?? 'CNPJ', pix_nome: data.pix_nome ?? '', link_cartao: data.link_cartao ?? '' });
  }, [data]);

  const salvar = async () => {
    setSalvando(true);
    const { error } = await rpc('clinica_salvar_cobranca', {
      p_pix_chave: form.pix_chave, p_pix_tipo: form.pix_tipo, p_pix_nome: form.pix_nome, p_link_cartao: form.link_cartao,
    });
    setSalvando(false);
    if (error) {
      toast({ title: 'Não foi possível salvar', description: mensagemDeErro(error), variant: 'destructive' });
      return;
    }
    toast({ title: 'Dados de cobrança salvos ✅' });
    qc.invalidateQueries({ queryKey: ['clinica-dados-cobranca'] });
  };

  return (
    <section className="rounded-2xl border bg-card p-4 space-y-3" aria-label="Cobrança da clínica">
      <div className="flex items-center gap-2">
        <Wallet className="h-4 w-4 text-primary" />
        <h2 className="text-sm font-bold">Cobrança da clínica</h2>
      </div>
      <p className="text-xs text-muted-foreground">
        A recepção e os profissionais mandam a cobrança ao cliente com estes dados. Use a conta da clínica: assim todo pagamento cai no mesmo lugar.
      </p>
      {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : (
        <div className="space-y-2">
          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <Label>Tipo</Label>
              <Select value={form.pix_tipo ?? 'CNPJ'} onValueChange={(v) => setForm((f) => ({ ...f, pix_tipo: v }))}>
                <SelectTrigger aria-label="Tipo da chave Pix"><SelectValue /></SelectTrigger>
                <SelectContent>{TIPOS_PIX.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1 col-span-2">
              <Label htmlFor="cob-pix">Chave Pix</Label>
              <Input id="cob-pix" value={form.pix_chave ?? ''} onChange={(e) => setForm((f) => ({ ...f, pix_chave: e.target.value }))} />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="cob-nome">Favorecido (nome que aparece no Pix)</Label>
            <Input id="cob-nome" value={form.pix_nome ?? ''} onChange={(e) => setForm((f) => ({ ...f, pix_nome: e.target.value }))} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cob-link">Link de pagamento por cartão (opcional)</Label>
            <Input id="cob-link" placeholder="https://" value={form.link_cartao ?? ''} onChange={(e) => setForm((f) => ({ ...f, link_cartao: e.target.value }))} />
          </div>
          <Button size="sm" onClick={salvar} disabled={salvando}>
            {salvando && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}Salvar
          </Button>
        </div>
      )}
    </section>
  );
}
