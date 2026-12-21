import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  CONSENTIMENTO_MAPA_CURTO,
  CONSENTIMENTO_MAPA_ITENS,
  CONSENTIMENTO_MAPA_TITULO,
  CONSENTIMENTO_MAPA_VERSAO,
} from '@/lib/lgpd/consentimentoMapa';

const raiz = resolve(__dirname, '../..');
const ler = (caminho: string) => readFileSync(resolve(raiz, caminho), 'utf-8');

const DADOS_DA_CLINICA = /(para|pela|da|na|à|a)\s+cl[ií]nica|cl[ií]nica\s+(tem|ter[aá])\s+acesso/i;
const TODO_O_TEXTO = [CONSENTIMENTO_MAPA_TITULO, CONSENTIMENTO_MAPA_CURTO, ...CONSENTIMENTO_MAPA_ITENS.flatMap((i) => [i.titulo, i.texto])].join('\n');

describe('consentimento para compartilhar o mapa', () => {
  it('a versão do texto é a mesma que o banco exige', () => {
    expect(CONSENTIMENTO_MAPA_VERSAO).toBe('1.0');
    const sql = ler('supabase/migrations/20261221130000_pedido_de_contato_com_mapa.sql');
    expect(sql).toContain(`v_versao_atual constant text := '${CONSENTIMENTO_MAPA_VERSAO}';`);
  });

  it('não diz que os dados são para a clínica (regra de LGPD do Rafael)', () => {
    expect(TODO_O_TEXTO).not.toMatch(DADOS_DA_CLINICA);
  });

  it('diz que é opcional, o que vai, quem vê, a base legal e como retirar', () => {
    const por = Object.fromEntries(CONSENTIMENTO_MAPA_ITENS.map((i) => [i.titulo, i.texto]));
    expect(por['É opcional']).toContain('sem marcar nada');
    expect(por['O que vai']).toContain('nem o seu histórico clínico');
    expect(por['Quem vê']).toContain('Só o profissional que recebe o seu pedido');
    expect(por['Base legal']).toContain('art. 11, inciso I');
    expect(por['Base legal']).toContain('Não é um diagnóstico');
    expect(por['Como retirar']).toContain('Se ele recusar o pedido');
    expect(por['Como retirar']).toContain('excluir a sua conta');
  });

  it('o aceite curto fala só do que a pessoa marcou e que dá para retirar', () => {
    expect(CONSENTIMENTO_MAPA_CURTO).toContain('que marquei acima');
    expect(CONSENTIMENTO_MAPA_CURTO).toContain('Posso retirar esta autorização quando quiser');
  });

  it('a migração garante o que o texto promete: só o cliente altera, recusa apaga, versão e data ficam', () => {
    const sql = ler('supabase/migrations/20261221130000_pedido_de_contato_com_mapa.sql');
    expect(sql).toContain("if new.status = 'recusada' then");
    expect(sql).toContain('Só o cliente altera o que compartilhou do próprio mapa');
    expect(sql).toContain('new.mapa_consentimento_em := now();');
    expect(sql).toContain('new.mapa_consentimento_versao := old.mapa_consentimento_versao;');
  });

  it('a exclusão da conta apaga os pedidos (e com eles o resumo)', () => {
    const sql = ler('supabase/migrations/20261020120000_excluir_minha_conta_cliente.sql');
    expect(sql).toContain('DELETE FROM public.solicitacoes_conexao WHERE paciente_user_id = v_uid;');
  });
});
