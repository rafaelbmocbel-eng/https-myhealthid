import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { listarCelulares, type Celular } from '@/admin/celulares';
import { decidirTela, lerEstadoDoPainel, type EstadoDoPainel, type TelaDoPainel } from '@/admin/painelEstado';

interface BancoDoPainel {
  rpc(funcao: 'painel_estado'): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}
const banco = supabase as unknown as BancoDoPainel;

const FOLGA_DO_RELOGIO_MS = 800;

export interface SessaoDoPainel {
  tela: TelaDoPainel;
  estado: EstadoDoPainel | null;
  celulares: Celular[];
  /** Instante (ms) em que o código vence; null fora do painel. */
  expiraEm: number | null;
  /** A conferência com o banco não deu certo (rede, por exemplo): a tela oferece "Tentar de novo". */
  falhou: boolean;
  /** Pergunta de novo ao banco: chame depois de qualquer passo que mude o login ou quando um pedido for recusado. */
  revalidar: () => Promise<void>;
  sair: () => Promise<void>;
}

export function useSessaoDoPainel(): SessaoDoPainel {
  const [sessao, setSessao] = useState<Session | null>(null);
  const [leuSessao, setLeuSessao] = useState(false);
  const [estado, setEstado] = useState<EstadoDoPainel | null>(null);
  const [celulares, setCelulares] = useState<Celular[] | null>(null);
  const [consultadoPara, setConsultadoPara] = useState<string | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [expiraEm, setExpiraEm] = useState<number | null>(null);

  useEffect(() => {
    let vivo = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!vivo) return;
      setSessao(data.session);
      setLeuSessao(true);
    });
    const { data: inscricao } = supabase.auth.onAuthStateChange((_evento, nova) => {
      setSessao(nova);
      setLeuSessao(true);
    });
    return () => {
      vivo = false;
      inscricao.subscription.unsubscribe();
    };
  }, []);

  const revalidar = useCallback(async () => {
    const { data: atual } = await supabase.auth.getSession();
    if (!atual.session) {
      setEstado(null);
      setCelulares(null);
      setExpiraEm(null);
      setConsultadoPara(null);
      setFalhou(false);
      return;
    }
    try {
      const { data, error } = await banco.rpc('painel_estado');
      const lido = error ? null : lerEstadoDoPainel(data);
      if (!lido) throw new Error('painel_estado sem resposta válida');
      const lista = lido.dono && !lido.codigoValido ? await listarCelulares() : null;
      setEstado(lido);
      setCelulares(lista);
      setExpiraEm(lido.codigoValido ? Date.now() + lido.segundosRestantes * 1000 : null);
      setFalhou(false);
    } catch {
      // Sem resposta do banco o painel fica fechado; a tela mostra "Tentar de novo".
      setEstado(null);
      setCelulares(null);
      setExpiraEm(null);
      setFalhou(true);
    }
    setConsultadoPara(atual.session.user.id);
  }, []);

  const idDoUsuario = sessao?.user.id ?? null;
  useEffect(() => {
    if (!leuSessao) return;
    void revalidar();
  }, [leuSessao, idDoUsuario, revalidar]);

  // O código vale 30 minutos: quando vence, a tela volta sozinha para o pedido do código.
  useEffect(() => {
    if (expiraEm === null) return;
    const espera = Math.max(0, expiraEm - Date.now()) + FOLGA_DO_RELOGIO_MS;
    const relogio = window.setTimeout(() => void revalidar(), espera);
    return () => window.clearTimeout(relogio);
  }, [expiraEm, revalidar]);

  // Aba esquecida em segundo plano: o relógio do navegador pode atrasar, então confere de novo ao voltar.
  useEffect(() => {
    const aoVoltar = () => {
      if (document.visibilityState === 'visible') void revalidar();
    };
    document.addEventListener('visibilitychange', aoVoltar);
    return () => document.removeEventListener('visibilitychange', aoVoltar);
  }, [revalidar]);

  const sair = useCallback(async () => {
    // Só este navegador: sair do painel não derruba o app dos profissionais em outros aparelhos.
    await supabase.auth.signOut({ scope: 'local' });
    setEstado(null);
    setCelulares(null);
    setExpiraEm(null);
    setConsultadoPara(null);
    setFalhou(false);
  }, []);

  const tela = useMemo(
    () =>
      decidirTela({
        carregando: !leuSessao || (!!sessao && consultadoPara !== sessao.user.id),
        temSessao: !!sessao,
        estado,
        celulares: celulares === null ? null : celulares.length,
      }),
    [leuSessao, sessao, consultadoPara, estado, celulares],
  );

  return { tela, estado, celulares: celulares ?? [], expiraEm, falhou, revalidar, sair };
}
