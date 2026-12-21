import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import AcolhimentoItem9 from '@/components/paciente/AcolhimentoItem9';
import {
  ACOLHIMENTO_ITEM9,
  CAMINHO_PSICOLOGIA,
  acolhimentoReforcado,
  precisaAcolhimento,
  respostaItem9Valida,
} from '@/lib/acolhimentoItem9';

function Rota() {
  const l = useLocation();
  return <p data-testid="rota">{`${l.pathname}${l.search}`}</p>;
}

function montar(resposta: number | null | undefined, onContinuar = vi.fn()) {
  render(
    <MemoryRouter initialEntries={['/resultado']}>
      <Routes>
        <Route path="/resultado" element={<AcolhimentoItem9 resposta={resposta} onContinuar={onContinuar} />} />
        <Route path="*" element={<Rota />} />
      </Routes>
    </MemoryRouter>,
  );
  return onContinuar;
}

afterEach(cleanup);

describe('acolhimento do item 9 do PHQ-9 — regras', () => {
  it('só mostra com resposta de 1 a 3; "nenhuma vez" e valores inválidos não mostram', () => {
    expect(precisaAcolhimento(0)).toBe(false);
    expect([1, 2, 3].every(precisaAcolhimento)).toBe(true);
    for (const invalido of [-1, 4, 1.5, NaN, null, undefined, '2']) {
      expect(precisaAcolhimento(invalido)).toBe(false);
      expect(respostaItem9Valida(invalido)).toBe(false);
    }
  });

  it('reforça a orientação só com "mais da metade dos dias" ou "quase todos os dias"', () => {
    expect(acolhimentoReforcado(0)).toBe(false);
    expect(acolhimentoReforcado(1)).toBe(false);
    expect(acolhimentoReforcado(2)).toBe(true);
    expect(acolhimentoReforcado(3)).toBe(true);
  });

  it('o texto traz o CVV (188), o SAMU (192) e os serviços de saúde', () => {
    montar(3);
    const tudo = document.body.textContent ?? '';
    expect(tudo).toContain('188');
    expect(tudo).toContain('192');
    expect(tudo).toContain('CAPS');
    expect(tudo).toContain('UPA');
    expect(tudo).toContain('cvv.org.br');
  });

  it('o texto acolhe sem alarme, sem diagnóstico, sem marcar gênero e sem "para a clínica"', () => {
    const tudo = Object.values(ACOLHIMENTO_ITEM9).join(' ').toLowerCase();
    for (const palavra of ['risco', 'alerta', 'suicíd', 'suicid', 'para a clínica', 'obrigado', 'obrigada', 'sozinho', 'sozinha', '(a)', '(o)']) {
      expect(tudo).not.toContain(palavra);
    }
    expect(tudo).toContain('não é um diagnóstico');
  });

  it('o botão de profissional leva à lista já filtrada em Psicologia, sem o selo "indicado pelo seu mapa"', () => {
    expect(CAMINHO_PSICOLOGIA).toBe('/paciente/profissionais?categoria=Psicologia');
    expect(CAMINHO_PSICOLOGIA).not.toContain('origem=');
  });
});

describe('acolhimento do item 9 do PHQ-9 — tela', () => {
  it('não mostra nada com "nenhuma vez"', () => {
    montar(0);
    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.queryByText(ACOLHIMENTO_ITEM9.titulo)).toBeNull();
  });

  it('com "vários dias" mostra o acolhimento completo, sem a frase de reforço', () => {
    montar(1);
    expect(screen.getByRole('heading', { name: ACOLHIMENTO_ITEM9.titulo })).toBeTruthy();
    expect(screen.getByText(ACOLHIMENTO_ITEM9.abertura)).toBeTruthy();
    expect(screen.getByText(ACOLHIMENTO_ITEM9.limite)).toBeTruthy();
    expect(screen.getByText(ACOLHIMENTO_ITEM9.confianca)).toBeTruthy();
    expect(screen.getByText(ACOLHIMENTO_ITEM9.servico)).toBeTruthy();
    expect(screen.queryByText(ACOLHIMENTO_ITEM9.reforco)).toBeNull();
  });

  it('com "mais da metade dos dias" ou "quase todos os dias" mostra também a frase de reforço', () => {
    montar(2);
    expect(screen.getByText(ACOLHIMENTO_ITEM9.reforco)).toBeTruthy();
    cleanup();
    montar(3);
    expect(screen.getByText(ACOLHIMENTO_ITEM9.reforco)).toBeTruthy();
  });

  it('o botão do CVV abre o discador com 188 e a mensagem de urgência cita o 192', () => {
    montar(1);
    const ligar = screen.getByRole('link', { name: ACOLHIMENTO_ITEM9.botaoCvv });
    expect(ligar.getAttribute('href')).toBe('tel:188');
    const urgente = screen.getByText((_, el) => el?.tagName === 'P' && (el.textContent ?? '').startsWith('Se você sentir que pode se machucar agora'));
    expect(urgente.textContent).toContain('192');
  });

  it('"Encontrar um profissional" navega para Psicologia e "Continuar" chama o retorno, sem navegar', () => {
    const onContinuar = montar(1);
    fireEvent.click(screen.getByRole('button', { name: ACOLHIMENTO_ITEM9.botaoContinuar }));
    expect(onContinuar).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('rota')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: ACOLHIMENTO_ITEM9.botaoProfissional }));
    expect(screen.getByTestId('rota').textContent).toBe(CAMINHO_PSICOLOGIA);
  });

  it('leva o foco ao título quando aparece, para leitor de tela e teclado', () => {
    montar(2);
    expect(document.activeElement?.id).toBe('acolhimento-item9-titulo');
  });
});
