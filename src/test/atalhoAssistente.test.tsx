import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AtalhoAssistente } from '@/components/agenda/AtalhoAssistente';

describe('atalho do assistente na Agenda', () => {
  it('leva para o assistente, com nome acessível mesmo quando o texto some no celular', () => {
    render(<MemoryRouter><AtalhoAssistente /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Assistente da agenda' })).toHaveAttribute('href', '/assistente');
  });
});
