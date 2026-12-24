import assert from 'node:assert/strict'
import test from 'node:test'
import { CARDS, MONSTERS } from '../shared/cards.ts'
import { exits, prize } from '../shared/exits.ts'
import { loot, upgrade } from '../shared/game.ts'
import { find, table } from './table.ts'

type Table = ReturnType<typeof table>
/** Procura um jeito de tirar o monstro pelo começo do nome. */
const way = (t: Table, label: string, foe = 0) => exits(t.state, t.foe(foe)).find((x) => x.label.startsWith(label))
const leave = (t: Table, label: string, foe = 0, paid: string | null = null) => {
  const x = way(t, label, foe)
  assert.ok(x, `${label} não apareceu`)
  return t.act({ type: 'monster.leave', id: t.foe(foe).id, way: x.key, paid })
}
const bonus = (t: Table, name: string, foe = 0) => t.act({ type: 'bonus.card', target: t.foe(foe).id, card: find(name).id })
const roll = (t: Table, value: number, foe = 0) => t.act({ type: 'flee.roll', playerId: t.p().id, monsterId: t.foe(foe).id, roll: value })
const win = (t: Table, delta = 0) => t.act({ type: 'combat.end', outcome: 'win', levels: [{ playerId: t.p().id, delta }] })

test('Enfeitiçar leva o Tesouro com ampliadores, não dá nível e encerra o combate', () => {
  const t = table([{ cards: ['Mago'], level: 3 }, {}])
  t.fight('Troll da Internet')
  bonus(t, 'Ancião')
  assert.match(leave(t, 'Enfeitiçar de A'), /Troll da Internet fora do combate\. O combate acabou\. A compra 5 Tesouros, sem mostrar$/)
  assert.deepEqual([t.state.combat, t.p().level], [null, 3])
})

test('Mago que só ajuda também pode Enfeitiçar, e aí os Tesouros são abertos', () => {
  const t = table([{}, { cards: ['Mago'] }])
  t.fight('Troll da Internet')
  assert.equal(way(t, 'Enfeitiçar'), undefined)
  t.help()
  assert.match(leave(t, 'Enfeitiçar de B'), /A e B dividem 3 Tesouros, abertos, como combinaram$/)
})

test('com vários monstros, o que saiu só paga depois de vencer o resto', () => {
  const t = table([{ cards: ['Mago'], level: 5 }])
  t.fight('Troll da Internet', 'Pit Bull')
  assert.match(leave(t, 'Enfeitiçar'), /deixa 3 Tesouros se o grupo vencer o resto$/)
  assert.deepEqual([t.state.combat!.monsters.length, prize(t.state, true).treasures, prize(t.state, false).treasures], [1, 4, 0])
  assert.match(win(t, 1), /A compra 4 Tesouros, sem mostrar$/)
  // Fugindo do resto, não ganha nada
  const f = table([{ cards: ['Mago'], level: 5 }])
  f.fight('Troll da Internet', 'Pit Bull')
  leave(f, 'Enfeitiçar')
  roll(f, 6)
  assert.doesNotMatch(f.act({ type: 'combat.end', outcome: 'lose', levels: [] }), /Tesouro/)
})

test('depois de começar a Fugir, só a Lâmpada Mágica ainda vale', () => {
  const t = table([{ cards: ['Mago'] }])
  t.fight('Troll da Internet')
  roll(t, 1)
  assert.throws(() => leave(t, 'Enfeitiçar'), /antes de começar a Fugir/)
  assert.throws(() => leave(t, 'Poção de Polimorfismo'), /antes de começar a Fugir/)
  assert.match(leave(t, 'Lâmpada Mágica'), /O combate acabou\. A compra 3 Tesouros, sem mostrar$/)
  assert.equal(t.p().level, 1)
  // Com dois monstros, some com um e não deixa Tesouro
  const two = table([{}])
  two.fight('Troll da Internet', 'Pit Bull')
  roll(two, 1)
  assert.equal(way(two, 'Lâmpada')!.treasures, 0)
  leave(two, 'Lâmpada')
  assert.deepEqual([two.state.combat!.monsters.map((m) => m.name), two.state.combat!.flee], [['Pit Bull'], {}])
})

