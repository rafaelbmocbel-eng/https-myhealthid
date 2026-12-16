import { useCallback, useSyncExternalStore } from 'react';
import { useClinicaContext } from '@/hooks/useClinicaContext';
import { escoposDoAssistente, type EscopoDoAssistente } from '@/lib/clinica/assistente';
import { trocarMensagensDoBalao } from '@/lib/clinica/balaoDoAssistente';

const CHAVE = 'assistente-escopo';

function lerGuardado(): EscopoDoAssistente | null {
  try {
    const v = window.localStorage.getItem(CHAVE);
    return v === 'clinica' || v === 'proprio' ? v : null;
  } catch {
    // Sem armazenamento (janela privada ou bloqueado): a escolha vale só enquanto o app estiver aberto.
    return null;
  }
}

// A escolha mora fora da tela: o balão e a página inteira mostram a mesma agenda.
let escolhido: EscopoDoAssistente | null = null;
let lido = false;
const ouvintes = new Set<() => void>();

function assinar(ouvinte: () => void) {
  ouvintes.add(ouvinte);
  return () => { ouvintes.delete(ouvinte); };
}

function atual(): EscopoDoAssistente | null {
  if (!lido && typeof window !== 'undefined') {
    escolhido = lerGuardado();
    lido = true;
  }
  return escolhido;
}

/**
 * Com qual agenda o assistente fala. Quem só tem uma (a maioria) não escolhe nada. O administrador que também atende começa na própria
 * agenda e pode trocar para a da clínica; trocar começa uma conversa nova, para o histórico de uma agenda não passar para a outra.
 */
export function useEscopoDoAssistente() {
  const ctx = useClinicaContext();
  const guardado = useSyncExternalStore(assinar, atual, () => null);
  const escopos = escoposDoAssistente(ctx.papel, ctx.clinica?.dono_atende);
  const escopo = guardado && escopos.includes(guardado) ? guardado : escopos[0];

  const escolher = useCallback((novo: EscopoDoAssistente) => {
    if (novo === escolhido) return;
    escolhido = novo;
    lido = true;
    try {
      window.localStorage.setItem(CHAVE, novo);
    } catch {
      // Sem armazenamento: a escolha segue valendo até fechar o app.
    }
    trocarMensagensDoBalao(() => []);
    ouvintes.forEach((o) => o());
  }, []);

  return { escopo, escopos, podeEscolher: escopos.length > 1, escolher, carregando: ctx.loading };
}

/** Esquece a escolha (nas telas de teste e quando outra pessoa entra no mesmo aparelho). */
export function limparEscopoEscolhido() {
  escolhido = null;
  lido = true;
  try {
    window.localStorage.removeItem(CHAVE);
  } catch {
    // Sem armazenamento: não há o que apagar.
  }
  ouvintes.forEach((o) => o());
}
