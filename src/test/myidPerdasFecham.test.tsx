import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MyIDCalculator } from '@/utils/myid/calculator';
import {
  nomeAtualDaClassificacao, perdaPorAlertas, totalPerdasMyID,
} from '@/utils/myid/lossTable';
import { contarAlertasAtivos } from '@/utils/myid/scores';
import MyIDFormulaDisplay from '@/components/myid/MyIDFormulaDisplay';

const saudavel: Record<string, unknown> = {
  bloco_1_changes: ['none'], bloco_1_duracao: 'lt6w',
  bloco_2_pain_now: 0, bloco_2_pain_max: 0, bloco_2_red_flags: { none: true },
  bloco_3_work: 0, bloco_3_home: 0, bloco_3_exercise: 0, bloco_3_independence: 0, bloco_3_social: 0,
  bloco_4_fear_movement: 1, bloco_4_belief_damage: 1, bloco_4_avoidance: 1, bloco_4_self_efficacy: 10, bloco_4_expectation: 10,
  bloco_5a_quality: 10, bloco_5a_hours: 8, bloco_5a_awake: 'never', bloco_5a_disorders: ['none'],
  bloco_5b_tired_awake: 'never', bloco_5b_energy: 10, bloco_5c_stress: 0, bloco_5c_anxiety: 0, bloco_5c_control: 'very',
  bloco_5d_work_stress: 0, bloco_5d_family_conflict: 0, bloco_5d_financial_worry: 0,
  bloco_5e_lifestyle: 'very_active', bloco_5e_intensity: 'intense', bloco_5e_sitting_hours: 3,
  bloco_5f_water_liters: 2.5, bloco_5f_urine_color: 'clear', bloco_5f_dehydration_symptoms: { none: true }, bloco_5f_micturition: 7,
  bloco_5g_quality: 'excellent', bloco_5g_protein: 'all', bloco_5g_inflammatory: 'never', bloco_5g_fruits_portions: 5, bloco_5g_deficiency: 'none',
  bloco_5h_workspace: 'excellent', bloco_5h_bad_habits: ['none'], bloco_5h_sleep_position: 'back', bloco_5h_mattress: 'excellent', bloco_5h_sitting_continuous: 30,
  bloco_6_visceral_issues: ['none'],
};

function resultado(extra: Record<string, unknown>) {
  return new MyIDCalculator({ ...saudavel, ...extra } as never).getFullResult();
}

const casos: Array<[string, Record<string, unknown>]> = [
  ['tudo ótimo', {}],
  ['3 alertas', { bloco_2_red_flags: { fever: true, night_pain: true, weight_loss: true } }],
  ['1 alerta e corticoide', { bloco_2_red_flags: { fever: true }, bloco_6_corticoid: true }],
  ['dor, sono ruim e AINE diário', { bloco_2_pain_now: 6, bloco_2_pain_max: 8, bloco_5a_quality: 3, bloco_5a_hours: 5, bloco_6_daily_nsaid: true }],
  ['6 alertas, corticoide e tudo ruim (passa de 100)', {
    bloco_2_pain_now: 10, bloco_2_pain_max: 10, bloco_1_duracao: 'gt1y', bloco_1_changes: ['scare', 'load'],
    bloco_2_red_flags: { fever: true, night_pain: true, weight_loss: true, incontinence: true, progressive: true, neuropathy: true },
    bloco_3_work: 10, bloco_3_home: 10, bloco_3_exercise: 10, bloco_3_independence: 10, bloco_3_social: 10,
    bloco_4_fear_movement: 4, bloco_4_belief_damage: 4, bloco_4_avoidance: 4, bloco_4_self_efficacy: 0, bloco_4_expectation: 0,
    bloco_5a_quality: 0, bloco_5a_hours: 3, bloco_5a_awake: 'always', bloco_5b_tired_awake: 'always', bloco_5b_energy: 0,
    bloco_5c_stress: 10, bloco_5c_anxiety: 10, bloco_5c_control: 'none',
    bloco_5d_work_stress: 10, bloco_5d_family_conflict: 10, bloco_5d_financial_worry: 10,
    bloco_5e_lifestyle: 'very_sedentary', bloco_5e_intensity: 'none', bloco_5f_water_liters: 0.5, bloco_5f_urine_color: 'very_dark',
    bloco_5g_quality: 'very_poor', bloco_5g_protein: 'rarely', bloco_5g_deficiency: 'multiple', bloco_5h_workspace: 'none',
    bloco_5h_mattress: 'old', bloco_6_visceral_issues: ['a', 'b', 'c', 'd'], bloco_6_endometriosis: true, bloco_6_pcos: true, bloco_6_corticoid: true,
  }],
];

