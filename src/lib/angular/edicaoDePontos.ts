import { MEDIDAS, type Medida, type Ponto } from '@/lib/angular/medidas';

export interface RefPonto { medida: string; indice: number }

// O Automático copia o mesmo ponto do modelo para várias medidas (cotovelo do braço e da linha dos cotovelos, por exemplo).
// Dois pontos de medidas diferentes no mesmo lugar, com tolerância de meio pixel da foto, são tratados como o mesmo ponto do corpo.
const COINCIDE_PX = 0.5;

/** Pontos de OUTRAS medidas que estão exatamente onde o ponto `medida[indice]` está: andam junto quando ele é arrastado. */
export function copiasDoPonto(pontos: Record<string, Ponto[]>, medida: string, indice: number): RefPonto[] {
  const alvo = pontos[medida]?.[indice];
  if (!alvo) return [];
  const copias: RefPonto[] = [];
  for (const [id, lista] of Object.entries(pontos)) {
    if (id === medida) continue;
    lista.forEach((q, i) => {
      if (Math.abs(q.x - alvo.x) <= COINCIDE_PX && Math.abs(q.y - alvo.y) <= COINCIDE_PX) copias.push({ medida: id, indice: i });
    });
  }
  return copias;
}

export const medidaCompleta = (m: Medida, pontos: Record<string, Ponto[]>) => (pontos[m.id]?.length ?? 0) >= m.pontos.length;

/**
 * Arrastar um ponto só troca a ferramenta ativa quando isso não mexe no "marcar": se a ativa ainda recebe pontos (o profissional
 * está marcando), ela continua; e a medida arrastada só vira ativa se estiver completa. Assim, arrastar a orelha do ângulo
 * craniovertebral (só 1 de 2 pontos) nunca liga o marcar, e ajustar outro ponto no meio de uma marcação não a interrompe.
 */
export function devePassarAAtiva(medida: Medida | undefined, ativa: Medida | undefined, pontos: Record<string, Ponto[]>): boolean {
  if (!medida) return false;
  if (medida.id === ativa?.id) return true;
  if (ativa && !medidaCompleta(ativa, pontos)) return false;
  return medidaCompleta(medida, pontos);
}

/** A primeira das medidas sugeridas (na ordem em que vieram) que já tem todos os pontos; null se nenhuma tem. */
export function primeiraCompleta(sugeridos: Record<string, Ponto[]>): string | null {
  for (const [id, lista] of Object.entries(sugeridos)) {
    const m = MEDIDAS.find((x) => x.id === id);
    if (m && lista.length >= m.pontos.length) return id;
  }
  return null;
}
