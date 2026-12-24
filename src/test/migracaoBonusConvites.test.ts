import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const sql = readFileSync(join(__dirname, '..', '..', 'supabase', 'migrations', '20261225100000_bonus_convites.sql'), 'utf8');

function corpoDe(funcao: string): string {
  const inicio = sql.indexOf(`create or replace function public.${funcao}(`);
  expect(inicio, `função ${funcao} não encontrada`).toBeGreaterThan(-1);
  return sql.slice(inicio, sql.indexOf('$$;', sql.indexOf('as $$', inicio)));
}

const FUNCOES = [...sql.matchAll(/^create or replace function public\.(\w+)\(([^)]*)\)/gm)].map(m => ({
  nome: m[1],
  tipos: m[2].split(',').map(a => a.trim()).filter(Boolean).map(a => a.split(/\s+/)[1]).join(', '),
}));
const assinatura = (f: { nome: string; tipos: string }) => `${f.nome}\\(${f.tipos.replace(/[()]/g, '\\$&')}\\)`;

const SO_DO_SERVIDOR = ['bonus_convite_resolver', 'bonus_convite_registrar_cadastro'];
const DO_APP = [
  'bonus_convites_do_cliente', 'bonus_convites_da_equipe', 'bonus_convite_da_equipe', 'bonus_convite_buscar',
  'bonus_convite_registrar_indicacao', 'bonus_convite_cancelar', 'bonus_programa_salvar',
];
const INTERNAS = FUNCOES.filter(f => f.nome.startsWith('_bonus_') || f.nome === 'bonus_rotina_diaria');

