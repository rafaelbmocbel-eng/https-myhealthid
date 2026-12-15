import { useState } from 'react';
import { Loader2, MapPin } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { TAMANHO_MAXIMO_DO_ENDERECO, useEnderecoDaClinica, useSalvarEnderecoDaClinica } from '@/hooks/useEnderecoDaClinica';
import type { EquipeClinica } from '@/hooks/useMinhaClinica';

/** A clínica atende num endereço só. A equipe toda vê; só o administrador altera. */
export function EnderecoDaClinica({ equipe }: { equipe: EquipeClinica }) {
  const { toast } = useToast();
  const clinicaId = equipe.clinica.id;
  const souAdministrador = equipe.clinica.sou_dono;
  const { data, isLoading, isError } = useEnderecoDaClinica(clinicaId);
  const salvar = useSalvarEnderecoDaClinica(clinicaId);
  const [digitado, setDigitado] = useState<string | null>(null);
  const atual = data ?? '';
  const valor = digitado ?? atual;
  const mudou = valor.trim() !== atual.trim();

  const guardar = () => {
    salvar.mutate(valor, {
      onSuccess: () => { setDigitado(null); toast({ title: 'Endereço salvo' }); },
      onError: (e: Error) => toast({ title: 'Não foi possível salvar o endereço', description: e.message, variant: 'destructive' }),
    });
  };

  return (
    <Card className="p-4 space-y-3" data-testid="endereco-da-clinica">
      <h2 className="text-sm font-bold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
        <MapPin className="h-4 w-4" /> Endereço da clínica
      </h2>
      {isLoading && <div className="flex justify-center py-3"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>}
      {isError && <p className="text-sm text-destructive">Não consegui carregar o endereço agora. Tente de novo em instantes.</p>}
      {!isLoading && !isError && !souAdministrador && (
        <p className="text-sm">{atual || <span className="text-muted-foreground">O administrador ainda não cadastrou o endereço da clínica.</span>}</p>
      )}
      {!isLoading && !isError && souAdministrador && (
        <div className="space-y-2">
          <p className="text-[11px] text-muted-foreground">
            Toda a agenda da clínica acontece neste endereço. Para dividir o espaço (musculação, pilates, hidroterapia, consultórios...), use os setores abaixo.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <Input
              aria-label="Endereço da clínica" placeholder="Rua, número, bairro, cidade" value={valor}
              maxLength={TAMANHO_MAXIMO_DO_ENDERECO} onChange={(e) => setDigitado(e.target.value)} className="flex-1"
            />
            <Button onClick={guardar} disabled={!mudou || salvar.isPending}>
              {salvar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Salvar endereço'}
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
