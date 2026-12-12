/**
 * Faixa sobre a foto enquanto a ferramenta ativa ainda recebe pontos: diz que o próximo toque no vazio marca o ponto N.
 * Só desenha (não pega toque), então nunca atrapalha um ponto que fica embaixo dela.
 */
export function AvisoDeMarcacao({ numero, total, nome }: { numero: number; total: number; nome: string }) {
  return (
    <div className="pointer-events-none absolute left-2 top-2 max-w-[85%] truncate rounded-full bg-primary/90 px-2.5 py-1 text-[11px] font-semibold text-primary-foreground shadow" data-testid="aviso-marcando" aria-hidden>
      Marcando o ponto {numero} de {total}: {nome}
    </div>
  );
}
