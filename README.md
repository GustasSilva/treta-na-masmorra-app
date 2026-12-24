# Treta na Masmorra

Painel de apoio para Munchkin jogado com as cartas físicas. O notebook fica na mesa mostrando níveis, combate e histórico, e cada pessoa controla a própria ficha pelo celular.

As 276 cartas do Munchkin e do Munchkin 2 estão no app, com seus atributos. Raça, classe, itens e maldições ficam na ficha de cada pessoa, e monstros e poções entram no combate. O app confere quem pode usar cada item, soma os bônus de raça, classe e sexo, inclusive os do monstro, e mostra o resto por escrito, para a mesa decidir. Na fuga, você diz quanto deu o dado e ele mostra o que a Coisa Ruim tira. Também resolve Maldições, venda de itens, roubos, poderes de classe e as cartas que tiram um monstro do combate, sempre com o que fica de Tesouro. Marcar os turnos é opcional: o app mostra de quem é a vez, o que dá para fazer agora e a Caridade no fim. Toda regra aplicada sozinha pode ser ignorada ou corrigida.

O painel tem efeitos sonoros, que começam depois do primeiro clique na página e se desligam no botão Som.

## Como rodar

Requer Node 24 ou mais novo.

```
npm install
npm start
```

Abra `http://localhost:4777` no notebook e escaneie o QR code com os celulares, que precisam estar na mesma rede. Para usar outra porta, defina a variável `PORT`.

A partida fica em `data/treta.db` e continua de onde parou quando o programa é aberto de novo.

## Desenhos das cartas

Os desenhos são arte da editora e não acompanham o repositório público. Sem eles, o app mostra as iniciais e o nome de cada carta. Para usar os das suas cartas, salve cada um em `public/cards/` com o código que está em `imagens`, nos arquivos de `shared/deck/`, como `b159.webp`.

## Desenvolvimento

```
npm run dev
npm test
npm run typecheck
```

- `shared/game.ts`: estado da partida, ações e contas
- `shared/rules.ts`: regras de raça, classe, sexo e limites de itens
- `shared/losses.ts`: fuga, Coisa Ruim, morte, Maldições, venda e roubo
- `shared/exits.ts`: jeitos de tirar um monstro do combate e os Tesouros a comprar
- `shared/turn.ts`: partes do turno, Caridade e quem é o próximo
- `shared/deck/`: dados das cartas de cada baralho
- `shared/cards.ts`: leitura dos baralhos e figuras de jogador
- `public/cards/`: desenhos das cartas, fora do repositório público
- `server/`: HTTP, WebSocket e SQLite no mesmo processo
- `src/`: painel do notebook (`Panel.tsx`) e tela do celular (`Phone.tsx`)
- `src/cues.ts`, `src/sound.ts` e `src/motion.ts`: que som e que movimento cada jogada pede

## Aviso

Projeto de fã, gratuito e não oficial, sem ligação com a [Steve Jackson Games](https://www.sjgames.com/) nem aprovação dela. Munchkin é marca registrada da Steve Jackson Games, que tem todos os direitos sobre o jogo e as cartas. É preciso ter o jogo físico para usar o app.
