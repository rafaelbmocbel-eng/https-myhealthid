// Guarda de segurança: função de borda com `verify_jwt = false` roda sem nenhum login. Ela só pode ficar assim se
// exigir o segredo do agendador (`requireInternal`) antes de tocar no banco, ou se estiver na lista de funções
// públicas de propósito, com o motivo escrito. Os quatro monitores (monitor-*) ficaram abertos a qualquer pessoa
// na internet (gastavam IA e mostravam o estado do banco) até 15/12/2026.
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const RAIZ = resolve(__dirname, '../..');

/** Públicas de propósito: o motivo é a única proteção delas, então mudar esta lista é decisão de segurança. */
const PUBLICAS_POR_DESENHO: Record<string, string> = {
  'whatsapp-webhook': 'recebe a Z-API; confere o segredo do webhook (WHATSAPP_WEBHOOK_SECRET) dentro da função',
  'resumo-parceiro': 'página pública do parceiro; vale pelo token revogável de parceiro_links e só devolve agregados',
  'traduzir-biblioteca-batch': 'confere CRON_SECRET (ou super-admin) dentro da função e responde 401',
};

function semComentarios(fonte: string): string {
  return fonte.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
}

export function semProtecao(textoOriginal: string): string | null {
  const fonte = semComentarios(textoOriginal);
  if (!/import\s*\{[^}]*\brequireInternal\b[^}]*\}\s*from\s*["']\.\.\/_shared\/auth\.ts["']/.test(fonte)) return 'não importa requireInternal';
  const serve = fonte.indexOf('Deno.serve(');
  if (serve < 0) return 'sem Deno.serve';
  const guarda = fonte.indexOf('requireInternal(req)', serve);
  if (guarda < 0) return 'não chama requireInternal(req) dentro do Deno.serve';
  const cliente = fonte.indexOf('createClient(', serve);
  if (cliente >= 0 && cliente < guarda) return 'cria o cliente do banco antes de exigir o segredo';
  const retorna = /try\s*\{\s*requireInternal\(req\);\s*\}\s*catch\s*\(\w+\)\s*\{\s*return\s+\w+\s+as\s+Response;\s*\}/.test(fonte.slice(serve));
  if (!retorna) return 'chama requireInternal(req) mas não devolve o 403 (o erro seria engolido)';
  return null;
}

const config = readFileSync(resolve(RAIZ, 'supabase/config.toml'), 'utf8');
const semJwt = [...config.matchAll(/\[functions\.([\w-]+)\]\s*\n\s*verify_jwt\s*=\s*false/g)].map((m) => m[1]).sort();
const monitores = semJwt.filter((n) => n.startsWith('monitor-'));

describe('funções sem JWT: só com o segredo do agendador ou públicas por desenho', () => {
  it('a lista não está vazia e cada função tem arquivo', () => {
    expect(semJwt.length).toBeGreaterThan(10);
    for (const n of semJwt) expect(existsSync(resolve(RAIZ, `supabase/functions/${n}/index.ts`)), n).toBe(true);
  });

  it.each(semJwt.filter((n) => !(n in PUBLICAS_POR_DESENHO)))('%s exige o segredo do agendador antes de tocar no banco', (n) => {
    const fonte = readFileSync(resolve(RAIZ, `supabase/functions/${n}/index.ts`), 'utf8');
    expect(semProtecao(fonte)).toBeNull();
  });

  it('as públicas por desenho existem de verdade em config.toml (a lista não apodrece)', () => {
    for (const n of Object.keys(PUBLICAS_POR_DESENHO)) expect(semJwt, n).toContain(n);
  });

  it('os monitores (guardiões) estão todos cobertos e nenhum virou "público por desenho"', () => {
    expect(monitores.length).toBeGreaterThanOrEqual(4);
    for (const n of ['monitor-saude-geral', 'monitor-audio-saude', 'monitor-seguranca', 'monitor-ia-uso']) {
      expect(monitores).toContain(n);
    }
    for (const n of monitores) expect(PUBLICAS_POR_DESENHO).not.toHaveProperty(n);
  });
});

describe('o conferidor pega função aberta (canários)', () => {
  const guarda = 'try { requireInternal(req); } catch (r) { return r as Response; }';
  const base = (corpo: string, importa = 'import { requireInternal } from "../_shared/auth.ts";') => `
    import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
    ${importa}
    Deno.serve(async (req) => {
      if (req.method === "OPTIONS") return new Response(null);
      ${corpo}
    });`;

  it('função com a guarda no lugar passa', () => {
    expect(semProtecao(base(`${guarda}\n const admin = createClient("u", "k");`))).toBeNull();
  });
  it('sem importar, sem chamar, chamando depois de criar o cliente ou engolindo o erro: acusa', () => {
    expect(semProtecao(base('const admin = createClient("u", "k");', ''))).toBe('não importa requireInternal');
    expect(semProtecao(base('const admin = createClient("u", "k");'))).toBe('não chama requireInternal(req) dentro do Deno.serve');
    expect(semProtecao(base(`const admin = createClient("u", "k");\n ${guarda}`))).toBe('cria o cliente do banco antes de exigir o segredo');
    expect(semProtecao(base('try { requireInternal(req); } catch (e) { console.log(e); }\n const admin = createClient("u", "k");')))
      .toBe('chama requireInternal(req) mas não devolve o 403 (o erro seria engolido)');
  });
  it('só mencionar o nome em comentário não conta', () => {
    expect(semProtecao(base('// requireInternal(req) vem depois\n const admin = createClient("u", "k");'))).toBe('não chama requireInternal(req) dentro do Deno.serve');
    expect(semProtecao(base('/* try { requireInternal(req); } catch (r) { return r as Response; } */\n const admin = createClient("u", "k");'))).toBe('não chama requireInternal(req) dentro do Deno.serve');
  });
});
