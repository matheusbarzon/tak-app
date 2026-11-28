# Tak

[English](README.md) · **Português**

PWA para jogar Tak contra a máquina, no seu ritmo, com análise dos lances no fim da partida.

- Tabuleiros de 3×3 a 8×8.
- 10 níveis. O rating sobe ou desce a cada partida e escolhe o nível da próxima.
- Análise: precisão, imprecisões, erros e blunders, com o lance que a engine preferia.
- Tudo roda no aparelho: a engine é o [Taktician](https://github.com/nelhage/taktician) compilado para WebAssembly, e as partidas ficam no IndexedDB. Não tem servidor.

## Instalar no celular

É um web app instalável (PWA). Abra o link uma vez e adicione à tela inicial:

- **Android (Chrome):** menu ⋮ → **Instalar app**.
- **iPhone (Safari):** Compartilhar → **Adicionar à Tela de Início**.

Instalado, ele abre em tela cheia e funciona offline. A internet só é usada para baixar atualizações.

### Onde ficam os dados

Partidas, rating e nível ficam só no navegador do aparelho. Cada aparelho e cada navegador tem o seu histórico, e atualizações do app não apagam nada. Limpar os dados do navegador apaga, então use **Exportar** de vez em quando e **Importar** para restaurar ou passar para outro aparelho. No iPhone, instale na tela inicial para o Safari não apagar os dados após dias sem uso.

## Requisitos

- Go 1.22+
- Node 20+

## Comandos

```sh
npm install
npm run engine       # compila engine/ → public/engine.wasm
npm run dev          # desenvolvimento (acessível na rede local)
npm run build        # engine + typecheck + dist/
npm run preview      # serve o dist/
npm run test:engine  # testes Go
```

## Estrutura

```
engine/            wrapper Go do Taktician (regras, níveis, avaliação) + ponte JS
public/            worker da engine, service worker, manifest, ícones
src/engine.ts      cliente do worker
src/board.ts       tabuleiro, entrada de lances, visão lateral das pilhas
src/woodboard.ts   tabuleiro híbrido de madeira
src/analysis.ts    classificação dos lances
src/rating.ts      níveis e rating
src/store.ts       IndexedDB, backup
src/main.ts        telas
```

## Níveis

Definidos em `engine/engine.go` (`Levels`). Cada nível combina três controles do Taktician:

- profundidade máxima;
- limite de posições avaliadas;
- uma janela de aleatoriedade, que faz o bot escolher entre lances quase tão bons quanto o melhor.

Nenhum limite depende de tempo, então a força é a mesma em qualquer aparelho.

## Créditos

- **Engine:** [Taktician](https://github.com/nelhage/taktician), de Nelson Elhage (MIT). Fornece as regras e a IA; este projeto só adiciona um wrapper em `engine/` e compila para WebAssembly.
- **Go:** a biblioteca padrão e o `wasm_exec.js` são do [Go](https://go.dev) (BSD).
- Os textos das licenças estão em [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md), que também é publicado com o site como `licenses.txt`.

Tak foi criado por James Ernest e Patrick Rothfuss e é publicado pela Cheapass Games. Este é um projeto de fã, sem vínculo com eles.

## Licença

[MIT](LICENSE).
