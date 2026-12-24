import assert from 'node:assert/strict'
import test from 'node:test'
import { CARDS } from '../shared/cards.ts'
import { equipment, flee, monsterTotal, PARTY, strength, totals } from '../shared/game.ts'
import { autos, escapes, notices, readSheet, rewards, tryCard } from '../shared/rules.ts'
import { find, table } from './table.ts'

const why = (t: ReturnType<typeof table>, name: string, i = 0) => tryCard(t.p(i), find(name)).why.join('; ')

test('item só conta para a raça, classe ou sexo certos', () => {
  assert.match(why(table([{}]), 'Arco com Fitinhas'), /^só para Elfo$/)
  assert.equal(why(table([{ cards: ['Elfo'] }]), 'Arco com Fitinhas'), '')
  assert.equal(why(table([{}]), 'Alabarda Suíça'), '')
  assert.match(why(table([{ cards: ['Elfo'] }]), 'Alabarda Suíça'), /só para Humano/)
  assert.match(why(table([{ cards: ['Mago'] }]), 'Armadura de Mithril'), /proibido para Mago/)
  assert.match(why(table([{}]), 'Espa-Dona'), /a ficha não diz/)
  assert.match(why(table([{ sex: 'Homem' }]), 'Espa-Dona'), /^só para Mulher$/)
  assert.equal(why(table([{ sex: 'Mulher' }]), 'Espa-Dona'), '')
})

test('o valor do item acompanha a raça na hora', () => {
  const t = table([{ cards: ['Elmo Chifrudo', 'Elfo', 'Botas para Correr', 'Arco com Fitinhas'] }])
  assert.deepEqual([equipment(t.p()), flee(t.p())], [7, 3])
  // virar Anão tira o Elfo da mesa: o elmo cai para +1, o arco para de contar e a fuga perde o +1
  assert.match(t.act({ type: 'card.play', playerId: t.p().id, card: find('Anão').id, use: 'auto' }), /trocou Elfo por Anão/)
  assert.deepEqual([equipment(t.p()), flee(t.p())], [1, 2])
  assert.equal(readSheet(t.p()).lines.find((l) => l.card.name === 'Arco com Fitinhas')!.counts, false)
})

test('limites do corpo: cabeça, armadura, calçado, duas mãos e um item grande', () => {
  assert.match(why(table([{ cards: ['Elmo da Coragem'] }]), 'Elmo da Caveira'), /a cabeça já está com Elmo da Coragem/)
  assert.match(why(table([{ cards: ['Armadura de Couro'] }]), 'Armadura Flamejante'), /a armadura já é Armadura de Couro/)
  assert.match(why(table([{ cards: ['Botas de Chutar'] }]), 'Botas para Correr'), /os pés já estão com/)
  const hands = table([{ cards: ['Broquel da Bravata', 'Espada Bastarda'] }])
  assert.match(why(hands, 'Espetinho de Rato'), /as mãos já estão com Broquel da Bravata e Espada Bastarda/)
  assert.equal(tryCard(hands.p(), find('Espetinho de Rato')).blockers.length, 1)
  assert.equal(tryCard(hands.p(), find('Lança Muito Grande')).blockers.length, 2)
  assert.equal(why(table([{ cards: ['Exoesqueleto', 'Broquel da Bravata', 'Espada Bastarda'] }]), 'Lança Muito Grande'), '')
  assert.match(why(table([{ cards: ['Pedra Gigante'] }]), 'Tuba Encantada'), /as mãos.*só dá para levar um item grande/)
  assert.doesNotMatch(why(table([{ cards: ['Anão', 'Pedra Gigante'] }]), 'Tuba Encantada'), /grande/)
  // cartas que vão por cima de outra não ocupam o lugar
  assert.equal(why(table([{ cards: ['Elmo da Coragem'] }]), 'Lanterna de Cavaleiro'), '')
})

