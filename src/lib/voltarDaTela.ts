import { useSyncExternalStore } from 'react';

// Telas de primeiro nível: abrem pela barra de baixo ou pelo menu, não são filhas de outra tela.
const TELAS_RAIZ = new Set<string>([
  '/',
  '/inicio-app',
  '/hoje',
  '/agenda',
  '/pacientes',
  '/eventos',
  '/configuracoes',
  '/crm',
  '/base-cientifica',
  '/aplicacoes',
  '/auth',
  '/paciente/dashboard',
  '/paciente/login',
]);

// Telas que já desenham a própria seta ou link de voltar no conteúdo: com a do app, ficariam duas.
const PREFIXOS_COM_VOLTAR_PROPRIO = [
  '/portaldocliente/',
  '/avaliacao/',
  '/myid/responder/',
  '/funil/',
  '/evento/',
  '/cadastro/',
  '/convite/',
  '/pacientes/',
  '/controle-cassi',
  '/configuracoes/layout',
  '/editarpaciente',
  '/dinamometria',
  '/privacidade',
  '/termos',
  '/demo',
  '/profissionais',
  '/recuperar-senha',
];

/** O app deve oferecer a seta de voltar nesta tela? O portal do cliente tem a dele. */
export function telaPedeSetaDeVoltar(caminho: string): boolean {
  if (TELAS_RAIZ.has(caminho)) return false;
  if (caminho.startsWith('/paciente/')) return false;
  return !PREFIXOS_COM_VOLTAR_PROPRIO.some(p => caminho.startsWith(p));
}

// Quando o cabeçalho do app já mostra a seta, a seta flutuante das telas sem cabeçalho não pode aparecer junto.
let cabecalhosComSeta = 0;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach(f => f());

export function registrarCabecalhoComSeta(): () => void {
  cabecalhosComSeta += 1;
  avisar();
  return () => {
    cabecalhosComSeta -= 1;
    avisar();
  };
}

export function useHaCabecalhoComSeta(): boolean {
  return useSyncExternalStore(
    f => {
      ouvintes.add(f);
      return () => { ouvintes.delete(f); };
    },
    () => cabecalhosComSeta > 0,
    () => false,
  );
}
