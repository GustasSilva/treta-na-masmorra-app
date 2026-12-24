import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync } from 'node:fs'
import { CARDS, FIGURES, MONSTERS } from '../shared/cards.ts'
import { type Action, apply, COLORS, equipment, GameError, type GameState, loot, newGame, PARTY, strength, totals, upgrade } from '../shared/game.ts'

let n = 0
const id = () => `id${++n}`
const orc = { art: null, name: 'Ogro de teste', level: 8, effect: '', reward: 2, treasures: 2 }

function run(state: GameState, ...actions: Action[]) {
  let created: string | undefined
  for (const a of actions) {
    const c = apply(state, a, id)
    if (c) ({ state, createdId: created } = { createdId: undefined, ...c })
  }
  return { state, created: created! }
}

function table() {
  const a = run(newGame(), { type: 'player.add', name: 'Ana', figure: 'm023', color: COLORS[0], sex: null })
  const b = run(a.state, { type: 'player.add', name: 'Beto', figure: 'm023', color: COLORS[1], sex: null })
  return { state: b.state, ana: a.created, beto: b.created }
}

test('nível fica entre 1 e o nível da vitória, e repetir o limite não gera evento', () => {
  const { state, ana } = table()
  assert.equal(apply(state, { type: 'player.level', id: ana, delta: -1 }, id), null)
  const top = run(state, { type: 'player.level', id: ana, delta: 50 }).state
  assert.equal(top.players[0]!.level, 10)
})

test('cada bônus conta só para o alvo escolhido', () => {
  const t = table()
  let r = run(t.state, { type: 'player.gear', id: t.ana, delta: 4 }, { type: 'combat.start', playerId: t.ana, monster: orc })
  const first = r.created
  r = run(r.state, { type: 'monster.add', monster: { ...orc, name: 'Rato', level: 1 } })
  const rat = r.created
  r = run(
    r.state,
    { type: 'bonus.add', target: first, label: 'furioso', value: 5 },
    { type: 'bonus.add', target: PARTY, label: '', value: 3 },
    { type: 'bonus.add', target: rat, label: '', value: -1 },
  )
  assert.deepEqual(totals(r.state), { party: 8, monsters: 13, diff: -5, winning: false, ties: false, missing: 6 })
  // tirar o monstro leva junto só os bônus dele
  r = run(r.state, { type: 'monster.remove', id: first })
  assert.deepEqual(totals(r.state), { party: 8, monsters: 0, diff: 8, winning: true, ties: false, missing: 0 })
})

test('empate só vence quando a mesa marca a opção', () => {
  const t = table()
  const s = run(t.state, { type: 'combat.start', playerId: t.ana, monster: { ...orc, level: 1 } }).state
  assert.equal(totals(s)!.winning, false)
  assert.equal(totals(s)!.missing, 1)
  assert.equal(totals(run(s, { type: 'combat.ties', on: true }).state)!.winning, true)
})

test('ajudante soma força e o fim do combate aplica só os níveis informados', () => {
  const t = table()
  let s = run(
    t.state,
    { type: 'player.level', id: t.beto, delta: 4 },
    { type: 'combat.start', playerId: t.ana, monster: orc },
    { type: 'combat.helper', playerId: t.beto },
  ).state
  assert.equal(totals(s)!.party, 6)
  s = run(s, { type: 'combat.end', outcome: 'win', levels: [{ playerId: t.ana, delta: 2 }] }).state
  assert.equal(s.combat, null)
  assert.deepEqual(s.players.map((p) => p.level), [3, 5])
})

test('cancelar o combate não mexe em nível', () => {
  const t = table()
  const s = run(
    t.state,
    { type: 'combat.start', playerId: t.ana, monster: orc },
    { type: 'combat.end', outcome: 'cancel', levels: [{ playerId: t.ana, delta: 2 }] },
  ).state
  assert.equal(s.players[0]!.level, 1)
})

test('entradas inválidas são recusadas e o estado original não muda', () => {
  const t = table()
  const before = structuredClone(t.state)
  const bad: unknown[] = [
    { type: 'player.add', name: 'ana', figure: 'm023', color: COLORS[2], sex: null },
    { type: 'player.add', name: '   ', figure: 'm023', color: COLORS[2], sex: null },
    { type: 'player.add', name: 'Caio', figure: 'm023', color: 'url(x)', sex: null },
    { type: 'player.level', id: t.ana, delta: 1.5 },
    { type: 'player.level', id: 'nada', delta: 1 },
    { type: 'bonus.add', target: PARTY, label: '', value: 1 },
    { type: 'combat.start', playerId: t.ana, monster: { ...orc, level: '8' } },
    { type: 'combat.start', playerId: t.ana, monster: null },
    { type: 'combat.start', playerId: t.ana, monster: { ...orc, art: '../segredo' } },
    { type: 'player.add', name: 'Caio', figure: 'b014', color: COLORS[2], sex: null },
    { type: 'xyz' },
  ]
  for (const a of bad) assert.throws(() => apply(t.state, a as Action, id), GameError, JSON.stringify(a))
  assert.deepEqual(t.state, before)
})

test('quem está lutando não pode ser removido; o ajudante pode', () => {
  const t = table()
  const s = run(t.state, { type: 'combat.start', playerId: t.ana, monster: orc }, { type: 'combat.helper', playerId: t.beto }).state
  assert.throws(() => apply(s, { type: 'player.remove', id: t.ana }, id), GameError)
  assert.equal(run(s, { type: 'player.remove', id: t.beto }).state.combat!.helperId, null)
})

const named = (name: string) => CARDS.find((c) => c.name === name)!.id

