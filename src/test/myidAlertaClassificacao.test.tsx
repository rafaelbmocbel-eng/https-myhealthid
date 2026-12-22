import type { ComponentProps } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MyIDCalculator } from '@/utils/myid/calculator';
import { classificarMyID100 } from '@/utils/myid/lossTable';
import { contarAlertasAtivos } from '@/utils/myid/scores';
import { getMyIDInterpretation } from '@/utils/myidCalculations';
import MyIDFormulaDisplay from '@/components/myid/MyIDFormulaDisplay';
import { descricaoDaGravidade, rotuloDaGravidade } from '../../supabase/functions/_shared/myid-nota-prontuario';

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

type PropsDaTela = ComponentProps<typeof MyIDFormulaDisplay>;

interface ResultadoDoTeste {
  MyID_score: number;
  status: string;
  red_flags_detected: boolean;
  component_scores: PropsDaTela['scores'];
  perdas_calculadas: PropsDaTela['perdas'];
  myid_100: {
    classificacao: string;
    driver_primario: PropsDaTela['driverPrimario'];
    gatilhos_criticos_ativados: PropsDaTela['gatilhosCriticos'];
  };
}

function resultado(extra: Record<string, unknown>) {
  return new MyIDCalculator({ ...saudavel, ...extra } as never).getFullResult() as unknown as ResultadoDoTeste;
}

describe('sinal de alerta limita a faixa da nota', () => {
  it('com alerta, nota boa ou excelente vira MODERADO', () => {
    expect(classificarMyID100(95, false, true).nome).toBe('MODERADO');
    expect(classificarMyID100(85, false, true).nome).toBe('MODERADO');
    expect(classificarMyID100(84, false, true).nome).toBe('MODERADO');
    expect(classificarMyID100(70, false, true).nome).toBe('MODERADO');
  });

  it('sem alerta nada muda', () => {
    expect(classificarMyID100(95).nome).toBe('EXCELENTE');
    expect(classificarMyID100(95, false, false).nome).toBe('EXCELENTE');
    expect(classificarMyID100(80, false, false).nome).toBe('BOM');
    expect(classificarMyID100(80, true, false).nome).toBe('MODERADO');
  });

  it('o alerta não suaviza as faixas mais baixas', () => {
    expect(classificarMyID100(69, false, true).nome).toBe('MODERADO');
    expect(classificarMyID100(49, false, true).nome).toBe('ATENÇÃO');
    expect(classificarMyID100(29, false, true).nome).toBe('ATENÇÃO PRIORITÁRIA');
  });

  it('a cor do MODERADO com alerta não é verde nem amarela', () => {
    const c = classificarMyID100(95, false, true);
    expect(c.cor).toBe(classificarMyID100(60).cor);
  });

  it('cálculo completo: 3 alertas com o resto perfeito não sai EXCELENTE', () => {
    const r = resultado({ bloco_2_red_flags: { fever: true, night_pain: true, weight_loss: true } });
    expect(r.red_flags_detected).toBe(true);
    expect(r.MyID_score).toBeGreaterThanOrEqual(85);
    expect(r.status).toBe('MODERADO');
    expect(r.myid_100.classificacao).toBe('MODERADO');
  });

  it('cálculo completo: sem alerta e tudo ótimo continua EXCELENTE', () => {
    const r = resultado({});
    expect(r.red_flags_detected).toBe(false);
    expect(r.status).toBe('EXCELENTE');
  });

  it('a nota em si não muda por causa da regra', () => {
    const com = resultado({ bloco_2_red_flags: { fever: true } });
    const sem = resultado({});
    expect(sem.MyID_score - com.MyID_score).toBeCloseTo(3, 6);
    expect(contarAlertasAtivos(com)).toBe(1);
  });

  it('interpretação por nota respeita o alerta', () => {
    expect(getMyIDInterpretation(92, true).status).toBe('MODERADO');
    expect(getMyIDInterpretation(92, false).status).toBe('EXCELENTE');
  });

  it('a tela mostra MODERADO, e não EXCELENTE, quando há alerta', () => {
    const r = resultado({ bloco_2_red_flags: { fever: true, night_pain: true, weight_loss: true } });
    render(
      <MyIDFormulaDisplay
        scores={r.component_scores}
        myidScore={r.MyID_score}
        perdas={r.perdas_calculadas}
        driverPrimario={r.myid_100.driver_primario}
        gatilhosCriticos={r.myid_100.gatilhos_criticos_ativados}
        hasRedFlags={r.red_flags_detected}
        alertasAtivos={contarAlertasAtivos(r)}
      />,
    );
    expect(screen.queryByText('EXCELENTE')).toBeNull();
    expect(screen.getAllByText(/MODERAD/i).length).toBeGreaterThan(0);
  });
});

describe('texto da nota de prontuário', () => {
  const notas = [0, 10, 29, 30, 49, 50, 69, 70, 84, 85, 100];

  it.each(notas)('nota %i: nenhum texto usa "crítico/crítica"', (nota) => {
    for (const alerta of [false, true]) {
      const g = descricaoDaGravidade(nota, alerta);
      expect(`${g.texto} ${g.acao}`).not.toMatch(/CR[ÍI]TIC/i);
    }
  });

  it('as faixas seguem os nomes do app', () => {
    expect(rotuloDaGravidade(20, false)).toBe('ATENÇÃO PRIORITÁRIA');
    expect(rotuloDaGravidade(29, false)).toBe('ATENÇÃO PRIORITÁRIA');
    expect(rotuloDaGravidade(30, false)).toBe('ATENÇÃO');
    expect(rotuloDaGravidade(49, false)).toBe('ATENÇÃO');
    expect(rotuloDaGravidade(50, false)).toBe('SOBRECARGA MODERADA');
    expect(rotuloDaGravidade(69, false)).toBe('SOBRECARGA MODERADA');
    expect(rotuloDaGravidade(70, false)).toBe('BOA SAÚDE');
    expect(rotuloDaGravidade(84, false)).toBe('BOA SAÚDE');
    expect(rotuloDaGravidade(85, false)).toBe('EXCELENTE');
  });

  it('com sinal de alerta e nota acima de 69, pede avaliação clínica', () => {
    for (const nota of [70, 84, 85, 100]) {
      const g = descricaoDaGravidade(nota, true);
      expect(g.texto).toMatch(/^SINAL DE ALERTA MARCADO/);
      expect(g.acao).toBe('avaliação clínica complementar');
      expect(g.texto).not.toMatch(/EXCELENTE|BOA SAÚDE/);
    }
  });

  it('com alerta e nota baixa, a faixa baixa continua mandando', () => {
    expect(rotuloDaGravidade(40, true)).toBe('ATENÇÃO');
    expect(rotuloDaGravidade(60, true)).toBe('SOBRECARGA MODERADA');
  });
});
