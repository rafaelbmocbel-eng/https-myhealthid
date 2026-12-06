/** Tempo máximo esperando o modelo de pose baixar e rodar; passado isso o app segue só com a marcação à mão. Escolha de projeto (o vídeo espera 20 s pelos metadados). */
export const TEMPO_MAX_POSE_MS = 20_000;

/** O modelo de pose não respondeu a tempo (internet lenta ou pendurada). */
export class TempoEsgotadoDaPose extends Error {
  constructor() {
    super('A marcação automática demorou demais.');
    this.name = 'TempoEsgotadoDaPose';
  }
}

export const MSG_POSE_SEM_MODELO = 'Não consegui carregar a marcação automática agora (talvez sem internet). Marque os pontos à mão ou toque no botão das estrelinhas (Automático) para tentar de novo.';
export const MSG_POSE_DEMOROU = 'A marcação automática demorou demais (a internet pode estar lenta). Marque os pontos à mão ou toque no botão das estrelinhas (Automático) para tentar de novo.';

export const mensagemDaFalhaDaPose = (erro: unknown) => (erro instanceof TempoEsgotadoDaPose ? MSG_POSE_DEMOROU : MSG_POSE_SEM_MODELO);

/** Espera `promessa` por no máximo `ms`; se o tempo acabar, rejeita com `TempoEsgotadoDaPose` (a promessa original segue por conta própria). */
export function comLimiteDeTempo<T>(promessa: Promise<T>, ms: number = TEMPO_MAX_POSE_MS): Promise<T> {
  return new Promise<T>((ok, falha) => {
    const relogio = setTimeout(() => falha(new TempoEsgotadoDaPose()), ms);
    promessa.then(
      (v) => { clearTimeout(relogio); ok(v); },
      (e: unknown) => { clearTimeout(relogio); falha(e); },
    );
  });
}
