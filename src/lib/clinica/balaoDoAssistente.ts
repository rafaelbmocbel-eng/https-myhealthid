import { useSyncExternalStore } from 'react';
import type { MensagemDoChat } from '@/lib/clinica/assistente';

/** Telas em que o balão do assistente não aparece: ele cobriria barras de salvar e o campo de mensagem, ou já é a própria conversa. */
const SEM_BALAO = ['/crm', '/pacientes', '/configuracoes', '/assistente', '/assistente-clinica'];

export function balaoEscondidoNaRota(caminho: string): boolean {
  return SEM_BALAO.some((p) => caminho === p || caminho.startsWith(`${p}/`));
}

interface EstadoDoBalao {
  aberto: boolean;
  mensagens: MensagemDoChat[];
}

// A conversa do balão mora fora da tela: cada página monta o próprio layout, e sem isto a conversa sumiria ao trocar de página.
let estado: EstadoDoBalao = { aberto: false, mensagens: [] };
const ouvintes = new Set<() => void>();

function publicar(novo: EstadoDoBalao) {
  estado = novo;
  ouvintes.forEach((o) => o());
}

function assinar(ouvinte: () => void) {
  ouvintes.add(ouvinte);
  return () => { ouvintes.delete(ouvinte); };
}

export function abrirBalao(aberto: boolean) {
  if (estado.aberto !== aberto) publicar({ ...estado, aberto });
}

export function trocarMensagensDoBalao(atualizar: (anteriores: MensagemDoChat[]) => MensagemDoChat[]) {
  publicar({ ...estado, mensagens: atualizar(estado.mensagens) });
}

export function limparBalao() {
  publicar({ aberto: false, mensagens: [] });
}

export function useBalaoDoAssistente(): EstadoDoBalao {
  return useSyncExternalStore(assinar, () => estado, () => estado);
}
