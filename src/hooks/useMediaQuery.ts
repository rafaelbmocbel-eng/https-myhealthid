import { useEffect, useState } from 'react';

/** Acompanha uma media query do navegador. Sem `matchMedia` (testes, navegadores antigos), fica falso. */
export function useMediaQuery(consulta: string): boolean {
  const [combina, setCombina] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(consulta).matches);

  useEffect(() => {
    const lista = window.matchMedia?.(consulta);
    if (!lista?.addEventListener) return;
    const atualizar = () => setCombina(lista.matches);
    atualizar();
    lista.addEventListener('change', atualizar);
    return () => lista.removeEventListener('change', atualizar);
  }, [consulta]);

  return combina;
}

/** Celular em pé ou Fold fechada: mesma largura em que o Tailwind deixa de aplicar `sm:` (640 px). */
export function useCelularEstreito(): boolean {
  return useMediaQuery('(max-width: 639px)');
}
