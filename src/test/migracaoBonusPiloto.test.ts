import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const sql = readFileSync(join(__dirname, '..', '..', 'supabase', 'migrations', '20261225150000_bonus_piloto.sql'), 'utf8');

function corpoDe(funcao: string): string {
  const inicio = sql.indexOf(`create or replace function public.${funcao}(`);
  expect(inicio, `função ${funcao} não encontrada`).toBeGreaterThan(-1);
  return sql.slice(inicio, sql.indexOf('$$;', sql.indexOf('as $$', inicio)));
}

const FUNCOES = [...sql.matchAll(/^create or replace function public\.(\w+)\(([^)]*)\)/gm)].map(m => ({
  nome: m[1],
  tipos: m[2].split(',').map(a => a.trim()).filter(Boolean).map(a => a.split(/\s+/)[1]).join(', '),
}));
const assinatura = (f: { nome: string; tipos: string }) => `${f.nome}\\(${f.tipos.replace(/[()]/g, '\\$&').replace(/\[\]/g, '\\[\\]')}\\)`;

const INTERNAS = FUNCOES.filter(f => f.nome.startsWith('_bonus_'));
const DO_APP = ['bonus_piloto_listar', 'bonus_piloto_buscar', 'bonus_piloto_adicionar', 'bonus_piloto_tirar', 'bonus_programa_salvar', 'bonus_do_cliente_da_equipe'];
const SO_DO_DONO = ['bonus_piloto_listar', 'bonus_piloto_buscar', 'bonus_piloto_adicionar', 'bonus_piloto_tirar'];

describe('migração do piloto do bônus: portas fechadas', () => {
  it('a tabela nova tem RLS ligada e nenhuma permissão direta para o app', () => {
    expect(sql).toMatch(/alter table public\.bonus_piloto_clientes enable row level security/i);
    expect(sql).toMatch(/revoke all on public\.bonus_piloto_clientes from anon, authenticated/i);
    expect(sql).not.toMatch(/create policy/i);
    expect(sql).not.toMatch(/grant (select|insert|update|delete|all)[^;]* on public\.bonus_/i);
  });

  it('toda função interna fica fechada para anônimo e logado', () => {
    expect(INTERNAS.length).toBeGreaterThanOrEqual(5);
    for (const f of INTERNAS) {
      expect(sql, f.nome).toMatch(new RegExp(`revoke all on function public\\.${assinatura(f)} from public, anon, authenticated`, 'i'));
      expect(sql, f.nome).not.toMatch(new RegExp(`grant execute on function public\\.${assinatura(f)}`, 'i'));
    }
  });

  it('as funções do app só saem para quem está logado, nunca para anônimo ou público', () => {
    for (const nome of DO_APP) {
      const f = FUNCOES.find(x => x.nome === nome);
      expect(f, nome).toBeDefined();
      expect(sql, nome).toMatch(new RegExp(`revoke all on function public\\.${assinatura(f!)} from public, anon`, 'i'));
      expect(sql, nome).toMatch(new RegExp(`grant execute on function public\\.${assinatura(f!)} to authenticated`, 'i'));
    }
  });

  it('toda função é SECURITY DEFINER com o caminho de busca fixo', () => {
    for (const f of FUNCOES) {
      const corpo = corpoDe(f.nome);
      const cabeca = corpo.slice(0, corpo.indexOf('as $$'));
      expect(cabeca, f.nome).toMatch(/security definer/i);
      expect(cabeca, f.nome).toMatch(/set search_path = public/i);
    }
  });
});

describe('migração do piloto do bônus: regras que seguram o desenho', () => {
  it('só o dono do programa mexe na lista do piloto (e a lista nunca cria programa)', () => {
    for (const nome of SO_DO_DONO) {
      expect(corpoDe(nome), nome).toMatch(/_bonus_programa_do_dono\(false\)/);
    }
  });

  it('o programa que vale para o cliente devolve vazio a quem está fora do piloto', () => {
    const corpo = corpoDe('_bonus_programa_do_paciente');
    expect(corpo).toMatch(/_bonus_programa_bruto\(p_paciente\)/);
    expect(corpo).toMatch(/not g\.so_piloto/);
    expect(corpo).toMatch(/bonus_piloto_clientes/);
    expect(corpo).toMatch(/x\.ativo/);
  });

  it('quem entra só ganha a partir do dia em que entrou; quem vem depois da abertura, a partir da abertura', () => {
    const corpo = corpoDe('_bonus_sincronizar');
    expect(corpo).toMatch(/v_desde := greatest\(g\.desde, v_entrada\)/);
    expect(corpo).toMatch(/v_desde := greatest\(g\.desde, g\.aberto_a_todos_desde\)/);
  });

  it('tirar do piloto apura antes, recusa com pedido de troca aberto e guarda o dia da saída', () => {
    const corpo = corpoDe('bonus_piloto_tirar');
    expect(corpo).toMatch(/troca_pendente/);
    expect(corpo).toMatch(/_bonus_sincronizar\(p_paciente\)/);
    expect(corpo.indexOf('_bonus_sincronizar')).toBeLessThan(corpo.indexOf('update public.bonus_piloto_clientes'));
    expect(corpo).toMatch(/saiu_em = v_hoje/);
    expect(corpo).not.toMatch(/delete from/i);
  });

  it('colocar no piloto só aceita cliente ativo da equipe do dono e quem volta recomeça hoje', () => {
    const corpo = corpoDe('bonus_piloto_adicionar');
    expect(corpo).toMatch(/cliente_fora_da_equipe/);
    expect(corpo).toMatch(/_cartao_acesso_equipe\(v_id\)/);
    expect(corpo).toMatch(/_bonus_programa_bruto\(v_id\) is distinct from v_prog/);
    expect(corpo).toMatch(/desde = v_hoje/);
    expect(corpo).toMatch(/cardinality\(p_pacientes\) > 50/);
  });

  it('abrir para todos grava o dia e o piloto não convive com os convites', () => {
    const corpo = corpoDe('bonus_programa_salvar');
    expect(corpo).toMatch(/aberto_a_todos_desde = case when g\.so_piloto and not v_piloto then public\._cartao_hoje\(\)/);
    expect(corpo).toMatch(/convites_so_sem_piloto/);
    expect(sql).toMatch(/check \(not \(so_piloto and convites_ativo\)\)/);
  });

  it('a equipe recebe o estado do piloto mesmo quando o cliente está fora', () => {
    const corpo = corpoDe('bonus_do_cliente_da_equipe');
    expect(corpo).toMatch(/'participa'/);
    expect(corpo).toMatch(/'pode_gerir'/);
    expect(corpo).toMatch(/'programa_ligado'/);
  });

  it('nada novo nasce ligado: a chave do piloto começa desligada', () => {
    expect(sql).toMatch(/add column if not exists so_piloto boolean not null default false/);
  });
});
