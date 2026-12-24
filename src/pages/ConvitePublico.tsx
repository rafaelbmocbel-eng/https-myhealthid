import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Loader2, LinkIcon } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import LogoIcon from '@/components/LogoIcon';
import CadastroCliente from '@/pages/CadastroCliente';
import {
  codigoDoLink,
  conviteDaResposta,
  tipoDoLink,
  type RespostaDoConvite,
} from '@/lib/convitePublico';

type Situacao =
  | { passo: 'carregando' }
  | { passo: 'invalido' }
  | { passo: 'pronto'; slug: string; convite: NonNullable<ReturnType<typeof conviteDaResposta>>['convite'] };

export default function ConvitePublico() {
  const { codigo: codigoBruto } = useParams<{ codigo: string }>();
  const { search } = useLocation();
  const navigate = useNavigate();
  const [situacao, setSituacao] = useState<Situacao>({ passo: 'carregando' });

  useEffect(() => {
    let ativo = true;
    const codigo = codigoDoLink(codigoBruto);
    const tipo = tipoDoLink(search);
    if (codigo.length < 4) {
      setSituacao({ passo: 'invalido' });
      return;
    }
    setSituacao({ passo: 'carregando' });
    supabase.functions
      .invoke('convite-publico', { body: { codigo } })
      .then(({ data, error }) => {
        if (!ativo) return;
        const lido = error ? null : conviteDaResposta(data as RespostaDoConvite, codigo, tipo);
        setSituacao(lido ? { passo: 'pronto', slug: lido.slug, convite: lido.convite } : { passo: 'invalido' });
      })
      .catch(() => {
        if (ativo) setSituacao({ passo: 'invalido' });
      });
    return () => {
      ativo = false;
    };
  }, [codigoBruto, search]);

  if (situacao.passo === 'carregando') {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Abrindo o convite" />
      </div>
    );
  }

  if (situacao.passo === 'invalido') {
    return (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center bg-background p-6 text-center gap-4">
        <LogoIcon size={48} />
        <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center">
          <LinkIcon className="h-6 w-6 text-muted-foreground" />
        </div>
        <h1 className="text-lg font-bold text-foreground">Este convite não vale mais</h1>
        <p className="text-sm text-muted-foreground max-w-xs">
          O link pode ter sido desligado ou digitado errado. Você ainda pode entrar pelo portal ou pedir um link novo a quem convidou.
        </p>
        <Button className="rounded-xl" onClick={() => navigate('/paciente/login')}>
          Ir para o portal
        </Button>
      </div>
    );
  }

  return <CadastroCliente slug={situacao.slug} convite={situacao.convite} />;
}
