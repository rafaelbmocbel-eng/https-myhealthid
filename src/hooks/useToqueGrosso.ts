import { useMediaQuery } from '@/hooks/useMediaQuery';

/** Verdadeiro em celular e tablet, onde o dedo é o ponteiro principal. No mouse, falso. */
export function useToqueGrosso(): boolean {
  return useMediaQuery('(pointer: coarse)');
}
