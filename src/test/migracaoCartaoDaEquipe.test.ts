import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BENEFICIOS } from '@/lib/cartaoCuidado';
import { ORDEM_DOS_NIVEIS } from '@/lib/cartaoDaEquipe';

const sql = readFileSync(join(__dirname, '..', '..', 'supabase', 'migrations', '20261224130000_cartao_para_a_equipe.sql'), 'utf8');

function corpoDe(funcao: string): string {
  const inicio = sql.indexOf(`function public.${funcao}`);
  expect(inicio, `função ${funcao} não encontrada`).toBeGreaterThan(-1);
  return sql.slice(inicio, sql.indexOf('$$;', inicio));
}

describe('migração do cartão para a equipe: números iguais aos do código', () => {
  it('os benefícios do banco (chave, nível e meses) são os de BENEFICIOS no código', () => {
    const noBanco = [...corpoDe('_cartao_beneficios').matchAll(/\('(\w+)'(?:::text)?,\s*'(\w+)'(?:::text)?,\s*(\d+)\)/g)]
      .map(m => ({ chave: m[1], nivel: m[2] }));
    expect(noBanco).toEqual(BENEFICIOS.map(b => ({ chave: b.chave, nivel: b.nivel })));
  });

  it('os meses de cada benefício são os meses do nível que o libera', () => {
    const mesesDoNivel = Object.fromEntries(
      [...corpoDe('_cartao_niveis').matchAll(/'chave', '(\w+)', 'meses', (\d+)/g)].map(m => [m[1], Number(m[2])]),
    );
    const beneficios = [...corpoDe('_cartao_beneficios').matchAll(/\('(\w+)'(?:::text)?,\s*'(\w+)'(?:::text)?,\s*(\d+)\)/g)];
    expect(beneficios.length).toBe(BENEFICIOS.length);
    for (const [, chave, nivel, meses] of beneficios) {
      expect(Number(meses), `benefício ${chave}`).toBe(mesesDoNivel[nivel]);
    }
  });

  it('os níveis do banco são os da tela, na mesma ordem', () => {
    const niveis = [...corpoDe('_cartao_niveis').matchAll(/'chave', '(\w+)'/g)].map(m => m[1]);
    expect(niveis).toEqual(ORDEM_DOS_NIVEIS.filter(n => n !== 'sem_nivel'));
  });

  it('a tabela de entregas só aceita as chaves de benefício do código', () => {
    const lista = sql.match(/beneficio text not null check \(beneficio in \(([^)]+)\)\)/)?.[1] ?? '';
    const chaves = [...lista.matchAll(/'(\w+)'/g)].map(m => m[1]);
    expect(chaves).toEqual(BENEFICIOS.map(b => b.chave));
  });

  it('a tabela fica fechada: segurança por linha ligada e sem permissão direta', () => {
    expect(sql).toMatch(/alter table public\.cartao_beneficios_entregues enable row level security/);
    expect(sql).toMatch(/revoke all on public\.cartao_beneficios_entregues from anon, authenticated/i);
  });

  it('as funções abertas ao app são só para quem está logado, nunca anônimo ou público', () => {
    for (const f of ['cartao_cuidado_da_equipe(uuid)', 'cartoes_dos_clientes(text)', 'marcar_beneficio_entregue(uuid, text)', 'desfazer_beneficio_entregue(uuid, text)']) {
      expect(sql, f).toMatch(new RegExp(`revoke all on function public\\.${f.replace(/[()]/g, '\\$&')} from public, anon`, 'i'));
      expect(sql, f).toMatch(new RegExp(`grant execute on function public\\.${f.replace(/[()]/g, '\\$&')} to authenticated`, 'i'));
    }
  });
});
