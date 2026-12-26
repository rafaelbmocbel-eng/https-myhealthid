import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { FRASE_ALINHADO, idealDaMedida, textoParaExibir } from '@/lib/angular/leituraDasMedidas';
import { MEDIDAS, type ContextoMedida, type Medida, type OlharPara, type Ponto } from '@/lib/angular/medidas';
import { TextoDaMedida } from '@/components/angular/ResumoSessao';

const P = (x: number, y: number): Ponto => ({ x, y });
const rad = (g: number) => (g * Math.PI) / 180;

// Pontos de uma medida com o desvio pedido (em graus, com sinal) em relação ao ideal dela; o sinal escolhe o lado do desvio.
function pontosDaMedida(m: Medida, graus: number, olha: OlharPara): Ponto[] {
  const a = rad(graus);
  switch (m.desenho) {
    case 'horizontal': return [P(100, 300), P(300, 300 + 200 * Math.tan(a))];
    case 'vertical':
    case 'segmento-vertical': return [P(200, 100), P(200 + 200 * Math.sin(a), 100 + 200 * Math.cos(a))];
    case 'angulo3':
    case 'angulo-q': return [P(200, 100), P(200, 300), P(200 + 200 * Math.sin(a), 300 + 200 * Math.cos(a))];
    case 'eixo-cabeca': return [P(150, 100), P(250, 100 + 100 * Math.tan(a)), P(100, 200), P(300, 200)];
    case 'retas': {
      const frente = olha === 'direita' ? 1 : -1;
      return [P(200, 100), P(200, 300), P(150, 320), P(150 + frente * 200 * Math.cos(a), 320 - 200 * Math.sin(a))];
    }
    default: throw new Error(`o teste não sabe montar pontos para o desenho ${m.desenho} (${m.id})`);
  }
}

const COM_IDEAL = MEDIDAS.filter((m) => m.grupo === 'postura' && idealDaMedida(m.id) !== undefined);
// Palavras que dizem o lado de um desvio: depois de "alinhado" nenhuma delas pode sobrar na frase.
const DIZ_LADO = /valgo|varo|flexão|extensão|à frente|atrás|afastado|junto do|mais alto|mais baixo|desviad|inclinad/i;
const SEM_LADO_NO_TEXTO = new Set(['tronco-perfil']);

function lerMedida(m: Medida, graus: number, vista: ContextoMedida['vista'], olha: OlharPara) {
  const r = m.calcular(pontosDaMedida(m, graus, olha), { cmPorPx: null, vista, olhaPara: olha });
  if (!r) throw new Error(`${m.id} não calculou com ${graus}°`);
  const comSinal = m.comSinal ? Math.abs(r.valor) : r.valor;
  return { id: m.id, graus: comSinal, texto: r.texto };
}