test('o que cada carta deixa', () => {
  for (const [name, one, many] of [
    ['Poção de Polimorfismo', 3, 3],
    ['Lâmpada Mágica', 3, 0],
    ['Poção da Incredulidade', 0, 3],
    ['Morto', 3, 3],
    ['Aniquilação', 0, 0],
    ['Poção da Amizade', 0, 0],
    ['Em Horário de Almoço', 2, 2],
    ['Bonzinho', 3, 4],
  ] as const) {
    const t = table([{}])
    t.fight('Troll da Internet')
    assert.equal(way(t, name)!.treasures, one, `${name} com um monstro`)
    t.fight()
    const m = MONSTERS.find((x) => x.name === 'Pit Bull')!
    t.act({ type: 'monster.add', monster: { art: m.id, name: m.name, level: m.level, reward: m.reward, treasures: m.treasures, effect: '' } })
    const x = way(t, name)!
    assert.deepEqual([x.treasures, x.kills], [many, false], `${name} com dois monstros`)
  }
})

test('Amizade e Almoço tiram todos, e a Amizade zera o que já tinha saído', () => {
  const t = table([{ cards: ['Mago'] }])
  t.fight('Troll da Internet', 'Pit Bull')
  leave(t, 'Enfeitiçar')
  assert.match(leave(t, 'Poção da Amizade'), /O combate acabou$/)
  const a = table([{}])
  a.fight('Troll da Internet', 'Pit Bull')
  assert.match(leave(a, 'Em Horário de Almoço'), /Troll da Internet e Pit Bull fora do combate\. O combate acabou\. A compra 2 Tesouros, sem mostrar$/)
  assert.equal(a.state.combat, null)
})

test('Bonzinho e Pinhata não mexem no que os outros já deixaram', () => {
  const t = table([{ cards: ['Mago'], level: 3 }, {}])
  t.fight('Troll da Internet', 'Pinhata')
  leave(t, 'Enfeitiçar')
  assert.match(leave(t, 'Bonzinho'), /A compra 3 Tesouros, sem mostrar\. Cada pessoa da mesa compra 1 Tesouro/)
})

test('Bonzinho não vale com Em Fúria! nem Dormindo', () => {
  for (const name of ['Em Fúria!', 'Dormindo']) {
    const t = table([{}])
    t.fight('Troll da Internet')
    bonus(t, name)
    assert.throws(() => leave(t, 'Bonzinho'), new RegExp(`Não vale com ${name}`))
  }
})

test('Halitose e Halfling matam: dão nível, até o da vitória, e o Elfo que ajuda também sobe', () => {
  const t = table([{ level: 9 }, { cards: ['Elfo'], level: 2 }])
  t.fight('Nariz Flutuante')
  t.help()
  assert.match(leave(t, 'Poção de Halitose'), /Nariz Flutuante morreu\. O combate acabou\. Níveis: A 9 para 10, B 2 para 3\. A e B dividem 3 Tesouros/)
  const h = table([{ cards: ['Halfling'] }])
  h.fight('Micróbio Poderoso')
  leave(h, 'A pisoteia')
  assert.equal(h.p().level, 2)
  const other = table([{}])
  other.fight('Troll da Internet')
  assert.equal(way(other, 'Poção de Halitose'), undefined)
})

test('monstro morto por carta soma os níveis no fim, junto com o resto', () => {
  const t = table([{ level: 3 }])
  t.fight('Nariz Flutuante', 'Pit Bull')
  leave(t, 'Poção de Halitose')
  assert.deepEqual([t.p().level, t.state.combat!.out[0]!.levels, t.state.combat!.out[0]!.treasures], [3, 1, 3])
})

