import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const sql = readFileSync(join(__dirname, '..', '..', 'supabase', 'migrations', '20261224140000_pontos_do_cartao.sql'), 'utf8');

function corpoDe(funcao: string): string {
  const inicio = sql.indexOf(`function public.${funcao}`);
  expect(inicio, `função ${funcao} não encontrada`).toBeGreaterThan(-1);
  return sql.slice(inicio, sql.indexOf('$$;', inicio));
}

describe('migração dos pontos do cartão', () => {
  it('um ponto por carimbo, no máximo a meta do mês, somando todo o histórico do cliente', () => {
    const corpo = corpoDe('_cartao_pontos');
    expect(corpo).toMatch(/least\(x\.n, public\._cartao_meta\(\)\)/);
    expect(corpo).toMatch(/_cartao_eventos\(p_paciente, date '2000-01-01'\)/);
    expect(corpo).toMatch(/group by e\.mes/);
  });

  it('a função de pontos é interna: ninguém de fora chama direto', () => {
    expect(sql).toMatch(/revoke all on function public\._cartao_pontos\(uuid\) from public, anon, authenticated/i);
    expect(sql).not.toMatch(/grant execute on function public\._cartao_pontos/i);
  });

  it('as duas telas da equipe devolvem os pontos', () => {
    expect(corpoDe('cartao_cuidado_da_equipe')).toMatch(/'pontos', public\._cartao_pontos\(p_paciente_id\)/);
    expect(corpoDe('cartoes_dos_clientes')).toMatch(/public\._cartao_pontos\(p\.id\) as pontos/);
    expect(corpoDe('cartoes_dos_clientes')).toMatch(/'pontos', b\.pontos/);
  });

  it('o cartão do cliente não muda: a migração não mexe nele nem no resumo que ele usa', () => {
    expect(sql).not.toMatch(/function public\.cartao_cuidado\s*\(/);
    expect(sql).not.toMatch(/function public\._cartao_resumo/);
  });

  it('as funções da equipe continuam só para quem está logado, nunca anônimo ou público', () => {
    for (const f of ['cartao_cuidado_da_equipe(uuid)', 'cartoes_dos_clientes(text)']) {
      const nome = f.replace(/[()]/g, '\\$&');
      expect(sql, f).toMatch(new RegExp(`revoke all on function public\\.${nome} from public, anon`, 'i'));
      expect(sql, f).toMatch(new RegExp(`grant execute on function public\\.${nome} to authenticated`, 'i'));
    }
  });
});
