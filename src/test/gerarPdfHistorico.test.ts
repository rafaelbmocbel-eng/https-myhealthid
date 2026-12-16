import { describe, expect, it } from 'vitest';
import { gerarPdfDoHistorico, montarPdfDoHistorico } from '@/lib/historico/gerarPdfHistorico';
import type { MeuHistorico } from '@/lib/historico/meuHistorico';

const base: MeuHistorico = {
  gerado_em: '2026-12-16T15:30:00Z',
  cliente: { nome: 'CLARA', sobrenome: 'CUNHA', alergias: 'dipirona' },
  notas: [], diagnosticos: [], atestados: [], prescricoes: [], documentos: [], historia_de_vida: [], testes_funcionais: [],
  sinais_vitais: [], antropometria: [], exames: [], evolucao_myid: [], termos_aceitos: [],
};

describe('PDF do histórico do cliente', () => {
  it('gera um PDF com o nome do cliente, o aviso de cópia e o autor de cada registro', () => {
    const doc = montarPdfDoHistorico({
      ...base,
      notas: [{ data: '2026-11-03T12:00:00Z', titulo: 'NOTA-UNICA', texto: 'texto da nota', autor: { nome: 'Tania Teixeira', profissao: 'fisioterapeuta' } }],
    });
    const bruto = doc.output();
    expect(bruto).toContain('Meu hist');
    expect(bruto).toContain('CLARA CUNHA');
    expect(bruto).toContain('NOTA-UNICA');
    expect(bruto).toContain('Registrado por Tania Teixeira, Fisioterapeuta');
    expect(bruto).toContain('Fotos e arquivos de exames');
    expect(doc.getNumberOfPages()).toBe(1);
  });

  it('muitos registros viram várias páginas, todas numeradas', () => {
    const notas = Array.from({ length: 80 }, (_, i) => ({ data: '2026-11-03', titulo: `NOTA-${i}`, texto: 'linha de texto '.repeat(20) }));
    const doc = montarPdfDoHistorico({ ...base, notas });
    const paginas = doc.getNumberOfPages();
    expect(paginas).toBeGreaterThan(3);
    expect(doc.output()).toContain(`Página ${paginas} de ${paginas}`);
  });

  it('sem nenhum registro avisa em vez de sair em branco', () => {
    const bruto = montarPdfDoHistorico(base).output();
    expect(bruto).toContain('Ainda n');
    expect(bruto).toContain('registros cl');
  });

  it('entrega um arquivo PDF', async () => {
    const blob = gerarPdfDoHistorico(base);
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBeGreaterThan(500);
  });
});
