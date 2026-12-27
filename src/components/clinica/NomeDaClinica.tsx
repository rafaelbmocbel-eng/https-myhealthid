import { useState } from 'react';
import { Building2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { TAMANHO_MAXIMO_DO_NOME, normalizarNomeDaClinica, useSalvarNomeDaClinica } from '@/hooks/useNomeDaClinica';
import type { EquipeClinica } from '@/hooks/useMinhaClinica';

/** O nome da clínica. A equipe toda já o vê no topo de Minha Clínica; só o administrador muda (regra no banco). */
export function NomeDaClinica({ equipe }: { equipe: EquipeClinica }) {
  const { toast } = useToast();
  const salvar = useSalvarNomeDaClinica(equipe.clinica.id);
  const [digitado, setDigitado] = useState<string | null>(null);
  const atual = equipe.clinica.nome;
  const valor = digitado ?? atual;
  const limpo = normalizarNomeDaClinica(valor);
  const podeSalvar = limpo !== '' && limpo !== atual;

  if (!equipe.clinica.sou_dono) return null;

  const guardar = () => {
    if (!podeSalvar || salvar.isPending) return;
    salvar.mutate(valor, {
      onSuccess: () => { setDigitado(null); toast({ title: 'Nome da clínica salvo' }); },
      onError: (e: Error) => toast({ title: 'Não foi possível salvar o nome', description: e.message, variant: 'destructive' }),
    });
  };

  return (
    <Card className="p-4 space-y-3" data-testid="nome-da-clinica">
      <h2 className="text-sm font-bold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
        <Building2 className="h-4 w-4" /> Nome da clínica
      </h2>
      <p className="text-[11px] text-muted-foreground">
        A equipe vê este nome em Minha Clínica e no convite que você envia. O nome que sai nos PDFs é outro: fica em Configurações, na aba Clínica, em Razão social.
      </p>
      <form className="flex flex-col sm:flex-row gap-2" onSubmit={(e) => { e.preventDefault(); guardar(); }}>
        <Input
          aria-label="Nome da clínica" placeholder="Nome da clínica" value={valor}
          maxLength={TAMANHO_MAXIMO_DO_NOME} onChange={(e) => setDigitado(e.target.value)} className="flex-1"
        />
        <Button type="submit" disabled={!podeSalvar || salvar.isPending}>
          {salvar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Salvar nome'}
        </Button>
      </form>
    </Card>
  );
}
