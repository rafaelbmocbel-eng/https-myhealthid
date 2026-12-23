import { useEffect } from 'react';

export const CLASSE_PROFISSIONAL = 'app-profissional';

let usos = 0;

// A marca fica no body (não no layout) para valer também nas telas sem AppLayout
// e nas janelas e menus que o Radix abre fora da árvore da tela.
export default function MarcaProfissional() {
  useEffect(() => {
    usos += 1;
    document.body.classList.add(CLASSE_PROFISSIONAL);
    return () => {
      usos -= 1;
      if (usos === 0) document.body.classList.remove(CLASSE_PROFISSIONAL);
    };
  }, []);
  return null;
}
