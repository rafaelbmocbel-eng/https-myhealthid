import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { corDaDivisao, reaisCurto } from '@/lib/equipeDaClinica/apresentacao';
import {
  etiquetasDaPessoa, nomeDaPessoa, perfilDaPessoa, recebidoDaPessoa, rotuloDoPapel,
} from '@/lib/equipeDaClinica/regras';
import type { PessoaDaEquipe, PessoaDaRecepcao } from '@/lib/equipeDaClinica/tipos';
import { AvatarDaPessoa, BarraDeProgresso, EtiquetaDaEquipe, Mini } from './pecas';

interface Props {
  pessoa: PessoaDaEquipe;
  indice: number;
  /** Parte (em %) do que a equipe recebeu no período. */
  parte: number;
  ehVoce: boolean;
  /** Endereço da ficha da pessoa, já com o período escolhido. */
  para: string;
}

/** Um cartão por pessoa da equipe: o que fez no período, a parte no recebido e o que precisa de atenção. */
export default function CartaoDaPessoa({ pessoa, indice, parte, ehVoce, para }: Props) {
  const nome = `${nomeDaPessoa(pessoa)}${ehVoce ? ' (você)' : ''}`;
  const perfil = perfilDaPessoa(pessoa.perfil);
  return (
    <Link to={para} className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-testid="cartao-da-pessoa">
      <Card className="space-y-3 p-3.5 transition-colors hover:bg-muted/40">
        <div className="flex items-start gap-3">
          <AvatarDaPessoa nome={pessoa.nome} indice={indice} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{nome}</p>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
              <Badge variant={pessoa.papel === 'dono' ? 'default' : 'secondary'} className="text-[10px]">{rotuloDoPapel(pessoa.papel)}</Badge>
              {perfil && <span className="text-[11px] text-muted-foreground">{perfil}</span>}
            </div>
          </div>
          <ChevronRight className="mt-2.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </div>
        <div className="grid grid-cols-4 gap-2">
          <Mini rotulo="Consultas feitas" valor={String(pessoa.feitas)} />
          <Mini rotulo="Clientes novos" valor={String(pessoa.clientes_novos)} />
          <Mini rotulo="Avaliações" valor={String(pessoa.avaliacoes)} />
          <Mini rotulo="Recebido" valor={reaisCurto(recebidoDaPessoa(pessoa))} />
        </div>
        <div className="space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-muted-foreground">Parte do recebido da equipe</span>
            <span className="font-semibold">{parte}%</span>
          </div>
          <BarraDeProgresso pct={parte} cor={corDaDivisao(indice)} rotulo={`Parte de ${nomeDaPessoa(pessoa)} no recebido da equipe`} />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {etiquetasDaPessoa(pessoa).map((e) => <EtiquetaDaEquipe key={e.id} tom={e.tom}>{e.texto}</EtiquetaDaEquipe>)}
        </div>
      </Card>
    </Link>
  );
}

/** A recepção não atende clientes: aparece só com o que registrou (vendas e cobranças de sessão). */
export function CartaoDaRecepcao({ pessoa, indice }: { pessoa: PessoaDaRecepcao; indice: number }) {
  const nome = pessoa.nome?.trim() || 'Recepção sem nome';
  return (
    <Card className="space-y-3 p-3.5" data-testid="cartao-da-recepcao">
      <div className="flex items-start gap-3">
        <AvatarDaPessoa nome={pessoa.nome} indice={indice} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{nome}</p>
          <div className="mt-0.5 flex items-center gap-1.5"><Badge variant="secondary" className="text-[10px]">Recepção</Badge></div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Mini rotulo="Vendas registradas" valor={`${pessoa.vendas_qtd} · ${reaisCurto(pessoa.vendas_valor)}`} />
        <Mini rotulo="Cobranças de sessão registradas" valor={`${pessoa.cobrancas_qtd} · ${reaisCurto(pessoa.cobrancas_valor)}`} />
      </div>
      <p className="text-[10px] leading-snug text-muted-foreground">
        Esse valor já está dentro do recebido de cada profissional; não soma de novo no total da equipe.
      </p>
    </Card>
  );
}
