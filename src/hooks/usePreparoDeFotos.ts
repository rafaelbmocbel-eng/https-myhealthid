import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { PedidoDeConfirmacao } from '@/components/angular/ConfirmarAcao';
import { MENSAGEM_FOTO_INCOMPLETA, OPCOES_DO_AVISO, mensagemDaFalhaDeAbertura, mensagemDaRecusa } from '@/lib/angular/arquivoDeImagem';
import { avaliarFotoAberta, prepararFoto, type FotoPreparada } from '@/lib/angular/fotoSessao';

export interface FotoEmPreparo {
  nova: FotoPreparada;
  /** Ainda vale colocar esta foto: a tela continua aberta, a sessão é a mesma e nenhuma escolha mais nova passou na frente. */
  aindaVale: () => boolean;
}

/** Pergunta se a foto nova (já aberta) entra no lugar da atual. Ao desistir, ou se uma escolha mais nova passou na frente, solta o endereço dela. */
export function perguntarTrocaDaFoto(confirmar: (p: PedidoDeConfirmacao) => void, pronta: FotoEmPreparo, pergunta: { titulo: string; texto: string }, colocar: () => void) {
  confirmar({
    ...pergunta,
    confirmar: 'Trocar a foto',
    aoConfirmar: () => {
      if (pronta.aindaVale()) colocar();
      else URL.revokeObjectURL(pronta.nova.url);
    },
    aoCancelar: () => URL.revokeObjectURL(pronta.nova.url),
  });
}

/**
 * Abre as fotos escolhidas (`prepararFoto`) e cuida do que a demora pede: avisar que está preparando (`preparando`), não deixar uma
 * escolha antiga e lenta passar por cima de uma mais nova do mesmo lugar, e descartar a foto se a tela fechou ou a sessão recomeçou.
 * `chave` é o lugar da foto (uma posição, a análise livre, um painel do comparador); `idDaSessao` muda quando a sessão recomeça.
 * Se a foto não abrir, o aviso com a causa sai aqui e a função devolve null; quem chama não precisa tratar o erro.
 * Foto que abre com uma faixa lisa embaixo (arquivo cortado) entra, com um aviso para o profissional conferir; se a faixa cobrir quase
 * toda a foto, ela é recusada como danificada. `comCamera` diz se a tela tem o botão "Tirar a foto", que as frases de recusa podem sugerir.
 */
export function usePreparoDeFotos(idDaSessao: () => string = () => '') {
  const montada = useRef(true);
  const pedidos = useRef<Record<string, number>>({});
  const [pendentes, setPendentes] = useState<Record<string, number>>({});

  useEffect(() => {
    montada.current = true;
    return () => { montada.current = false; };
  }, []);

  const mudar = (chave: string, passo: 1 | -1) => setPendentes((s) => ({ ...s, [chave]: Math.max(0, (s[chave] ?? 0) + passo) }));

  const preparar = async (chave: string, arquivo: Blob, opcoes: { comCamera?: boolean } = {}): Promise<FotoEmPreparo | null> => {
    // A tela pode fechar enquanto o arquivo ainda é lido: não vale abrir uma foto que ninguém vai ver.
    if (!montada.current) return null;
    const sessao = idDaSessao();
    const numero = (pedidos.current[chave] ?? 0) + 1;
    pedidos.current[chave] = numero;
    const aindaVale = () => montada.current && idDaSessao() === sessao && pedidos.current[chave] === numero;
    mudar(chave, 1);
    try {
      const nova = await prepararFoto(arquivo);
      if (!aindaVale()) {
        URL.revokeObjectURL(nova.url);
        return null;
      }
      const estado = avaliarFotoAberta(nova.img);
      if (estado === 'danificada') {
        URL.revokeObjectURL(nova.url);
        toast.error(mensagemDaRecusa('danificada', { comCamera: opcoes.comCamera }), OPCOES_DO_AVISO);
        return null;
      }
      if (estado === 'incompleta') toast.warning(MENSAGEM_FOTO_INCOMPLETA, OPCOES_DO_AVISO);
      return { nova, aindaVale };
    } catch (e) {
      if (aindaVale()) toast.error(mensagemDaFalhaDeAbertura(e, arquivo as Blob & { name?: string }, opcoes), OPCOES_DO_AVISO);
      return null;
    } finally {
      if (montada.current) mudar(chave, -1);
    }
  };

  /** A cópia do arquivo escolhido começou (`true`) ou terminou (`false`): conta como "preparando" no mesmo lugar, até a foto ficar pronta. */
  const lendo = (chave: string, ativo: boolean) => { if (montada.current) mudar(chave, ativo ? 1 : -1); };

  const preparando = (chave: string) => (pendentes[chave] ?? 0) > 0;

  return { preparar, preparando, lendo };
}
