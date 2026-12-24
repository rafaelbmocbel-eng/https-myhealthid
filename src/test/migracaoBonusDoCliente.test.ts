import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const sql = readFileSync(join(__dirname, '..', '..', 'supabase', 'migrations', '20261224150000_bonus_do_cliente.sql'), 'utf8');

function corpoDe(funcao: string): string {
  const inicio = sql.indexOf(`create or replace function public.${funcao}(`);
  expect(inicio, `função ${funcao} não encontrada`).toBeGreaterThan(-1);
  return sql.slice(inicio, sql.indexOf('$$;', sql.indexOf('as $$', inicio)));
}

const FUNCOES = [...sql.matchAll(/^create or replace function public\.(\w+)\(([^)]*)\)/gm)].map(m => ({
  nome: m[1],
  tipos: m[2].split(',').map(a => a.trim()).filter(Boolean).map(a => a.split(/\s+/)[1]).join(', '),
}));
const INTERNAS = FUNCOES.filter(f => f.nome.startsWith('_bonus_'));
const DE_FORA = FUNCOES.filter(f => !f.nome.startsWith('_') && f.nome !== 'bonus_rotina_diaria');

describe('migração do bônus do cliente: portas fechadas', () => {
  it('as quatro tabelas têm RLS ligada e nenhuma permissão direta para o app', () => {
    for (const t of ['bonus_programas', 'bonus_itens', 'bonus_trocas', 'bonus_lancamentos']) {
      expect(sql, t).toMatch(new RegExp(`alter table public\\.${t} enable row level security`, 'i'));
    }
    expect(sql).toMatch(/revoke all on public\.bonus_programas, public\.bonus_itens, public\.bonus_trocas, public\.bonus_lancamentos from anon, authenticated/i);
    expect(sql).not.toMatch(/create policy/i);
    expect(sql).not.toMatch(/grant (select|insert|update|delete|all)[^;]* on public\.bonus_/i);
  });

  it('toda função interna e a rotina diária ficam fechadas para anônimo e logado', () => {
    expect(INTERNAS.length).toBeGreaterThan(15);
    for (const f of [...INTERNAS, { nome: 'bonus_rotina_diaria', tipos: '' }]) {
      const assinatura = `${f.nome}\\(${f.tipos.replace(/[()]/g, '\\$&')}\\)`;
      expect(sql, f.nome).toMatch(new RegExp(`revoke all on function public\\.${assinatura} from public, anon, authenticated`, 'i'));
      expect(sql, f.nome).not.toMatch(new RegExp(`grant execute on function public\\.${assinatura}`, 'i'));
    }
  });

  it('as funções do app só saem para quem está logado, nunca para anônimo ou público', () => {
    expect(DE_FORA.length).toBe(13);
    for (const f of DE_FORA) {
      const assinatura = `${f.nome}\\(${f.tipos}\\)`;
      expect(sql, f.nome).toMatch(new RegExp(`revoke all on function public\\.${assinatura} from public, anon`, 'i'));
      expect(sql, f.nome).toMatch(new RegExp(`grant execute on function public\\.${assinatura} to authenticated`, 'i'));
    }
  });

  it('toda função tem caminho de busca fixo, e as que leem ou gravam dados são SECURITY DEFINER', () => {
    const SEM_DADOS = /^_bonus_(nome_mes|nome_carimbo|inicio_do_periodo|codigo)$/;
    for (const f of FUNCOES) {
      const corpo = corpoDe(f.nome);
      const cabecalho = corpo.slice(0, corpo.indexOf('as $$'));
      expect(cabecalho, f.nome).toMatch(/set search_path = public/i);
      if (!SEM_DADOS.test(f.nome)) expect(cabecalho, f.nome).toMatch(/security definer/i);
    }
  });
});

