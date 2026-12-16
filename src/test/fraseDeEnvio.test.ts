import { describe, expect, it } from 'vitest';
import { semFraseDeEnvio, temFraseDeEnvio } from '@/lib/clinica/fraseDeEnvio';

describe('frase que envia o pedido falado', () => {
  it.each([
    'por favor faça isso',
    'Por favor, faça isso.',
    'POR FAVOR FAÇA ISSO!',
    'por favor faca isso',
    'por favor, faz isso',
    'por favor, pode fazer isso',
    'faça isso, por favor',
    'Pode fazer isso por favor.',
    'marcar a Letícia Martins na segunda às quatro horas. Por favor, faça isso.',
    'marcar a Letícia na segunda às quatro horas por favor faça isso   ',
    'por  favor,  faça   isso…',
  ])('reconhece no fim: %s', (texto) => {
    expect(temFraseDeEnvio(texto)).toBe(true);
  });

  it.each([
    '',
    'marcar a Maria na quarta',
    'por favor faça isso e depois marcar a Maria na quarta',
    'por favor',
    'faça isso',
    'por favor faça issoo',
    'superpor favor faça isso',
    'não faça isso, por favor, não',
    'por favor faça aquilo',
  ])('não reconhece: %s', (texto) => {
    expect(temFraseDeEnvio(texto)).toBe(false);
  });

  it('tira a frase e as sobras de pontuação, mantendo o pedido', () => {
    expect(semFraseDeEnvio('Letícia Martins, segunda-feira, às quatro horas, por favor, faça isso.')).toBe('Letícia Martins, segunda-feira, às quatro horas');
    expect(semFraseDeEnvio('marcar a Maria na quarta. Por favor faça isso')).toBe('marcar a Maria na quarta.');
    expect(semFraseDeEnvio('cancelar a consulta do João faça isso por favor')).toBe('cancelar a consulta do João');
    expect(semFraseDeEnvio('  Por favor, faça isso.  ')).toBe('');
  });

  it('sem a frase no fim, devolve o texto como veio', () => {
    expect(semFraseDeEnvio('  marcar a Maria na quarta  ')).toBe('marcar a Maria na quarta');
    expect(semFraseDeEnvio('por favor faça isso e depois marcar')).toBe('por favor faça isso e depois marcar');
  });
});