test('trocar, só carregar e usar mesmo assim', () => {
  const t = table([{ cards: ['Elmo da Coragem', '+Arco com Fitinhas', '-Armadura de Couro'] }])
  assert.equal(equipment(t.p()), 1 + 4)
  assert.match(t.act({ type: 'card.play', playerId: t.p().id, card: find('Elmo da Caveira').id, use: 'auto', swap: true }), /Elmo da Caveira na mesa \(\+2\)/)
  assert.equal(equipment(t.p()), 2 + 4)
  // voltar a usar o elmo antigo tira o novo do lugar
  assert.match(t.act({ type: 'card.play', playerId: t.p().id, card: find('Elmo da Coragem').id, use: 'auto', swap: true }), /passou a usar Elmo da Coragem \(\+1\)/)
  assert.equal(equipment(t.p()), 1 + 4)
  assert.match(t.act({ type: 'card.play', playerId: t.p().id, card: find('Elmo da Coragem').id, use: 'off' }), /deixou de usar/)
  assert.equal(equipment(t.p()), 4)
})

test('Mestiço e Super Munchkin: duas cartas, ou uma sem as desvantagens', () => {
  const half = table([{ cards: ['Elfo', 'Mestiço'] }])
  half.fight('Gosma Grudenta')
  assert.equal(monsterTotal(half.state, half.foe()), 1)
  assert.equal(why(half, 'Arco com Fitinhas'), '')
  assert.match(why(half, 'Alabarda Suíça'), /só para Humano/)
  const both = table([{ cards: ['Elfo', 'Mestiço', 'Anão'] }])
  assert.deepEqual(readSheet(both.p()).races, ['Elfo', 'Anão'])
  both.fight('Gosma Grudenta')
  assert.equal(monsterTotal(both.state, both.foe()), 5)
  assert.equal(why(table([{ cards: ['Mago', 'Super Munchkin'] }]), 'Armadura de Mithril'), '')
  // o que favorece continua valendo para o meio-elfo
  const noel = table([{ cards: ['Elfo', 'Mestiço'] }])
  noel.fight('Papai Noel')
  assert.equal(monsterTotal(noel.state, noel.foe()), 4)
  assert.throws(() => half.act({ type: 'card.play', playerId: half.p().id, card: CARDS.filter((c) => c.name === 'Elfo')[1]!.id, use: 'auto' }), /já tem a carta Elfo/)
})

test('monstro ganha o bônus contra quem luta, uma vez só, e a mesa pode ignorar', () => {
  const t = table([{ cards: ['Elfo'] }, { cards: ['Elfo'] }])
  t.fight('Gosma Grudenta')
  assert.equal(monsterTotal(t.state, t.foe()), 5)
  t.help()
  assert.equal(monsterTotal(t.state, t.foe()), 5)
  assert.equal(autos(t.state)[0]!.label, 'contra Elfo (A e B)')
  const undoable = t.state
  assert.match(t.act({ type: 'rule.ignore', id: autos(t.state)[0]!.id }), /ignorou \+4 contra Elfo/)
  assert.equal(monsterTotal(t.state, t.foe()), 1)
  assert.equal(monsterTotal(undoable, t.foe()), 5)
  // quem ajuda também atrai o bônus
  const h = table([{}, { cards: ['Halfling'] }])
  h.fight('Pterodáctilo')
  assert.equal(monsterTotal(h.state, h.foe()), 11)
  h.help()
  assert.equal(monsterTotal(h.state, h.foe()), 16)
  // anão mago contra o Jaguadarte: +3 e +3, como diz a carta
  const j = table([{ cards: ['Anão', 'Mago'] }])
  j.fight('Jaguadarte')
  assert.equal(monsterTotal(j.state, j.foe()), 23)
})

test('monstros com regra própria mudam a conta', () => {
  const only = table([{ cards: ['Elmo da Coragem'], level: 6 }])
  only.fight('Noivampiras')
  only.act({ type: 'bonus.add', target: PARTY, label: '', value: 5 })
  assert.equal(totals(only.state)!.party, 6)
  const none = table([{ cards: ['Elmo da Coragem'], level: 6 }])
  none.fight('Vendedor de Seguros')
  assert.equal(totals(none.state)!.party, 1)
  const alone = table([{}, {}])
  alone.fight('Hidrante')
  assert.equal(totals(alone.state)!.monsters, 20)
  alone.help()
  assert.equal(totals(alone.state)!.monsters, 15)
  const cogu = table([{}])
  cogu.fight('Cogu')
  cogu.act({ type: 'bonus.card', target: cogu.foe().id, card: find('Imenso').id })
  assert.equal(totals(cogu.state)!.monsters, 30)
  const snot = table([{}])
  snot.fight('Catarro Elemental', 'Nariz Flutuante')
  assert.equal(totals(snot.state)!.monsters, 13 + 10 + 10 + 10)
  const sword = table([{ cards: ['Espada que Mata'] }])
  sword.fight('Polvozilla')
  assert.equal(totals(sword.state)!.party, 1)
})

