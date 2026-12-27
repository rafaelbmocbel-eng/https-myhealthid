import type { CobrancaDoMes, PlanilhaDoMes } from '@/lib/notasFiscais/tipos';

let contador = 0;
export function cobranca(extra: Partial<CobrancaDoMes> = {}): CobrancaDoMes {
  contador += 1;
  return {
    venda_id: `v${contador}`, numero: 100 + contador, data: '2026-12-10', cliente: 'Cliente Um', servico: 'Sessão avulsa',
    valor: 150, forma: 'pix', profissional_id: 'p1', profissional: 'Helena Prado', situacao: 'falta', ...extra,
  };
}

// Dezembro de 2026 inventado: 8 cobranças, 3 sem nota, 4 com nota, 1 que não precisa.
export function dezembro(): CobrancaDoMes[] {
  return [
    cobranca({ numero: 231, data: '2026-12-02', cliente: 'Heitor Matos', servico: 'Pacote de 10 sessões', valor: 1200, situacao: 'emitida', numero_nota: '1037', data_emissao: '2026-12-03' }),
    cobranca({ numero: 232, data: '2026-12-05', cliente: 'Gabriela Reis', valor: 150, profissional_id: 'p2', profissional: 'Marcos Vidal', situacao: 'emitida', numero_nota: '1038', data_emissao: '2026-12-05' }),
    cobranca({ numero: 235, data: '2026-12-12', cliente: 'Fábio Nunes', valor: 150, situacao: 'nao_precisa', motivo: 'ja_coberta' }),
    cobranca({ numero: 238, data: '2026-12-17', cliente: 'Elisa Torres', servico: 'Pacote de 10 sessões', valor: 1200, forma: 'cartao', profissional_id: 'p2', profissional: 'Marcos Vidal', situacao: 'emitida', numero_nota: '1041', data_emissao: '2026-12-18' }),
    cobranca({ numero: 240, data: '2026-12-19', cliente: 'Diego Rocha', valor: 150, forma: 'dinheiro', situacao: 'falta' }),
    cobranca({ numero: 243, data: '2026-12-23', cliente: 'Carla Dias', servico: 'Pacote de 5 sessões', valor: 650, profissional_id: 'p2', profissional: 'Marcos Vidal', situacao: 'emitida', numero_nota: '1042', data_emissao: '2026-12-23', observacao: 'Emitida pela contabilidade' }),
    cobranca({ numero: 245, data: '2026-12-24', cliente: 'Bruno Lima', valor: 150, forma: 'cartao', situacao: 'falta' }),
    cobranca({ numero: 247, data: '2026-12-26', cliente: 'Ana Souza', servico: 'Pacote de 10 sessões', valor: 1200, situacao: 'falta' }),
  ];
}

export function dadosDeDezembro(itens: CobrancaDoMes[] = dezembro()): PlanilhaDoMes {
  return { mes: '2026-12-01', nome: 'Clínica Exemplo', clinica_toda: true, itens };
}
