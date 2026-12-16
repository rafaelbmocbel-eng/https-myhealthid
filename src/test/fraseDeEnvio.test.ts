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
    'faça isso por favor, obrigado',
    'Por favor, faça isso. Muito obrigada!',
    'cancelar a consulta do João, por favor, faça isso agora',
    'marcar a Maria na quarta, por favor, faça isso aí',
    'por favor, faça isto',
    'poderia fazer isso, por favor?',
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
    'preciso fazer isso por favor na quarta',
    'avise o João para fazer isso por favor',
    'por favor, faça isso, obrigado pela ajuda amanhã',
    'por favor faça isso agora mesmo e marcar a Maria',
  ])('não reconhece: %s', (texto) => {
    expect(temFraseDeEnvio(texto)).toBe(false);
  });

  it('tira a frase e as sobras de pontuação, mantendo o pedido', () => {
    expect(semFraseDeEnvio('Letícia Martins, segunda-feira, às quatro horas, por favor, faça isso.')).toBe('Letícia Martins, segunda-feira, às quatro horas');
    expect(semFraseDeEnvio('marcar a Maria na quarta. Por favor faça isso')).toBe('marcar a Maria na quarta.');
    expect(semFraseDeEnvio('cancelar a consulta do João faça isso por favor')).toBe('cancelar a consulta do João');
    expect(semFraseDeEnvio('  Por favor, faça isso.  ')).toBe('');
  });

  it('tira também o agradecimento e o "agora" que vêm colados na frase', () => {
    expect(semFraseDeEnvio('cancelar a consulta do João, por favor, faça isso agora')).toBe('cancelar a consulta do João');
    expect(semFraseDeEnvio('marcar a Maria na quarta faça isso por favor, obrigado')).toBe('marcar a Maria na quarta');
  });

  it('sem a frase no fim, devolve o texto como veio', () => {
    expect(semFraseDeEnvio('  marcar a Maria na quarta  ')).toBe('marcar a Maria na quarta');
    expect(semFraseDeEnvio('por favor faça isso e depois marcar')).toBe('por favor faça isso e depois marcar');
  });
});