describe('a lista de perdas fecha com a nota', () => {
  it.each(casos)('%s: 100 − total = nota (com mínimo 0)', (_nome, extra) => {
    const r = resultado(extra) as Record<string, any>;
    const total = totalPerdasMyID(r.perdas_calculadas, contarAlertasAtivos(r), r.component_scores.MED);
    expect(total).toBeCloseTo(r.myid_100.total_perdas, 6);
    expect(r.MyID_score).toBeCloseTo(Math.max(0, Math.min(100, 100 - total)), 6);
  });

  it('cada alerta tira 3 pontos, no máximo 15', () => {
    expect([0, 1, 2, 5, 6, 9].map(perdaPorAlertas)).toEqual([0, 3, 6, 15, 15, 15]);
    expect(perdaPorAlertas(-2)).toBe(0);
  });

  it('conta só os seis alertas do cálculo', () => {
    const r = resultado({ bloco_2_red_flags: { fever: true, night_pain: true, weight_loss: false } });
    expect(contarAlertasAtivos(r)).toBe(2);
    expect(contarAlertasAtivos({ red_flag_alerts: ['a', 'b', 'c'] })).toBe(3);
    expect(contarAlertasAtivos(null)).toBe(0);
    expect(contarAlertasAtivos({ red_flags_details: { detected: true, alerts: [] } })).toBe(0);
  });
});

function montar(extra: Record<string, unknown>) {
  const r = resultado(extra) as Record<string, any>;
  render(
    <MyIDFormulaDisplay
      scores={r.component_scores}
      myidScore={r.MyID_score}
      perdas={r.perdas_calculadas}
      driverPrimario={r.myid_100.driver_primario}
      gatilhosCriticos={r.myid_100.gatilhos_criticos_ativados}
      hasRedFlags={r.red_flags_detected}
      alertasAtivos={contarAlertasAtivos(r)}
      hideGauge
    />,
  );
  return r;
}

describe('tela de perdas do MyID', () => {
  it('mostra "Alertas" e "Medicação" e o total fecha com a nota', () => {
    const r = montar({ bloco_2_red_flags: { fever: true, night_pain: true }, bloco_6_corticoid: true });
    expect(r.MyID_score).toBeCloseTo(100 - 6 - 5, 6);
    expect(screen.getByText('Alertas')).toBeInTheDocument();
    expect(screen.getByText('-6pts')).toBeInTheDocument();
    expect(screen.getByText('Medicação')).toBeInTheDocument();
    // aparece na lista de perdas e também no cartão de capacidade (que já mostrava a medicação)
    expect(screen.getAllByText('-5pts')).toHaveLength(2);
    expect(screen.getByText(/total: -11 pts/)).toBeInTheDocument();
  });

  it('sem alerta e sem remédio não aparecem linhas extras', () => {
    montar({ bloco_2_pain_now: 5, bloco_2_pain_max: 6 });
    expect(screen.queryByText('Alertas')).toBeNull();
    expect(screen.queryByText('Medicação')).toBeNull();
  });

  it('total sem casas decimais sobrando e aviso quando passa de 100', () => {
    const r = montar(casos[4][1]);
    expect(r.MyID_score).toBe(0);
    const cabecalho = screen.getByText(/total: -/);
    expect(cabecalho.textContent).toMatch(/total: -\d+(\.\d)? pts — a nota mínima é 0/);
    expect(within(cabecalho).queryByText(/\d\.\d{2,}/)).toBeNull();
  });
});

describe('nomes antigos de classificação', () => {
  it('"CRÍTICO" e "CRÍTICO SEVERO" viram os nomes atuais quando há nota MyID-100', () => {
    expect(nomeAtualDaClassificacao('CRÍTICO SEVERO', true)).toBe('ATENÇÃO PRIORITÁRIA');
    expect(nomeAtualDaClassificacao('CRÍTICO', true)).toBe('ATENÇÃO');
    expect(nomeAtualDaClassificacao(' crítico ', true)).toBe('ATENÇÃO');
  });
  it('no formato antigo (sem nota) "CRÍTICO" é outra faixa e não muda', () => {
    expect(nomeAtualDaClassificacao('CRÍTICO', false)).toBe('CRÍTICO');
    expect(nomeAtualDaClassificacao('EXTREMO', false)).toBe('EXTREMO');
  });
  it('nomes atuais e vazios ficam como estão', () => {
    expect(nomeAtualDaClassificacao('ATENÇÃO', true)).toBe('ATENÇÃO');
    expect(nomeAtualDaClassificacao('MODERADO', true)).toBe('MODERADO');
    expect(nomeAtualDaClassificacao(null, true)).toBe('');
    expect(nomeAtualDaClassificacao(undefined, false)).toBe('');
  });
});
