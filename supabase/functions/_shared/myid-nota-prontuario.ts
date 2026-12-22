// Texto da nota de prontuário gerada quando o cliente conclui o MyID.
// Segue os mesmos nomes de faixa do app (sem "crítico") e, com sinal de alerta
// marcado, não descreve a nota como "boa" ou "excelente": pede avaliação clínica.

export interface GravidadeDaNota {
  texto: string;
  acao: string;
}

export function descricaoDaGravidade(nota: number, temSinalDeAlerta: boolean): GravidadeDaNota {
  if (nota <= 29) {
    return {
      texto: "ATENÇÃO PRIORITÁRIA — Sobrecarga em vários domínios ao mesmo tempo. Abordagem multidisciplinar e acompanhamento presencial próximo recomendados.",
      acao: "intervenção multidisciplinar prioritária",
    };
  }
  if (nota <= 49) {
    return {
      texto: "ATENÇÃO — O perfil indica demandas que excedem de forma importante a capacidade de regulação do paciente. Intervenção prioritária recomendada.",
      acao: "intervenção prioritária",
    };
  }
  if (nota <= 69) {
    return {
      texto: "SOBRECARGA MODERADA — Há desequilíbrio entre demandas e capacidades de recuperação. Monitoramento frequente e ajustes terapêuticos são indicados.",
      acao: "monitoramento e ajustes",
    };
  }
  if (temSinalDeAlerta) {
    return {
      texto: "SINAL DE ALERTA MARCADO — A nota está boa, mas há sinal de alerta nas respostas. Avaliação clínica complementar antes de definir condutas.",
      acao: "avaliação clínica complementar",
    };
  }
  if (nota <= 84) {
    return {
      texto: "BOA SAÚDE — Perfil bom com espaço para otimização. Tratamento conservador e ajustes de estilo de vida recomendados.",
      acao: "manutenção e prevenção",
    };
  }
  return {
    texto: "EXCELENTE — O paciente apresenta boa capacidade de regulação com demandas controláveis. Manutenção e prevenção são o foco.",
    acao: "manutenção e prevenção",
  };
}

export function rotuloDaGravidade(nota: number, temSinalDeAlerta: boolean): string {
  return descricaoDaGravidade(nota, temSinalDeAlerta).texto.split("—")[0].trim();
}
