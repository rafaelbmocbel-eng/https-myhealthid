import { useEffect, useState } from 'react';

const CONSULTA = '(pointer: coarse)';

/** Verdadeiro em celular e tablet, onde o dedo é o ponteiro principal. No mouse, falso. */
export function useToqueGrosso(): boolean {
  const [toque, setToque] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(CONSULTA).matches);

  useEffect(() => {
    const consulta = window.matchMedia?.(CONSULTA);
    if (!consulta?.addEventListener) return;
    const atualizar = () => setToque(consulta.matches);
    consulta.addEventListener('change', atualizar);
    return () => consulta.removeEventListener('change', atualizar);
  }, []);

  return toque;
}