describe('migração do bônus do cliente: regras que seguram o dinheiro', () => {
  it('só o dono do programa (administrador da clínica ou profissional sem clínica) define regras e catálogo', () => {
    expect(corpoDe('_bonus_sou_dono')).toMatch(/g\.clinica_id = public\.clinica_que_administro\(\)/);
    expect(corpoDe('_bonus_sou_dono')).toMatch(/g\.terapeuta_id = auth\.uid\(\)/);
    for (const f of ['bonus_programa_obter', 'bonus_programa_salvar', 'bonus_item_salvar']) {
      expect(corpoDe(f), f).toMatch(/so_administrador|so_profissional|_bonus_programa_do_dono/);
    }
  });

  it('o programa nasce desligado e cada ligada recomeça de hoje, sem ganho retroativo', () => {
    expect(sql).toMatch(/ativo\s+boolean not null default false/i);
    expect(corpoDe('bonus_programa_salvar')).toMatch(/desde/);
    expect(corpoDe('_bonus_sincronizar')).toMatch(/desde/);
  });

  it('ganho nunca é apagado: o livro-razão só ganha linhas e anula troca desfeita', () => {
    expect(sql).not.toMatch(/delete from public\.bonus_lancamentos/i);
    expect(corpoDe('bonus_cancelar_troca')).toMatch(/update public\.bonus_lancamentos set anulado_em/i);
    expect(corpoDe('bonus_recusar_troca')).toMatch(/update public\.bonus_lancamentos set anulado_em/i);
    expect(corpoDe('_bonus_vencer_pedidos')).toMatch(/anulado_em/);
  });

  it('o teto mensal e o limite de pagamentos por mês valem no servidor', () => {
    expect(corpoDe('_bonus_sincronizar')).toMatch(/teto_mensal/);
    expect(corpoDe('_bonus_sincronizar')).toMatch(/max_pagamentos_mes/);
  });

  it('o pedido de troca trava o cliente e confere dono, item ativo, limite, pedidos abertos e saldo', () => {
    const corpo = corpoDe('bonus_pedir_troca');
    expect(corpo).toMatch(/_bonus_dono_do_cartao\(p_paciente_id\)/);
    expect(corpo).toMatch(/pg_advisory_xact_lock\(hashtextextended\(p_paciente_id::text/);
    expect(corpo).toMatch(/i\.id = p_item_id and i\.programa_id = v_prog and i\.ativo/);
    for (const erro of ['programa_desligado', 'item_indisponivel', 'muitos_pedidos', 'limite_do_periodo', 'saldo_insuficiente']) {
      expect(corpo, erro).toContain(erro);
    }
    expect(corpo).toMatch(/v_saldo < v_item\.custo/);
  });

  it('o pedido grava a retirada do saldo e o preço do item na hora, para a troca não mudar depois', () => {
    const corpo = corpoDe('bonus_pedir_troca');
    expect(corpo).toMatch(/insert into public\.bonus_trocas[\s\S]*item_nome, item_tipo, desconto_pct, quem_entrega, custo/);
    expect(corpo).toMatch(/'troca', -v_item\.custo/);
  });

  it('entregar e recusar travam a troca e só resolvem pedido em aberto', () => {
    for (const f of ['bonus_entregar_troca', 'bonus_recusar_troca']) {
      const corpo = corpoDe(f);
      expect(corpo, f).toMatch(/for update/i);
      expect(corpo, f).toMatch(/troca_ja_resolvida/);
      expect(corpo, f).toMatch(/_bonus_acesso_troca\(/);
    }
    expect(corpoDe('bonus_entregar_troca')).toMatch(/pedido_vencido/);
  });

  it('ajuste manual exige motivo, limita o valor e só deixa tirar o que existe', () => {
    const corpo = corpoDe('bonus_ajustar');
    expect(corpo).toMatch(/motivo_obrigatorio/);
    expect(corpo).toMatch(/saldo_insuficiente/);
  });

  it('o cliente só mexe no próprio cartão: cancelar também confere o dono e trava a troca', () => {
    const corpo = corpoDe('bonus_cancelar_troca');
    expect(corpo).toMatch(/for update/i);
    expect(corpo).toMatch(/not public\._bonus_dono_do_cartao\(t\.paciente_id\)/);
    expect(corpo).toMatch(/troca_ja_resolvida/);
  });

  it('a lista de reverter cobre todas as funções criadas', () => {
    const cabecalho = sql.slice(0, sql.indexOf('-- 1) Tabelas'));
    for (const f of FUNCOES) {
      expect(cabecalho, f.nome).toContain(`public.${f.nome}(${f.tipos})`);
    }
  });

  it('a rotina diária agenda só onde o pg_cron existe', () => {
    expect(sql).toMatch(/to_regnamespace\('cron'\) is not null/);
    expect(sql).toMatch(/cron\.schedule\('bonus-rotina-diaria'/);
  });
});