test('quem o monstro não ataca, pela raça, classe ou sexo de alguém do grupo', () => {
  const free: [string, Parameters<typeof table>[0][0], string, number][] = [
    ['Paga Pau de Vampiro', { cards: ['Clérigo'] }, 'A afugenta', 3],
    ['Amazona', { sex: 'Mulher' }, 'A Amazona não ataca A', 1],
    ['Esquilo Psicopata', { sex: 'Mulher' }, 'O Esquilo não ataca A', 0],
    ['Esquilo Psicopata', { sex: 'Homem', cards: ['Coquilha com Espinhos'] }, 'O Esquilo não ataca A', 0],
    ['Advogados', { cards: ['Ladrão'] }, 'Os Advogados não atacam A', 0],
    ['Ratos da Praga', { cards: ['Orc'] }, 'Os Ratos fogem de A', find('Ratos da Praga').treasures],
    ['Nariz Sombrio', { cards: ['Maldição! Fedido'] }, 'O fedor de A', 3],
    ['Golem', {}, 'Acenar', 0],
  ]
  for (const [foe, who, label, treasures] of free) {
    const t = table([who])
    t.fight(foe)
    assert.equal(way(t, label)?.treasures, treasures, foe)
  }
  for (const [foe, who, label] of [
    ['Amazona', { sex: 'Homem' }, 'A Amazona'],
    ['Esquilo Psicopata', { sex: 'Homem' }, 'O Esquilo'],
    ['Golem', { cards: ['Halfling'] }, 'Acenar'],
    ['Nariz Sombrio', {}, 'Subornar'],
    ['Advogados', {}, 'Os Advogados'],
  ] as const) {
    const t = table([{ ...who, cards: 'cards' in who ? [...who.cards] : [] }])
    t.fight(foe)
    assert.equal(way(t, label), undefined, `${foe} deveria lutar`)
  }
})

test('homem que mudou de sexo não é atacado pela Amazona, mesmo se voltar', () => {
  const t = table([{ sex: 'Homem' }])
  const c = find('Maldição! Mudança de Sexo')
  t.act({ type: 'curse', playerId: t.p().id, card: c.id, hits: [] })
  t.act({ type: 'card.discard', playerId: t.p().id, card: c.id })
  t.act({ type: 'curse', playerId: t.p().id, card: c.id, hits: [] })
  assert.equal(t.p().sex, 'Homem')
  t.fight('Amazona')
  assert.equal(way(t, 'A Amazona')!.treasures, 1)
})

test('suborno e Anel do Desejo custam a carta certa', () => {
  const t = table([{ cards: ['Botas para Correr', 'Espetinho'] }])
  t.fight('Nariz Flutuante')
  assert.deepEqual(way(t, 'Subornar')!.pay!.map((c) => c.name), ['Botas para Correr Muito Rápido'])
  assert.throws(() => leave(t, 'Subornar', 0, find('Espetinho').id), /não serve para isso/)
  leave(t, 'Subornar', 0, find('Botas para Correr').id)
  assert.deepEqual([t.state.combat, t.p().cards.length], [null, 1])
  const h = table([{ cards: ['Anel do Desejo'] }])
  h.fight('Mão Ripilante')
  leave(h, 'Dar um Anel', 0, find('Anel do Desejo').id)
  assert.deepEqual([h.p().cards, h.p().gear], [[], 3])
})

test('Pinhata paga a mesa inteira, e a planta dá 1 a mais por Elfo', () => {
  const t = table([{ level: 5 }, {}, {}])
  t.fight('Pinhata')
  assert.deepEqual(loot(t.state), { own: 0, each: 1 })
  assert.match(win(t, 1), /Cada pessoa da mesa compra 1 Tesouro, na ordem que A escolher$/)
  const e = table([{ cards: ['Elfo'] }, { cards: ['Elfo'] }])
  e.fight('Vaso de Planta')
  assert.equal(loot(e.state).own, 2)
  e.help()
  assert.equal(loot(e.state).own, 3)
})

test('Ouro de Tolo tira o Tesouro só de quem está com a Maldição', () => {
  const t = table([{ cards: ['Maldição! Ouro de Tolo'], level: 9 }, {}])
  t.fight('Pit Bull')
  assert.deepEqual([prize(t.state, true).treasures], [0])
  assert.match(win(t), /A não recebe Tesouro neste combate, pela Maldição Ouro de Tolo\. Acabou: Ouro de Tolo \(A\)$/)
  const two = table([{ cards: ['Maldição! Ouro de Tolo'], level: 9 }, {}])
  two.fight('Troll da Internet')
  two.help()
  assert.equal(prize(two.state, true).treasures, 3)
})

