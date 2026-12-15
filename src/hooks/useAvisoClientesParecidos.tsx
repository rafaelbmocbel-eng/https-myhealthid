import { useCallback, useEffect, useRef, useState } from 'react';
import AvisoClientesParecidos from '@/components/clinica/AvisoClientesParecidos';
import { useAuth } from '@/contexts/AuthContext';
import { buscarClientesParecidos, type ClienteParecido } from '@/lib/clinica/clientesParecidos';

interface Pergunta {
  nomeDigitado: string;
  candidatos: ClienteParecido[];
}

/**
 * `conferir(nome, sobrenome)` devolve true quando o cadastro pode seguir: ninguém parecido na clínica, ou o profissional
 * disse "é outra pessoa". Devolve false quando ele voltou para conferir. Renderize `aviso` uma vez na tela.
 */
export function useAvisoClientesParecidos() {
  const { user } = useAuth();
  const [pergunta, setPergunta] = useState<Pergunta | null>(null);
  const resposta = useRef<((seguir: boolean) => void) | null>(null);

  useEffect(() => () => {
    resposta.current?.(false);
    resposta.current = null;
  }, []);

  const conferir = useCallback(async (nome: string, sobrenome: string): Promise<boolean> => {
    if (!user) return true;
    const candidatos = await buscarClientesParecidos(user.id, nome, sobrenome);
    if (candidatos.length === 0) return true;
    return new Promise<boolean>((resolve) => {
      resposta.current = resolve;
      setPergunta({ nomeDigitado: `${nome} ${sobrenome}`.trim(), candidatos });
    });
  }, [user]);

  const decidir = (seguir: boolean) => {
    resposta.current?.(seguir);
    resposta.current = null;
    setPergunta(null);
  };

  const aviso = (
    <AvisoClientesParecidos
      aberto={pergunta !== null}
      nomeDigitado={pergunta?.nomeDigitado ?? ''}
      candidatos={pergunta?.candidatos ?? []}
      onContinuar={() => decidir(true)}
      onCancelar={() => decidir(false)}
    />
  );

  return { conferir, aviso };
}
