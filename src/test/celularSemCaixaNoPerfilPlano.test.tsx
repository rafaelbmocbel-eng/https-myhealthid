// Parte 3 de "menos cartões dentro de cartões", bloco 1: no celular o Plano de tratamento do MyID deixa de ter caixas dentro de
// caixas coloridas. As três caixas coloridas viram título solto e os itens viram um bloco branco de linhas com divisórias.
// O jsdom não aplica CSS, então o teste confere as classes que ligam o visual do celular (max-sm:) e as do computador.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import MyIDTreatmentPlan from '@/components/myid/MyIDTreatmentPlan';

const drivers = [
  { key: 'R', label: 'Sono e energia', perda: 11.8, score: 3.2, isDriver: true, gatilho: true },
  { key: 'D', label: 'Dor', perda: 10.4, score: 5.2, isDriver: true, gatilho: false },
  { key: 'AF', label: 'Movimento', perda: 7.5, score: 5, isDriver: true, gatilho: false },
];

const caixaDe = (titulo: string) => screen.getByText(titulo).closest('div[class*="rounded-lg"]') as HTMLElement;

describe('Plano do MyID: celular sem caixa dentro de caixa', () => {
  it('as três caixas coloridas perdem borda, fundo e respiro no celular e seguem iguais no computador', () => {
    render(<MyIDTreatmentPlan drivers={drivers} myidScore={33} redFlags={false} />);
    for (const titulo of ['Respiração — controle do sistema autônomo', 'Mindfulness — atenção plena para dor crônica', 'Intervenções específicas para o seu caso']) {
      const caixa = caixaDe(titulo);
      expect(caixa.className).toContain('max-sm:border-0');
      expect(caixa.className).toContain('max-sm:bg-transparent');
      expect(caixa.className).toContain('max-sm:dark:bg-transparent');
      expect(caixa.className).toContain('max-sm:p-0');
      expect(caixa.className).toContain('max-sm:rounded-none');
      expect(caixa.className).toMatch(/(^|\s)border(\s|$)/);
      expect(caixa.className).toContain('p-4');
    }
  });

  it('as técnicas de respiração e mindfulness viram um bloco de linhas com divisórias', () => {
    render(<MyIDTreatmentPlan drivers={drivers} myidScore={33} redFlags={false} />);
    for (const tecnica of ['Coerência cardíaca 5/5', 'Body scan']) {
      const item = screen.getByText(tecnica).closest('div[class*="rounded-md"]') as HTMLElement;
      expect(item.className).toContain('max-sm:border-0');
      expect(item.className).toContain('max-sm:rounded-none');
      expect(item.className).toContain('max-sm:px-4');
      expect(item.className).toContain('rounded-md');
      const bloco = item.parentElement as HTMLElement;
      expect(bloco.className).toContain('max-sm:divide-y');
      expect(bloco.className).toContain('max-sm:gap-0');
      expect(bloco.className).toContain('max-sm:overflow-hidden');
      expect(bloco.className).toContain('max-sm:bg-card');
      expect(bloco.className).toContain('sm:grid-cols-3');
      expect(bloco.children).toHaveLength(3);
    }
  });

  it('as intervenções específicas viram um bloco de linhas, uma por ponto crítico', () => {
    render(<MyIDTreatmentPlan drivers={drivers} myidScore={33} redFlags={false} />);
    const item = screen.getByText('Modulação da dor').closest('div[class*="rounded-md"]') as HTMLElement;
    expect(item.className).toContain('max-sm:border-0');
    expect(item.className).toContain('max-sm:bg-transparent');
    const bloco = item.parentElement as HTMLElement;
    expect(bloco.className).toContain('max-sm:space-y-0');
    expect(bloco.className).toContain('max-sm:divide-y');
    expect(bloco.className).toContain('space-y-2.5');
    expect(bloco.children).toHaveLength(3);
  });

  it('o plano em 3 fases e o aviso final ficam como estão', () => {
    render(<MyIDTreatmentPlan drivers={drivers} myidScore={33} redFlags={false} />);
    const fase = screen.getByText(/Fase 1 · Estabilização/).closest('div[class*="border-l-4"]') as HTMLElement;
    expect(fase.className).not.toContain('max-sm:');
    expect(screen.getByText(/Ajustes finais devem ser feitos com seu profissional/)).toBeInTheDocument();
  });

  it('com sinais de alerta o plano continua suspenso, sem as caixas', () => {
    render(<MyIDTreatmentPlan drivers={drivers} myidScore={33} redFlags />);
    expect(screen.getByText('Plano de tratamento suspenso')).toBeInTheDocument();
    expect(screen.queryByText('Mindfulness — atenção plena para dor crônica')).toBeNull();
  });
});
