import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, FileText, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { mensagemDeErro } from '@/lib/clinica/agendaClinica';
import { SERVICOS_SUGERIDOS, type ServicoFiscal } from '@/lib/notaFiscal';
import { cn } from '@/lib/utils';

interface Config {
  cnpj: string | null; razao_social: string | null; inscricao_municipal: string | null; codigo_municipio: string;
  regime: string; ambiente: string; ativo: boolean; servicos: Record<string, ServicoFiscal>; emissor: string; tem_token: boolean;
}

type Rpc = (nome: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: Error | null }>;
const rpc: Rpc = (nome, args) => (supabase as unknown as { rpc: Rpc }).rpc(nome, args);

function servicosIniciais(salvos: Record<string, ServicoFiscal> | undefined): Record<string, ServicoFiscal> {
  const r: Record<string, ServicoFiscal> = {};
  for (const s of SERVICOS_SUGERIDOS) r[s.area] = salvos?.[s.area] ?? { ...s.sugestao };
  return r;
}

/**
 * Cadastro fiscal de quem emite as notas (o administrador da clínica ou quem atende sozinho). Membros e Recepção não
 * veem: o servidor recusa e o quadro não aparece.
 */
export default function ConfigNotaFiscal() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [cnpj, setCnpj] = useState('');
  const [razao, setRazao] = useState('');
  const [im, setIm] = useState('');
  const [regime, setRegime] = useState('simples_nacional');
  const [producao, setProducao] = useState(false);
  const [ativo, setAtivo] = useState(false);
  const [servicos, setServicos] = useState<Record<string, ServicoFiscal>>(servicosIniciais(undefined));
  const [chave, setChave] = useState('');
  const [salvando, setSalvando] = useState(false);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['nota-fiscal-config'],
    retry: false,
    queryFn: async () => {
      const { data, error } = await rpc('nota_fiscal_config_ler');
      if (error) throw error;
      return ((data as Config[] | null) ?? [])[0] ?? null;
    },
  });

  useEffect(() => {
    setCnpj(data?.cnpj ?? '');
    setRazao(data?.razao_social ?? '');
    setIm(data?.inscricao_municipal ?? '');
    setRegime(data?.regime ?? 'simples_nacional');
    setProducao(data?.ambiente === 'producao');
    setAtivo(!!data?.ativo);
    setServicos(servicosIniciais(data?.servicos));
  }, [data]);

  if (isError) return null;

  const salvar = async () => {
    setSalvando(true);
    try {
      const limpos = Object.fromEntries(Object.entries(servicos).filter(([, s]) => s.codigo.trim()));
      const { error } = await rpc('nota_fiscal_config_salvar', {
        p_cnpj: cnpj, p_razao_social: razao, p_inscricao_municipal: im, p_regime: regime,
        p_ambiente: producao ? 'producao' : 'homologacao', p_ativo: ativo, p_servicos: limpos,
      });
      if (error) throw error;
      if (chave.trim()) {
        const { error: e2 } = await rpc('nota_fiscal_config_salvar_token', { p_token: chave.trim() });
        if (e2) throw e2;
        setChave('');
      }
      toast({ title: 'Cadastro fiscal salvo ✅' });
      qc.invalidateQueries({ queryKey: ['nota-fiscal-config'] });
    } catch (err) {
      toast({ title: 'Não foi possível salvar', description: mensagemDeErro(err), variant: 'destructive' });
    } finally {
      setSalvando(false);
    }
  };

  return (
    <section className="rounded-xl border" aria-label="Nota fiscal">
      <button type="button" className="w-full flex items-center justify-between p-3" onClick={() => setAberto((v) => !v)} aria-expanded={aberto}>
        <span className="flex items-center gap-2 text-sm font-semibold"><FileText className="h-4 w-4 text-primary" />Nota fiscal</span>
        <span className="flex items-center gap-2 text-[11px] text-muted-foreground">
          {data?.ativo ? (producao ? 'Emissão ativa' : 'Ativa em modo teste') : 'Desligada'}
          <ChevronDown className={cn('h-4 w-4 transition-transform', aberto && 'rotate-180')} />
        </span>
      </button>
      {aberto && (
        <div className="px-3 pb-3 space-y-3">
          {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : (
            <>
              <p className="text-[11px] text-muted-foreground">
                As notas saem neste CNPJ, inclusive as vendas da recepção e da equipe. Confira os códigos com o seu contador.
              </p>
              <div className="grid sm:grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="nf-cnpj">CNPJ</Label>
                  <Input id="nf-cnpj" inputMode="numeric" value={cnpj} onChange={(e) => setCnpj(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="nf-im">Inscrição municipal (Belém)</Label>
                  <Input id="nf-im" value={im} onChange={(e) => setIm(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="nf-razao">Razão social</Label>
                  <Input id="nf-razao" value={razao} onChange={(e) => setRazao(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label>Regime</Label>
                  <Select value={regime} onValueChange={setRegime}>
                    <SelectTrigger aria-label="Regime de impostos"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="simples_nacional">Simples Nacional</SelectItem>
                      <SelectItem value="mei">MEI</SelectItem>
                      <SelectItem value="lucro_presumido">Lucro presumido</SelectItem>
                      <SelectItem value="outro">Outro</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1">
                <p className="text-xs font-semibold">Código do serviço por área</p>
                {SERVICOS_SUGERIDOS.map((s) => (
                  <div key={s.area} className="grid grid-cols-[1fr_90px_1fr] gap-2 items-center">
                    <span className="text-[11px]">{s.rotulo}</span>
                    <Input aria-label={`Código de ${s.rotulo}`} className="h-8 text-xs" value={servicos[s.area]?.codigo ?? ''}
                      onChange={(e) => setServicos((v) => ({ ...v, [s.area]: { ...v[s.area], codigo: e.target.value.replace(/\D/g, '') } }))} />
                    <Input aria-label={`Descrição de ${s.rotulo}`} className="h-8 text-xs" value={servicos[s.area]?.descricao ?? ''}
                      onChange={(e) => setServicos((v) => ({ ...v, [s.area]: { ...v[s.area], descricao: e.target.value } }))} />
                  </div>
                ))}
              </div>

              <div className="space-y-1">
                <Label htmlFor="nf-chave">Chave do emissor (Focus NFe)</Label>
                <Input id="nf-chave" type="password" autoComplete="off"
                  placeholder={data?.tem_token ? 'Chave já cadastrada — preencha só para trocar' : 'Cole aqui a chave da sua conta Focus NFe'}
                  value={chave} onChange={(e) => setChave(e.target.value)} />
                <p className="text-[10px] text-muted-foreground">A chave fica guardada no servidor e não aparece mais na tela.</p>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-lg border p-2">
                <Label htmlFor="nf-producao" className="text-xs">Emitir notas de verdade (desligado = modo teste, sem valor fiscal)</Label>
                <Switch id="nf-producao" checked={producao} onCheckedChange={setProducao} />
              </div>
              <div className="flex items-center justify-between gap-2 rounded-lg border p-2">
                <Label htmlFor="nf-ativo" className="text-xs">Liberar o botão “Emitir nota” nas vendas</Label>
                <Switch id="nf-ativo" checked={ativo} onCheckedChange={setAtivo} />
              </div>

              <Button size="sm" onClick={salvar} disabled={salvando}>
                {salvando && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}Salvar
              </Button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
