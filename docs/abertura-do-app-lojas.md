# Tela de abertura e ícone do app (lojas)

A tela azul de abertura **já está no site** (HTML de `index.html` e `index-paciente.html`, componente
`src/components/TelaDeCarregamento.tsx` e CSS em `src/index.css`). Como o app das lojas abre o site ao vivo
(`capacitor.config.ts`), ele recebe essa parte sem nova versão.

O que depende de uma versão nova nas lojas é a abertura **nativa** — o primeiro segundo, antes de o site carregar — e
o ícone. As pastas `ios/` e `android/` não ficam neste repositório, então esta parte é feita no computador de quem
publica o app. As imagens já estão prontas em `resources/`:

| Arquivo | Tamanho | Para quê |
|---|---|---|
| `icon-only.png` | 1024 × 1024, sem transparência | Ícone do iPhone e do Android |
| `icon-foreground.png` + `icon-background.png` | 1024 × 1024 | Ícone adaptativo do Android (figura + fundo liso `#0b1f33`) |
| `splash.png` / `splash-dark.png` | 2732 × 2732 | Abertura nativa: azul `#0b1f33` com o ícone no centro |

O ícone é o mesmo de hoje (impressão digital colorida sobre azul). Ele foi ampliado de 512 px para 1024 px; se existir o
arquivo original em tamanho grande, vale trocar `icon-only.png` e `icon-foreground.png` por ele.

## Passo a passo (no computador de quem publica)

1. Na pasta do projeto: `npm install`.
2. Se as pastas nativas ainda não existem: `npx cap add ios` e/ou `npx cap add android`.
3. Gerar os ícones e as aberturas a partir de `resources/`:
   `npx @capacitor/assets generate --iconBackgroundColor '#0b1f33' --splashBackgroundColor '#0b1f33'`
4. `npx cap sync`.
5. Abrir no Xcode (`npx cap open ios`) e/ou Android Studio (`npx cap open android`), conferir o ícone e a abertura
   num aparelho ou simulador, e gerar a versão para a loja como de costume.

`capacitor.config.ts` já tem `backgroundColor: '#0b1f33'`, que evita o clarão branco antes de o site aparecer.

## Se mudar a cor ou o desenho

O azul `#0b1f33` e o verde-água `#0fb0ca` aparecem em três lugares que precisam ficar iguais: o bloco
`abertura:inicio … abertura:fim` de `index.html`, de `index-paciente.html` e de `src/index.css` (um teste confere que
os três são idênticos), além de `public/manifest.json` (`background_color`) e `capacitor.config.ts`.
