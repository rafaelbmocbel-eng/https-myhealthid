import { gerarPixPayload } from '@/utils/pixQrCode';

export interface ChavePixDaPlataforma {
  chave: string;
  recebedor: string;
  cidade: string;
}

const DESCRICAO_DO_PIX = 'MyHealthID assinatura';

/** O padrão do Pix aceita só letras sem acento, números e espaço nos campos de nome e cidade. */
export function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '');
}

export function parametrosDoPix(config: ChavePixDaPlataforma, valor: number) {
  return {
    chave: config.chave.trim(),
    nome: semAcento(config.recebedor).trim() || 'MYHEALTHID',
    cidade: semAcento(config.cidade).trim() || 'SAO PAULO',
    valor,
    descricao: DESCRICAO_DO_PIX,
  };
}

/** Código "copia e cola" do Pix com o valor do plano já preenchido. */
export function codigoPixDoPlano(config: ChavePixDaPlataforma, valor: number): string {
  return gerarPixPayload(parametrosDoPix(config, valor));
}