describe('"alinhado" nas frases da lista, rodando o cálculo de verdade', () => {
  it('há medidas com ideal para testar, e todas têm um desenho que o teste sabe montar', () => {
    expect(COM_IDEAL.length).toBeGreaterThanOrEqual(18);
    for (const m of COM_IDEAL) expect(() => pontosDaMedida(m, 2, 'direita'), m.id).not.toThrow();
  });

  it.each(COM_IDEAL.map((m) => [m.id, m] as const))('%s: dentro de 3° a frase troca o lado por "alinhado" nos dois sentidos, e fora de 3° não muda', (_id, m) => {
    const lados = new Set<string>();
    for (const vista of m.vistas) {
      for (const olha of ['direita', 'esquerda'] as const) {
        for (const sinal of [1, -1]) {
          const perto = lerMedida(m, 2 * sinal, vista, olha);
          const exibido = textoParaExibir(perto);
          expect(exibido, `${m.id} ${vista} ${olha} ${sinal * 2}°: ${perto.texto}`).toContain(FRASE_ALINHADO);
          expect(exibido, `${m.id} ${vista} ${olha}: sobrou palavra de lado`).not.toMatch(DIZ_LADO);
          expect(exibido!.endsWith('.')).toBe(true);
          if (DIZ_LADO.test(perto.texto)) lados.add(perto.texto.replace(/[\d,]+/g, '#'));

          const longe = lerMedida(m, 8 * sinal, vista, olha);
          expect(textoParaExibir(longe), `${m.id} ${vista} ${olha} ${sinal * 8}°`).toBe(longe.texto);
          expect(textoParaExibir(longe)).not.toContain(FRASE_ALINHADO);
        }
      }
    }
    if (!SEM_LADO_NO_TEXTO.has(m.id)) expect(lados.size, `${m.id}: a frase deveria dizer os dois lados`).toBeGreaterThanOrEqual(2);
  });

  it('o limite é 3,0°: com 3° ainda é alinhado e com 3,2° já não é', () => {
    const ombros = MEDIDAS.find((m) => m.id === 'ombros')!;
    expect(textoParaExibir(lerMedida(ombros, 3, 'frente', 'direita'))).toContain(FRASE_ALINHADO);
    expect(textoParaExibir(lerMedida(ombros, 3.2, 'frente', 'direita'))).not.toContain(FRASE_ALINHADO);
    const joelho = MEDIDAS.find((m) => m.id === 'joelho-d')!;
    expect(textoParaExibir(lerMedida(joelho, 3, 'frente', 'direita'))).toContain(FRASE_ALINHADO);
    expect(textoParaExibir(lerMedida(joelho, -3.2, 'frente', 'direita'))).not.toContain(FRASE_ALINHADO);
  });

  it('o número fica na frase e a frase continua uma frase só', () => {
    const joelho = MEDIDAS.find((m) => m.id === 'joelho-d')!;
    const dentro = lerMedida(joelho, 2, 'frente', 'direita');
    expect(textoParaExibir(dentro)).toBe(`Joelho direito, quadril–joelho–tornozelo: 178,0° (2,0° de afastamento da linha reta), ${FRASE_ALINHADO}.`);
    const ombros = MEDIDAS.find((m) => m.id === 'ombros')!;
    expect(textoParaExibir(lerMedida(ombros, 1.2, 'frente', 'direita'))).toMatch(/^Linha dos ombros: 1,2° com a horizontal, alinhado \(até 3° é o erro do método\)\.$/);
    const cotovelo = MEDIDAS.find((m) => m.id === 'cotovelo-perfil')!;
    expect(textoParaExibir(lerMedida(cotovelo, 2, 'perfil', 'direita'))).toBe(`Cotovelo: 2,0° (0° = braço estendido), ${FRASE_ALINHADO}.`);
  });

  it('o que já diz que está nivelado, paralelo ou estendido, e os avisos, ficam como estão', () => {
    expect(textoParaExibir({ id: 'ombros', graus: 0, texto: 'Linha dos ombros nivelada (0,0°).' })).toBe('Linha dos ombros nivelada (0,0°).');
    expect(textoParaExibir({ id: 'cabeca-ombros', graus: 0, texto: 'Cabeça paralela aos ombros (0,0°).' })).toBe('Cabeça paralela aos ombros (0,0°).');
    expect(textoParaExibir({ id: 'cotovelo-perfil', graus: 0, texto: 'Cotovelo estendido (0,0° de flexão).' })).toBe('Cotovelo estendido (0,0° de flexão).');
    const aviso = 'Ângulo do tornozelo (perna × pé): 90,5° (0,5° de afastamento da posição neutra, que é 90°). A ponta do pé ficou do lado contrário ao que o paciente olha: confira a ordem dos pontos do pé (calcanhar primeiro).';
    expect(textoParaExibir({ id: 'tornozelo-perfil', graus: 90.5, texto: aviso })).toBe(aviso);
  });

  it('medida sem ideal, em cm ou sem frase não muda', () => {
    const cva = 'Ângulo craniovertebral: 52,0° (reta C7–tragus com a horizontal). Quanto menor, mais a cabeça está à frente.';
    expect(textoParaExibir({ id: 'cva', graus: 52, texto: cva })).toBe(cva);
    const retrope = 'Retropé D: 2,0° em valgo (calcanhar desviado para fora da reta da perna).';
    expect(textoParaExibir({ id: 'retrope-d', graus: 2, texto: retrope })).toBe(retrope);
    const cm = 'Linha dos ombros: diferença de altura de 1,2 cm, lado direito mais alto (estimativa pela escala marcada; vale para pontos à mesma distância da câmera).';
    expect(textoParaExibir({ id: 'ombros', graus: 1.2, unidade: 'cm', texto: cm })).toBe(cm);
    expect(textoParaExibir({ id: 'ombros', graus: 1.2 })).toBeUndefined();
    const dosAngulos = 'Cabeça × ombros: 92,0° entre a linha da cabeça e a reta dos ombros, do lado direito do paciente.';
    expect(textoParaExibir({ id: 'cabeca-ombros-angulo-dir', graus: 92, texto: dosAngulos })).toBe(dosAngulos);
  });

  it('uma frase com lado que o teste não conhece fica como veio, em vez de contradizer o "alinhado"', () => {
    const nova = 'Ombros: 1,0° com a horizontal, do lado direito para cima.';
    expect(textoParaExibir({ id: 'ombros', graus: 1, texto: nova })).toBe(`Ombros: 1,0° com a horizontal, do lado direito para cima, ${FRASE_ALINHADO}.`);
    const contraditoria = 'Joelho D: 179,0°, em valgo leve.';
    expect(textoParaExibir({ id: 'joelho-d', graus: 179, texto: contraditoria })).toBe(contraditoria);
  });
});

describe('TextoDaMedida na tela', () => {
  it('dentro de 3° mostra "alinhado" e mantém o número; fora, mostra o lado', () => {
    const dentro = render(<TextoDaMedida m={{ id: 'ombros', graus: 1.2, texto: 'Linha dos ombros: 1,2° com a horizontal, lado direito mais alto.' }} />);
    expect(dentro.container.textContent).toBe(`Linha dos ombros: 1,2° com a horizontal, ${FRASE_ALINHADO}.`);
    const fora = render(<TextoDaMedida m={{ id: 'ombros', graus: 5, texto: 'Linha dos ombros: 5,0° com a horizontal, lado direito mais alto.' }} />);
    expect(fora.container.textContent).toBe('Linha dos ombros: 5,0° com a horizontal, lado direito mais alto.');
  });

  it('sem frase guardada, escreve o nome e o número como antes', () => {
    const { container } = render(<TextoDaMedida m={{ id: 'ombros', graus: 1.2 }} />);
    expect(container.textContent).toMatch(/1,2°/);
  });
});