test('Água Mineral vale por Elfo e "...da Morte!" precisa de um item em uso', () => {
  const t = table([{ cards: ['Elfo'] }, { cards: ['Elfo'] }])
  t.fight('Balrog')
  t.act({ type: 'bonus.card', target: PARTY, card: find('Água Mineral').id })
  assert.equal(totals(t.state)!.party, 3)
  t.help()
  assert.equal(totals(t.state)!.party, 6)
  assert.equal(strength(table([{ cards: ['...da Morte!'] }]).p()), 1)
  assert.equal(strength(table([{ cards: ['Elmo da Coragem', '...da Morte!'] }]).p()), 4)
})

test('Guerreiro vence empates e a mesa pode mudar', () => {
  const t = table([{ cards: ['Guerreiro'] }])
  t.fight('Carrapatos')
  assert.deepEqual([totals(t.state)!.diff, totals(t.state)!.winning], [0, true])
  t.act({ type: 'combat.ties', on: false })
  assert.equal(totals(t.state)!.winning, false)
  const h = table([{}, { cards: ['Guerreiro'] }])
  h.fight('Carrapatos')
  assert.equal(totals(h.state)!.winning, false)
})

test('fuga: soma o que a pessoa tem com o que o monstro muda', () => {
  const t = table([{ cards: ['Elfo', 'Botas para Correr'], level: 5 }])
  t.fight('Lesmas Velozes', 'Carrapatos', 'Vaso de Planta', 'Balrog')
  assert.equal(escapes(t.state, t.foe(0)), 'A com 4 ou mais.')
  assert.equal(escapes(t.state, t.foe(1)), 'não dá para Fugir.')
  assert.equal(escapes(t.state, t.foe(2)), 'automática.')
  assert.equal(escapes(t.state, t.foe(3)), 'A com 2 ou mais.')
  const low = table([{ level: 4 }, { cards: ['Elfo'] }])
  low.fight('Polvozilla')
  low.help()
  assert.equal(escapes(low.state, low.foe()), 'não persegue A, B com 4 ou mais.')
  const slow = table([{ cards: ['Maldição! Galinha'] }])
  slow.fight('Lesmas Velozes')
  assert.equal(escapes(slow.state, slow.foe()), 'A não escapa no dado.')
})

test('avisos e níveis de vitória por raça e classe', () => {
  const t = table([{ cards: ['Orc', 'Clérigo'] }, { cards: ['Elfo'] }])
  t.fight('Ratos da Praga', 'Rei Tut')
  assert.deepEqual(notices(t.state, t.foe(0)), ['A é Orc: os ratos fogem e deixam o Tesouro.'])
  assert.match(notices(t.state, t.foe(1))[0]!, /A é Clérigo: descarta até 3 cartas/)
  assert.deepEqual(rewards(t.state, 10).levels, { [t.p(0).id]: 3 })
  assert.deepEqual(rewards(t.state, 11).levels, { [t.p(0).id]: 4 })
  t.help()
  assert.deepEqual(rewards(t.state, 11).levels, { [t.p(0).id]: 3, [t.p(1).id]: 2 })
})

test('carta de subir de nível não dá a vitória', () => {
  const t = table([{ level: 9 }])
  assert.throws(() => t.act({ type: 'card.level', playerId: t.p().id, card: find('Pagar a Pizza').id }), /só se ganha matando um monstro/)
})

test('toda restrição escrita nas cartas usa um nome que o app conhece', () => {
  const known = new Set([...CARDS.filter((c) => c.kind === 'raca' || c.kind === 'classe').map((c) => c.name), 'Humano', 'Homem', 'Mulher'])
  for (const c of CARDS)
    for (const who of [c.only, c.not, c.actsAs, c.forEach, c.ignoresExcept, ...Object.keys({ ...c.against, ...c.warns, ...c.bonusFor })])
      if (who) assert.ok(known.has(who), `${c.name}: ${who}`)
  for (const c of CARDS)
    for (const other of [c.uselessAgainst, ...c.alliesWith, ...Object.keys(c.boostedBy)]) if (other) assert.ok(CARDS.some((x) => x.name === other), `${c.name}: ${other}`)
})