test('Ilusão troca o monstro e leva embora as cartas dele', () => {
  const t = table([{ level: 6 }])
  t.fight('Troll da Internet', 'Pit Bull')
  bonus(t, 'Ancião')
  const m = find('Balrog')
  const monster = { art: m.id, name: m.name, level: m.level, reward: m.reward, treasures: m.treasures, effect: '' }
  assert.match(t.act({ type: 'monster.swap', id: t.foe().id, card: find('Ilusão').id, monster }), /^Ilusão: Troll da Internet deu lugar a Balrog \(nível 18\)$/)
  assert.deepEqual([t.state.combat!.monsters.map((x) => x.name), t.state.combat!.bonuses.length], [['Balrog', 'Pit Bull'], 0])
  assert.throws(() => t.act({ type: 'monster.swap', id: t.foe().id, card: find('Mestiço').id, monster }), /não troca um monstro/)
  roll(t, 1)
  assert.throws(() => t.act({ type: 'monster.swap', id: t.foe().id, card: find('Ilusão').id, monster }), /antes de começar a Fugir/)
})

test('Transferência: outra pessoa assume, e o que já tinha saído é de quem começou', () => {
  const t = table([{ cards: ['Mago'], level: 4 }, { level: 9 }, {}])
  const card = find('Poção da Transferência').id
  t.fight('Troll da Internet', 'Pit Bull')
  leave(t, 'Enfeitiçar')
  t.act({ type: 'combat.helper', playerId: t.p(2).id })
  assert.throws(() => t.act({ type: 'combat.transfer', playerId: t.p().id, card }), /já é quem está lutando/)
  assert.match(t.act({ type: 'combat.transfer', playerId: t.p(1).id, card }), /passou de A para B$/)
  assert.deepEqual([t.state.combat!.playerId, t.state.combat!.helperId], [t.p(1).id, null])
  // B foge, mas A já tinha vencido o Troll
  assert.match(prize(t.state, false).text, /^A compra 3 Tesouros pelo que já tinha vencido\.$/)
  assert.match(prize(t.state, true).text, /^A compra 3 Tesouros pelo que já tinha vencido\. B compra 1 Tesouro, sem mostrar\.$/)
  t.act({ type: 'flee.roll', playerId: t.p(1).id, monsterId: t.foe().id, roll: 2 })
  assert.throws(() => t.act({ type: 'combat.transfer', playerId: t.p(2).id, card }), /antes de começar a Fugir/)
  assert.throws(() => t.act({ type: 'player.remove', id: t.p().id }), /depende deste combate/)
})

test('remover por engano não deixa nada, e o jeito inventado é recusado', () => {
  const t = table([{}])
  t.fight('Troll da Internet', 'Pit Bull')
  t.act({ type: 'monster.remove', id: t.foe().id })
  assert.deepEqual([t.state.combat!.out, loot(t.state).own], [[], 1])
  assert.throws(() => t.act({ type: 'monster.leave', id: t.foe().id, way: 'constructor' }), /não vale agora/)
  leave(t, 'Foi embora sem deixar nada')
  assert.equal(t.state.combat, null)
})

test('todo jeito de sair aponta para cartas e monstros que existem', () => {
  const names = new Set(CARDS.concat(MONSTERS).map((c) => c.name))
  for (const c of [...CARDS, ...MONSTERS]) {
    const w = c.way
    if (!w) continue
    for (const n of [...(w.contra ?? []), ...(w.nao_com ?? []), w.paga_carta, w.usando]) if (n) assert.ok(names.has(n), `${c.name}: ${n}`)
  }
})

test('partida salva antes desta versão continua abrindo no meio do combate', () => {
  const t = table([{ cards: ['Mago'] }])
  t.fight('Troll da Internet')
  const old = structuredClone(t.state) as unknown as Record<string, any>
  delete old.turn
  delete old.combat.out
  delete old.combat.from
  for (const p of old.players) delete p.died, delete p.changedSex
  assert.deepEqual(upgrade(old as never), t.state)
})