test('os dois baralhos estão completos e, com os desenhos na pasta, não falta nenhum', () => {
  assert.equal(CARDS.filter((c) => c.set === 'Munchkin').length, 168)
  assert.equal(CARDS.filter((c) => c.set === 'Munchkin 2').length, 108)
  assert.equal(new Set(CARDS.map((c) => c.id)).size, 276)
  assert.equal(MONSTERS.length, 64)
  if (existsSync('public/cards')) for (const c of [...CARDS, ...FIGURES]) assert.ok(existsSync(`public/cards/${c.id}.webp`), c.name)
  const t = table()
  for (const { id: art, name, level, reward, treasures, text } of MONSTERS) {
    const m = { art, name, level, reward, treasures, effect: text }
    const s = run(t.state, { type: 'combat.start', playerId: t.ana, monster: m }).state
    assert.deepEqual([s.combat!.monsters[0]!.name, s.combat!.monsters[0]!.effect], [name, text])
  }
})

test('cartas na mesa somam no equipamento e cada carta fica com uma pessoa só', () => {
  const t = table()
  const elmo = named('Elmo da Coragem')
  let s = run(t.state, { type: 'player.gear', id: t.ana, delta: 2 }, { type: 'card.play', playerId: t.ana, card: elmo, use: 'auto' }).state
  assert.deepEqual([equipment(s.players[0]!), strength(s.players[0]!)], [3, 4])
  assert.throws(() => apply(s, { type: 'card.play', playerId: t.ana, card: elmo, use: 'auto' }, id), /já está com Ana/)
  assert.throws(() => apply(s, { type: 'card.play', playerId: t.ana, card: elmo, use: 'x' as 'auto' }, id), GameError)
  s = run(s, { type: 'card.play', playerId: t.beto, card: elmo, use: 'auto' }).state
  assert.deepEqual(s.players.map(equipment), [2, 1])
  // o ajuste à mão continua valendo por cima das cartas
  s = run(s, { type: 'player.gear', id: t.beto, delta: -1 }, { type: 'card.discard', playerId: t.beto, card: elmo }).state
  assert.equal(equipment(s.players[1]!), -1)
  assert.throws(() => apply(s, { type: 'card.play', playerId: t.ana, card: named('Balrog'), use: 'auto' }, id), /usada no combate/)
})

test('carta de subir de nível sobe e sai da mesa', () => {
  const t = table()
  const c = named('Pagar a Pizza')
  const s = run(t.state, { type: 'card.play', playerId: t.ana, card: c, use: 'auto' }, { type: 'card.level', playerId: t.ana, card: c }).state
  assert.deepEqual([s.players[0]!.level, s.players[0]!.cards.length], [2, 0])
  assert.throws(() => apply(s, { type: 'card.level', playerId: t.ana, card: named('Elmo da Coragem') }, id), GameError)
})

test('carta usada no combate vale para o alvo, muda os tesouros e sai da mão de quem usou', () => {
  const t = table()
  const missil = named('Míssil Mágico')
  let r = run(t.state, { type: 'card.play', playerId: t.beto, card: missil, use: 'auto' }, { type: 'combat.start', playerId: t.ana, monster: orc })
  const foe = r.created
  // guardada na mesa, a carta de uso único não soma na força de ninguém
  assert.equal(strength(r.state.players[1]!), 1)
  let s = run(r.state, { type: 'bonus.card', target: PARTY, card: missil }, { type: 'bonus.card', target: foe, card: named('Ancião') }).state
  assert.equal(s.players[1]!.cards.length, 0)
  assert.deepEqual([totals(s)!.party, totals(s)!.monsters, loot(s).own], [6, 18, 4])
  assert.throws(() => apply(s, { type: 'bonus.card', target: PARTY, card: missil }, id), /já está neste combate/)
  assert.throws(() => apply(s, { type: 'bonus.card', target: PARTY, card: named('Bebê') }, id), /só vale para um monstro/)
  s = run(s, { type: 'bonus.card', target: foe, card: named('Falido') }).state
  assert.equal(loot(s).own, 0)
  r = run(t.state, { type: 'combat.start', playerId: t.ana, monster: { ...orc, treasures: 1 } })
  assert.equal(loot(run(r.state, { type: 'bonus.card', target: r.created, card: named('Bebê') }).state).own, 1)
})

test('partida da versão anterior: bônus escolhido à mão vira regra automática', () => {
  const t = table()
  const old = structuredClone(run(t.state, { type: 'combat.start', playerId: t.ana, monster: orc }).state) as any
  old.players[0].cards = [{ card: named('Elmo Chifrudo'), bonus: 3 }]
  delete old.players[0].sex
  delete old.combat.ignored
  old.combat.winsTies = false
  const s = upgrade(old)
  assert.deepEqual(s.players[0]!.cards, [{ card: named('Elmo Chifrudo'), use: 'auto' }])
  assert.deepEqual([equipment(s.players[0]!), s.players[0]!.sex, s.combat!.winsTies, s.combat!.ignored], [1, null, null, []])
})

test('partida salva antes dos desenhos ganha figura e continua jogável', () => {
  const t = table()
  const old = run(t.state, { type: 'combat.start', playerId: t.ana, monster: orc }).state as any
  for (const p of old.players) {
    delete p.figure
    delete p.cards
  }
  delete old.combat.monsters[0].art
  const s = upgrade(old)
  assert.notEqual(s.players[0]!.figure, s.players[1]!.figure)
  assert.equal(s.combat!.monsters[0]!.art, null)
  assert.equal(strength(s.players[0]!), 1)
})
