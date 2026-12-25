import { describe, expect, it } from 'vitest';
import {
  CHAVE_DO_RELATORIO, MINIMO_DE_AVALIACOES, avisoDeAvaliacoesInsuficientes, foneParaWhatsapp, foneServeParaWhatsapp, mensagemDoRelatorio,
  motivoDoEnvioRecusado, nomeDoArquivoDoRelatorio, primeiroNomeDoCliente, relatorioPodeSerMontado, textoDasAvaliacoes, tituloDaEntrega,
} from '@/lib/relatorioDeEvolucao';

const TITULO = 'Relatório de evolução de dezembro';

describe('relatório de evolução: regras e textos', () => {
  it('a chave é a do benefício do cartão', () => {
    expect(CHAVE_DO_RELATORIO).toBe('relatorio');
  });

  it('precisa de pelo menos 2 avaliações do MyID', () => {
    expect(MINIMO_DE_AVALIACOES).toBe(2);
    expect([0, 1, 2, 5].map(relatorioPodeSerMontado)).toEqual([false, false, true, true]);
  });

  it('conta as avaliações no singular e no plural', () => {
    expect(textoDasAvaliacoes(1)).toBe('1 avaliação do MyID');
    expect(textoDasAvaliacoes(5)).toBe('5 avaliações do MyID');
  });

  it('o aviso explica por que não dá para entregar', () => {
    expect(avisoDeAvaliacoesInsuficientes(1)).toBe(
      'Este cliente tem só 1 avaliação do MyID. O relatório mostra a evolução entre avaliações, então precisa de pelo menos 2.',
    );
    expect(avisoDeAvaliacoesInsuficientes(0)).toContain('Este cliente não tem avaliação do MyID.');
  });

  it('o número ganha o 55 do Brasil quando vem só com DDD', () => {
    expect(foneParaWhatsapp('(11) 91234-5678')).toBe('5511912345678');
    expect(foneParaWhatsapp('11 3234-5678')).toBe('551132345678');
    expect(foneParaWhatsapp('+55 (11) 91234-5678')).toBe('5511912345678');
    expect(foneParaWhatsapp('91234-5678')).toBe('912345678');
  });

  it('só serve para WhatsApp com DDI e DDD', () => {
    expect(foneServeParaWhatsapp(foneParaWhatsapp('(11) 91234-5678'))).toBe(true);
    expect(foneServeParaWhatsapp(foneParaWhatsapp('91234-5678'))).toBe(false);
    expect(foneServeParaWhatsapp(foneParaWhatsapp(''))).toBe(false);
  });

  it('o primeiro nome vem com inicial maiúscula, mesmo se o cadastro veio em caixa alta', () => {
    expect(primeiroNomeDoCliente('HELENA PRADO')).toBe('Helena');
    expect(primeiroNomeDoCliente('  marcos  teixeira ')).toBe('Marcos');
    expect(primeiroNomeDoCliente('')).toBe('');
  });

  it('o título da janela diz entregar ou reenviar', () => {
    expect(tituloDaEntrega(TITULO, false)).toBe('Entregar o relatório de evolução de dezembro');
    expect(tituloDaEntrega(TITULO, true)).toBe('Reenviar o relatório de evolução de dezembro');
  });

  it('a mensagem leva só o nome e o aviso, sem dado de saúde', () => {
    expect(mensagemDoRelatorio('HELENA PRADO', TITULO)).toBe('Oi, Helena! 💙 O seu relatório de evolução de dezembro está pronto. Segue em PDF.');
    expect(mensagemDoRelatorio('', TITULO)).toBe('Oi! 💙 O seu relatório de evolução de dezembro está pronto. Segue em PDF.');
    expect(mensagemDoRelatorio('Helena Prado', TITULO)).not.toMatch(/\d/);
  });

  it('o arquivo que chega ao cliente não leva acento, espaço nem o nome dele', () => {
    expect(nomeDoArquivoDoRelatorio(TITULO)).toBe('Relatorio_de_evolucao_de_dezembro.pdf');
    expect(nomeDoArquivoDoRelatorio('')).toBe('Relatorio_de_evolucao.pdf');
  });

  it('o motivo mostrado é curto e não repete o texto do servidor', () => {
    expect(motivoDoEnvioRecusado('Credenciais Z-API do terapeuta não configuradas')).toBe('O WhatsApp da clínica ainda não está ligado nas configurações.');
    expect(motivoDoEnvioRecusado('Z-API Error [400]: {"error":"x"}')).toBe('O WhatsApp não aceitou o envio agora.');
    expect(motivoDoEnvioRecusado('')).not.toMatch(/Z-API/);
  });
});
