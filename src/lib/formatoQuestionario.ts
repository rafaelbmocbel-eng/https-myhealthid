/** Número com vírgula decimal e uma casa, como o cliente lê ("6,3"). */
export function numeroBR(n: number): string {
  return String(Math.round(n * 10) / 10).replace('.', ',');
}

/** "01/12", ou "01/12/2025" quando não é do ano atual. */
export function dataCurta(iso: string | null | undefined, agora: Date = new Date()): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const dia = String(d.getDate()).padStart(2, '0');
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  return d.getFullYear() === agora.getFullYear() ? `${dia}/${mes}` : `${dia}/${mes}/${d.getFullYear()}`;
}
