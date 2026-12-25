import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MESES_DO_NIVEL, NOME_DA_CLASSIFICACAO } from '@/lib/cartaoCuidado';
import { ORDEM_DAS_CLASSIFICACOES } from '@/lib/cartaoDaEquipe';

const pasta = join(__dirname, '..', '..', 'supabase', 'migrations');
const sql = readFileSync(join(pasta, '20261225110000_classificacao_do_cartao.sql'), 'utf8');
const sqlDosNiveis = readFileSync(join(pasta, '20261224130000_cartao_para_a_equipe.sql'), 'utf8');

function corpoDe(texto: string, funcao: string): string {
  const inicio = texto.indexOf(`function public.${funcao}`);
  expect(inicio, `função ${funcao} não encontrada`).toBeGreaterThan(-1);
  return texto.slice(inicio, texto.indexOf('$$;', inicio));
}

describe('migração da classificação: números iguais aos do código', () => {
  const escada = [...corpoDe(sql, '_cartao_classificacoes').matchAll(/'chave', '(\w+)', 'pontos', (\d+)/g)]
    .map(m => ({ chave: m[1], pontos: Number(m[2]) }));

  it('as seis classificações do banco são as da tela, na mesma ordem', () => {
    expect(escada.map(e => e.chave)).toEqual(ORDEM_DAS_CLASSIFICACOES);
    expect(Object.keys(NOME_DA_CLASSIFICACAO)).toEqual(ORDEM_DAS_CLASSIFICACOES);
  });

  it('os cortes são 0, 1, 10, 20, 40 e 60 pontos, sempre crescendo, e o Início começa no zero', () => {
    expect(escada.map(e => e.pontos)).toEqual([0, 1, 10, 20, 40, 60]);
    expect(escada[0]).toEqual({ chave: 'inicio', pontos: 0 });
  });

  it('as marcas de meses seguidos da tela são as de _cartao_niveis no banco', () => {
    const noBanco = Object.fromEntries(
      [...corpoDe(sqlDosNiveis, '_cartao_niveis').matchAll(/'chave', '(\w+)', 'meses', (\d+)/g)].map(m => [m[1], Number(m[2])]),
    );
    expect(MESES_DO_NIVEL).toEqual(noBanco);
  });

  it('as funções internas ficam fechadas e as do app só abrem para quem está logado', () => {
    for (const f of ['_cartao_classificacoes()', '_cartao_classificacao(int)']) {
      expect(sql, f).toMatch(new RegExp(`revoke all on function public\\.${f.replace(/[()]/g, '\\$&')} from public, anon, authenticated`, 'i'));
    }
    for (const f of ['cartao_cuidado(uuid)', 'cartao_cuidado_da_equipe(uuid)', 'cartoes_dos_clientes(text)']) {
      expect(sql, f).toMatch(new RegExp(`revoke all on function public\\.${f.replace(/[()]/g, '\\$&')} from public, anon`, 'i'));
      expect(sql, f).toMatch(new RegExp(`grant execute on function public\\.${f.replace(/[()]/g, '\\$&')} to authenticated`, 'i'));
    }
  });

  it('o cliente continua sem ver o ranking: a função dele não devolve posição nem outros clientes', () => {
    const corpo = corpoDe(sql, 'cartao_cuidado(p_paciente_id uuid)');
    expect(corpo).not.toMatch(/posicao|ranking|cartoes_dos_clientes/i);
  });
});
