import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import Privacidade from '@/pages/Privacidade';

const abrir = () => render(
  <HelmetProvider>
    <MemoryRouter><Privacidade /></MemoryRouter>
  </HelmetProvider>,
);

afterEach(cleanup);

describe('Política de Privacidade: cuidado interdisciplinar', () => {
  it('traz a data da atualização', () => {
    abrir();
    expect(screen.getByText(/Última atualização: 13 de dezembro de 2026/)).toBeInTheDocument();
  });

  it('diz que os profissionais da equipe que cuidam do cliente leem o histórico, cada um na sua área', () => {
    abrir();
    const item = screen.getByText(/Profissionais de saúde que cuidam de você:/).closest('li')!;
    expect(item).toHaveTextContent(
      'quando o seu atendimento é interdisciplinar, os profissionais da equipe têm acesso ao seu histórico clínico, cada um dentro da sua área, para o seu cuidado.',
    );
    expect(item).toHaveTextContent('Quem atua apenas na recepção ou na administração não tem acesso ao histórico clínico');
  });

  it('inclui o cuidado interdisciplinar entre as finalidades e o vínculo com os profissionais que cuidam do cliente', () => {
    abrir();
    expect(screen.getByText(/Permitir o cuidado interdisciplinar, para que os profissionais que atendem você considerem a sua individualidade como um todo;/)).toBeInTheDocument();
    expect(screen.getByText('Vínculo com os profissionais de saúde que cuidam de você, quando aplicável.')).toBeInTheDocument();
  });

  it('não diz que os dados são para a clínica nem mantém a frase antiga do profissional único', () => {
    const { container } = abrir();
    const texto = container.textContent ?? '';
    expect(texto).not.toMatch(/(para|pela|da|na|à|a)\s+cl[ií]nica|cl[ií]nica\s+(tem|ter[aá])\s+acesso/i);
    expect(texto).not.toContain('Profissional de saúde vinculado a você: tem acesso');
  });
});