describe('migração dos convites: portas fechadas', () => {
  it('as duas tabelas novas têm RLS ligada e nenhuma permissão direta para o app', () => {
    for (const t of ['bonus_convite_codigos', 'bonus_convites']) {
      expect(sql, t).toMatch(new RegExp(`alter table public\\.${t} enable row level security`, 'i'));
    }
    expect(sql).toMatch(/revoke all on public\.bonus_convite_codigos, public\.bonus_convites from anon, authenticated/i);
    expect(sql).not.toMatch(/create policy/i);
    expect(sql).not.toMatch(/grant (select|insert|update|delete|all)[^;]* on public\.bonus_/i);
  });

  it('toda função interna e a rotina diária ficam fechadas para anônimo e logado', () => {
    expect(INTERNAS.length).toBeGreaterThanOrEqual(15);
    for (const f of INTERNAS) {
      expect(sql, f.nome).toMatch(new RegExp(`revoke all on function public\\.${assinatura(f)} from public, anon, authenticated`, 'i'));
      expect(sql, f.nome).not.toMatch(new RegExp(`grant execute on function public\\.${assinatura(f)}`, 'i'));
    }
  });

  it('as duas funções do cadastro público são só da chave de serviço da Edge Function', () => {
    for (const nome of SO_DO_SERVIDOR) {
      const f = FUNCOES.find(x => x.nome === nome);
      expect(f, nome).toBeDefined();
      expect(sql, nome).toMatch(new RegExp(`revoke all on function public\\.${assinatura(f!)} from public, anon, authenticated`, 'i'));
      expect(sql, nome).toMatch(new RegExp(`grant execute on function public\\.${assinatura(f!)} to service_role`, 'i'));
      expect(sql, nome).not.toMatch(new RegExp(`grant execute on function public\\.${assinatura(f!)} to (anon|authenticated|public)`, 'i'));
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

  it('nenhuma função criada ficou sem destino: interna, do servidor ou do app', () => {
    const conhecidas = new Set([...INTERNAS.map(f => f.nome), ...SO_DO_SERVIDOR, ...DO_APP]);
    for (const f of FUNCOES) expect(conhecidas.has(f.nome), `${f.nome} sem regra de permissão`).toBe(true);
  });

  it('toda função tem caminho de busca fixo, e as que leem ou gravam dados são SECURITY DEFINER', () => {
    for (const f of FUNCOES) {
      const corpo = corpoDe(f.nome);
      const cabecalho = corpo.slice(0, corpo.indexOf('as $$'));
      expect(cabecalho, f.nome).toMatch(/set search_path = public/i);
      if (f.nome !== '_bonus_primeiro_nome') expect(cabecalho, f.nome).toMatch(/security definer/i);
    }
  });
});

describe('migração dos convites: regras que seguram o dinheiro', () => {
  it('os convites nascem desligados, separados do liga/desliga do programa', () => {
    expect(sql).toMatch(/add column if not exists convites_ativo boolean not null default false/i);
    expect(sql).toMatch(/add column if not exists convite_exige_sessao boolean not null default true/i);
    for (const f of ['_bonus_convite_apurar', 'bonus_convites_do_cliente', 'bonus_convite_da_equipe']) {
      expect(corpoDe(f), f).toMatch(/convites_ativo/);
    }
  });

  it('os valores e prazos só aceitam as faixas do banco', () => {
    expect(sql).toMatch(/v_convite_amigo int not null default 100 check \(v_convite_amigo between 0 and 1000\)/);
    expect(sql).toMatch(/convite_quando text not null default 'atendida' check \(convite_quando in \('atendida', 'atendida_paga'\)\)/);
    expect(sql).toMatch(/convites_por_mes int not null default 5 check \(convites_por_mes between 1 and 50\)/);
    expect(sql).toMatch(/convite_validade_dias int not null default 60 check \(convite_validade_dias between 7 and 365\)/);
  });

  it('cada pessoa só pode ser convidada uma vez e nunca por si mesma', () => {
    expect(sql).toMatch(/convidado_id uuid not null unique references public\.pacientes/);
    expect(sql).toMatch(/constraint bonus_convites_pessoas_diferentes check \(convidador_id <> convidado_id\)/);
    expect(sql).toMatch(/constraint bonus_convites_equipe_tem_motivo check \(origem <> 'equipe' or motivo is not null\)/);
  });

  it('o pagamento é gravado uma vez só: chave única por convite no livro-razão, nunca apagada', () => {
    const corpo = corpoDe('_bonus_convite_apurar');
    expect(corpo).toMatch(/'convite\|' \|\| c\.id::text/);
    expect(corpo).toMatch(/'boas_vindas\|' \|\| c\.id::text/);
    expect(corpo.match(/on conflict \(paciente_id, chave\) where tipo = 'ganho' do nothing/g)).toHaveLength(2);
    expect(sql).not.toMatch(/delete from public\.bonus_lancamentos/i);
  });

  it('só paga com programa e convites ligados, trava o convite e confere o prazo, a sessão e o pagamento', () => {
    const corpo = corpoDe('_bonus_convite_apurar');
    expect(corpo).toMatch(/from public\.bonus_convites where id = p_convite for update/);
    expect(corpo).toMatch(/if not g\.ativo or not g\.convites_ativo then return; end if/);
    expect(corpo).toMatch(/_bonus_primeira_sessao\(c\.convidado_id\)/);
    expect(corpo).toMatch(/v_primeira > c\.valido_ate/);
    expect(corpo).toMatch(/g\.convite_quando = 'atendida_paga' and not public\._bonus_ja_pagou\(c\.convidado_id\)/);
    expect(corpo).toMatch(/situacao = 'vencido'/);
  });

  it('passou do limite do mês, o convite espera na fila e as boas-vindas não esperam', () => {
    const corpo = corpoDe('_bonus_convite_apurar');
    expect(corpo).toMatch(/v_no_mes >= g\.convites_por_mes/);
    expect(corpo).toMatch(/situacao = 'em_fila'/);
    expect(corpo.indexOf("'boas_vindas|'")).toBeLessThan(corpo.indexOf("set situacao = 'em_fila'"));
  });

  it('quem convida trava a fila inteira; o convidado, a equipe e a rotina só TENTAM a trava, sem esperar', () => {
    expect(corpoDe('_bonus_convite_do_convidado_apurar')).toMatch(/pg_try_advisory_xact_lock\(hashtextextended\(r\.convidador_id::text, 44\)\)/);
    expect(corpoDe('bonus_convites_da_equipe')).toMatch(/pg_try_advisory_xact_lock\(hashtextextended\(r\.convidador_id::text, 44\)\)/);
    expect(corpoDe('bonus_rotina_diaria')).toMatch(/pg_try_advisory_xact_lock\(hashtextextended\(r\.convidador_id::text, 44\)\)/);
    expect(corpoDe('_bonus_convites_do_convidador')).toMatch(/order by c\.criado_em, c\.id/);
  });

  it('o cadastro público recusa em silêncio e confere pessoa, telefone, cliente antigo, equipe e direito de quem convidou', () => {
    const corpo = corpoDe('bonus_convite_registrar_cadastro');
    for (const motivo of ['codigo_invalido', 'cadastro_inexistente', 'mesma_pessoa', 'ja_convidado', 'convite_indisponivel', 'outra_equipe', 'telefone_de_quem_convidou', 'ja_era_cliente']) {
      expect(corpo, motivo).toContain(`'${motivo}'`);
    }
    expect(corpo).not.toMatch(/raise exception/i);
    expect(corpo).toMatch(/exception when unique_violation/);
  });

  it('o link público só devolve primeiro nome, slug e o bônus do convidado, e só com o código certo', () => {
    const corpo = corpoDe('bonus_convite_resolver');
    expect(corpo).toMatch(/\^\[A-HJ-NP-Z2-9\]\{6\}\$/);
    expect(corpo).toMatch(/jsonb_build_object\('valido', true, 'primeiro_nome', public\._bonus_primeiro_nome\(p\.nome\), 'slug', v_slug,\s+'bonus_convidado', g\.v_convite_convidado\)/);
    expect(corpo).not.toMatch(/sobrenome|telefone|email/i);
  });

  it('o cliente nunca recebe sobrenome, telefone, e-mail nem id da pessoa convidada', () => {
    const corpo = corpoDe('bonus_convites_do_cliente');
    const lista = corpo.slice(corpo.indexOf("jsonb_build_object(\n               'id', c.id"), corpo.indexOf(') as j'));
    expect(lista).toContain("'id', c.id");
    expect(lista).not.toMatch(/sobrenome|telefone|email|convidado_id|b\.id/i);
    expect(lista).toMatch(/'nome', case when c\.nome_visivel then public\._bonus_primeiro_nome\(b\.nome\) end/);
    expect(corpo.match(/b\.nome/g)).toHaveLength(1);
  });

  it('a equipe só registra antes da 1ª sessão, com motivo, e guarda quem registrou', () => {
    const corpo = corpoDe('bonus_convite_registrar_indicacao');
    for (const erro of ['sem_acesso', 'tipo_invalido', 'motivo_obrigatorio', 'mesma_pessoa', 'convite_indisponivel', 'outra_equipe', 'ja_convidado', 'ja_fez_sessao', 'ja_convidou_de_volta']) {
      expect(corpo, erro).toContain(erro);
    }
    expect(corpo).toMatch(/registrado_por[\s\S]*auth\.uid\(\)/);
  });

  it('cancelar trava o convite, exige motivo e só vale para convite que ainda espera', () => {
    const corpo = corpoDe('bonus_convite_cancelar');
    expect(corpo).toMatch(/for update/i);
    expect(corpo).toMatch(/motivo_obrigatorio/);
    expect(corpo).toMatch(/c\.situacao not in \('aguardando', 'em_fila'\)/);
    expect(corpo).toMatch(/convite_ja_resolvido/);
  });

  it('a recepção recebe os valores e o custo vazios', () => {
    const corpo = corpoDe('bonus_convites_da_equipe');
    expect(corpo).toMatch(/v_ver boolean := public\.clinica_que_recepciono\(\) is null/);
    expect(corpo).toMatch(/'bonus_pagos_no_mes', case when v_ver then v_pagos end/);
    expect(corpo).toMatch(/'custo_por_cliente_novo', case when v_ver/);
  });

  it('ganhar por convite não conta no teto mensal dos ganhos recorrentes', () => {
    const corpo = corpoDe('_bonus_sincronizar');
    expect(corpo).toMatch(/l\.regra in \('carimbo', 'mes_completo', 'mes_sem_faltar', 'pagamento'\)/);
    expect(corpo.slice(corpo.indexOf('v_teto := g.teto_mensal'))).not.toMatch(/l\.regra in \([^)]*'convite'/);
  });

  it('a lista de reverter cobre as funções novas', () => {
    const cabecalho = sql.slice(0, sql.indexOf('-- 1) Regras do programa e tabelas'));
    for (const nome of [...SO_DO_SERVIDOR, ...DO_APP.filter(n => n !== 'bonus_programa_salvar'), '_bonus_convite_apurar', '_bonus_convites_visiveis', '_bonus_vejo_paciente']) {
      expect(cabecalho, nome).toContain(`public.${nome}(`);
    }
  });

  it('o teste de banco desta migração existe e confere o plano', () => {
    const teste = readFileSync(join(__dirname, '..', '..', 'supabase', 'tests', 'database', '45_bonus_convites.test.sql'), 'utf8');
    expect(teste).toMatch(/select plan\(\d+\)/);
  });
});
