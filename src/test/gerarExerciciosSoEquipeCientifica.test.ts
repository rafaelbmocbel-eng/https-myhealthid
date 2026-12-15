// A função gera rascunhos no catálogo compartilhado e gasta IA. Como `verify_jwt` não barra quem só está logado (até cliente, ou
// profissional recém-cadastrado), a função precisa conferir sozinha que quem chama é da equipe científica, ANTES de ler o corpo,
// abrir o cliente de serviço, chamar a IA ou gravar. Não dá para rodar Deno aqui: o teste lê o código-fonte.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const fonte = readFileSync(resolve(__dirname, '../../supabase/functions/gerar-exercicios-evidencia/index.ts'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/(^|\s)\/\/.*$/gm, '$1');
const dentro = fonte.slice(fonte.indexOf('Deno.serve('));
const pos = (trecho: string) => dentro.indexOf(trecho);

describe('gerar-exercicios-evidencia: só a equipe científica', () => {
  it('guarda o token de quem chama e confere eh_equipe_cientifica com o JWT dele', () => {
    expect(pos('({ token } = await requireUser(req))')).toBeGreaterThan(-1);
    expect(pos('Authorization: `Bearer ${token}`')).toBeGreaterThan(-1);
    expect(pos('.rpc("eh_equipe_cientifica")')).toBeGreaterThan(-1);
  });

  it('recusa com 403 quem não é da equipe e com 503 se não conseguir conferir', () => {
    expect(dentro).toMatch(/ehEquipe !== true\)\s*\{[\s\S]*?status: 403/);
    expect(dentro).toMatch(/if \(erroEquipe\)\s*\{[\s\S]*?status: 503/);
  });

  it('a conferência vem antes de ler o pedido, de abrir o cliente de serviço, de chamar a IA e de gravar', () => {
    const conferencia = pos('.rpc("eh_equipe_cientifica")');
    for (const depois of ['await req.json()', 'SUPABASE_SERVICE_ROLE_KEY', 'GEMINI_API_KEY', 'generativelanguage.googleapis.com', '.insert(']) {
      expect(pos(depois), depois).toBeGreaterThan(conferencia);
    }
  });

  it('não sobrou a chamada solta que só exigia estar logado', () => {
    expect(dentro).not.toMatch(/try \{ await requireUser\(req\); \}/);
  });
});
