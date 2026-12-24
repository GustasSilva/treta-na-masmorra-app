import assert from 'node:assert/strict'
import test from 'node:test'
import { CARDS, MONSTERS } from '../shared/cards.ts'
import { equipment, PARTY, totals, upgrade } from '../shared/game.ts'
import { chase, fleeing, goesAlong, type Hit, looters, planLoss, secondChance, shields, unresolved } from '../shared/losses.ts'
import { powers, readSheet, teamNotices } from '../shared/rules.ts'
import { find, table } from './table.ts'

type Table = ReturnType<typeof table>
const names = (ids: string[]) => ids.map((id) => CARDS.find((c) => c.id === id)!.name).sort()
/** O que a carta manda perder, para a primeira pessoa da mesa. */
const plan = (t: Table, name: string, given: Parameters<typeof planLoss>[3] = {}) => planLoss(t.state, t.p(), find(name), given)
const hit = (t: Table, part: Partial<Hit> = {}, i = 0): Hit => ({ playerId: t.p(i).id, levels: 0, cards: [], death: false, ...part })
const roll = (t: Table, value: number | null, foe = 0, i = 0, boost = 0) =>
  t.act({ type: 'flee.roll', playerId: t.p(i).id, monsterId: t.foe(foe).id, roll: value, boost })
const status = (t: Table) => fleeing(t.state).map((r) => r.status)
const curse = (t: Table, name: string, part: Partial<Hit> | null = {}) =>
  t.act({ type: 'curse', playerId: t.p().id, card: find(name).id, hits: part ? [hit(t, part)] : [] })

test('escapa com 5 ou mais, somando o que a pessoa tem e o que o monstro muda', () => {
  const t = table([{}])
  t.fight('Harpias')
  assert.match(roll(t, 4), /A tirou 4 contra Harpias e não escapou/)
  assert.deepEqual(status(t), ['caught'])
  assert.match(roll(t, 5), /e escapou/)
  assert.deepEqual([status(t), unresolved(fleeing(t.state))], [['done'], 0])
  for (const [cards, foe, need] of [
    [['Elfo'], 'Harpias', 4],
    [['Botas para Correr'], 'Lesmas Velozes', 5],
    [[], 'Tartaromem', 3],
    [['Maldição! Galinha'], 'Harpias', 6],
  ] as const) {
    const x = table([{ cards: [...cards] }])
    x.fight(foe)
    assert.equal(chase(x.foe(), x.p()).need, need, foe)
  }
})

test('um dado por monstro e por pessoa, e a perda vale já na próxima fuga', () => {
  const t = table([{ cards: ['Botas para Correr'], level: 5 }, {}])
  t.fight('Gosma Grudenta', 'Balrog')
  t.help()
  // Balrog não persegue até o nível 4: só a pessoa de nível 5 corre dele
  assert.deepEqual(status(t), ['roll', 'roll', 'roll', 'safe'])
  assert.equal(chase(t.foe(1), t.p()).need, 3)
  roll(t, 1)
  const p = plan(t, 'Gosma Grudenta', { monster: t.foe() })
  assert.deepEqual([names(p.marked), p.levels], [['Botas para Correr Muito Rápido'], 0])
  t.act({ type: 'flee.suffer', monsterId: t.foe().id, hit: hit(t, { cards: p.marked }) })
  assert.equal(chase(t.foe(1), t.p()).need, 5)
  assert.throws(() => roll(t, 6), /já foi resolvida/)
  assert.throws(() => t.act({ type: 'flee.suffer', monsterId: t.foe().id, hit: hit(t, {}, 1) }), /não pegou B/)
  assert.throws(() => t.act({ type: 'flee.roll', playerId: t.p(1).id, monsterId: t.foe(1).id, roll: 3 }), /não precisa do dado/)
})

test('sem fuga possível, fuga automática e fuga por carta', () => {
  const t = table([{}])
  t.fight('Carrapatos', 'Vaso de Planta')
  assert.deepEqual(status(t), ['caught', 'safe'])
  assert.throws(() => roll(t, 6), /não dá para Fugir/)
  assert.match(roll(t, null), /escapou de Carrapatos com uma carta/)
  assert.deepEqual(status(t), ['done', 'safe'])
  assert.match(t.act({ type: 'combat.end', outcome: 'lose', levels: [] }), /^Fim da fuga de Carrapatos e Vaso de Planta$/)
})

test('monstro que cobra níveis de quem foge, mesmo escapando', () => {
  const t = table([{ level: 6 }])
  t.fight('Rei Tut')
  roll(t, 6)
  assert.deepEqual(status(t), ['cost'])
  assert.equal(plan(t, 'Rei Tut', { monster: t.foe(), escaped: true }).levels, 2)
  t.act({ type: 'flee.suffer', monsterId: t.foe().id, hit: hit(t, { levels: 2 }) })
  assert.deepEqual([t.p().level, status(t)], [4, ['done']])
  // João do Caixão: 1 por fugir e mais 2 da Coisa Ruim
  const j = table([{ level: 6 }])
  j.fight('João do Caixão')
  assert.equal(plan(j, 'João do Caixão', { monster: j.foe() }).levels, 3)
})

test('morte: ficam raça, classe, nível e maldições, e não foge do resto', () => {
  const t = table([
    { cards: ['Elfo', 'Mestiço', 'Mago', 'Super Munchkin', 'Maldição! Galinha', 'Maldição! Item Maldito', 'Elmo da Coragem', 'Míssil Mágico', '-Pedra Gigante'], level: 7 },
    { level: 3 },
    { level: 6 },
    { level: 3 },
  ])
  t.act({ type: 'player.gear', id: t.p().id, delta: 2 })
  t.fight('Balrog', 'Harpias')
  roll(t, 1)
  const p = plan(t, 'Balrog', { monster: t.foe() })
  assert.equal(p.death, true)
  assert.deepEqual(names(p.marked), ['Elmo da Coragem', 'Maldição! Item Maldito', 'Míssil Mágico', 'Pedra Gigante'])
  assert.equal(looters(t.state, t.p()), 'C (nível 6), depois B e D (nível 3, empate no dado)')
  assert.match(t.act({ type: 'flee.suffer', monsterId: t.foe().id, hit: hit(t, { death: true }) }), /^Balrog: A morreu e perdeu /)
  assert.deepEqual(names(t.p().cards.map((c) => c.card)), ['Elfo', 'Mago', 'Maldição! Galinha na Cabeça', 'Mestiço', 'Super Munchkin'])
  assert.deepEqual([t.p().level, equipment(t.p()), status(t)], [7, 0, ['done', 'dead']])
  assert.throws(() => roll(t, 5, 1), /já morreu/)
  assert.equal(plan(t, 'Tropa de Elite').looted, false)
  const mage = plan(t, 'Horror Aterrorizante')
  assert.deepEqual([mage.death, names(mage.marked)], [false, ['Mago']])
})

test('Coisa Ruim lida para cada raça, classe e equipamento', () => {
  const bare = table([{ level: 5 }])
  assert.equal(plan(bare, 'Gosma Grudenta').levels, 1)
  assert.equal(plan(bare, 'Amazona').levels, 3)
  assert.equal(plan(bare, 'Tíbio e Perônio').levels, 4)
  const elf = table([{ cards: ['Elfo', 'Guerreiro'], level: 5, sex: 'Homem' }, { level: 2 }])
  assert.equal(plan(elf, 'Demônia Linguaruda').levels, 3)
  assert.deepEqual([plan(elf, 'Amazona').levels, names(plan(elf, 'Amazona').marked)], [0, ['Guerreiro']])
  assert.deepEqual(names(plan(elf, 'Nerd Histérico').marked), ['Elfo', 'Guerreiro'])
  assert.equal(plan(elf, 'Noivampiras').levels, 3)
  assert.equal(plan(elf, 'Monstro Inventado').levels, 3)
  // meio-elfo não sofre a parte pior dos elfos
  assert.equal(plan(table([{ cards: ['Elfo', 'Mestiço'], level: 5 }]), 'Demônia Linguaruda').levels, 2)
  // nunca abaixo do nível 1
  const low = plan(table([{ level: 2 }]), 'Palhaços Sinistros')
  assert.equal(low.levels, 1)
  assert.match(plan(table([{}]), 'Palhaços Sinistros').notes.join(), /já está no nível 1/)
})

test('Cogu dobra com Imenso', () => {
  const t = table([{ cards: ['Elfo'], level: 8 }])
  t.fight('Cogu')
  assert.equal(plan(t, 'Cogu', { monster: t.foe() }).levels, 2)
  t.act({ type: 'bonus.card', target: t.foe().id, card: find('Imenso').id })
  assert.equal(plan(t, 'Cogu', { monster: t.foe() }).levels, 4)
})

test('itens que saem: lugar do corpo, tamanho, fogo, ouro e escolha', () => {
  const t = table([{ cards: ['Elfo', 'Armadura Flamejante', 'Botas de Chutar', '-Armadura de Couro', 'Meia Calça', 'Joelheiras Pontiagudas', 'Arco com Fitinhas', 'Escada de Mão', 'Poção de Veneno'], level: 5 }])
  // só o que está em uso: a armadura carregada fica
  assert.deepEqual(names(plan(t, 'Carrapatos').marked), ['Armadura Flamejante', 'Botas de Chutar a Bunda', 'Joelheiras Pontiagudas', 'Meia Calça da Força do Gigante'])
  assert.deepEqual(names(plan(t, 'Octaedro').marked), ['Escada de Mão'])
  assert.deepEqual(names(plan(t, 'Gigante de Gelo').marked), ['Armadura Flamejante', 'Poção de Veneno Flamejante'])
  assert.deepEqual(names(plan(t, 'Catarro Elemental').marked), ['Arco com Fitinhas'])
  const two = plan(t, 'Duende Leproso')
  assert.deepEqual([two.need, two.marked.length, two.open.length], [2, 0, 8])
  assert.equal(plan(t, 'Vendedor de Seguros').gold, 1000)
  assert.equal(plan(t, 'Rei Tut').marked.length, 8)
  const poor = table([{ cards: ['Elmo da Coragem', 'Pedra Gigante'] }])
  assert.deepEqual(names(plan(poor, 'Vendedor de Seguros').marked), ['Elmo da Coragem', 'Pedra Gigante'])
  assert.deepEqual([plan(poor, 'Duende Leproso').marked.length, plan(poor, 'Duende Leproso').need], [2, 0])
})

test('cartas com "ou" e cartas com dado', () => {
  const t = table([{ cards: ['Elmo da Coragem', 'Escada de Mão'], level: 6 }])
  assert.deepEqual(plan(t, 'Jaguadarte').choices, ['Voltar ao nível 1', 'Perder todos os itens'])
  assert.equal(plan(t, 'Jaguadarte').levels, 5)
  assert.deepEqual([plan(t, 'Jaguadarte', { choice: 1 }).levels, plan(t, 'Jaguadarte', { choice: 1 }).marked.length], [0, 2])
  assert.deepEqual(names(plan(t, 'Pterodáctilo', { choice: 1 }).marked), ['Elmo da Coragem'])
  assert.equal(plan(t, '3.872 Orcs').die, true)
  assert.equal(plan(t, '3.872 Orcs', { roll: 2 }).death, true)
  assert.deepEqual([plan(t, '3.872 Orcs', { roll: 3 }).death, plan(t, '3.872 Orcs', { roll: 3 }).levels], [false, 3])
  assert.equal(plan(t, 'Hidrante', { roll: 4 }).levels, 4)
  // a galinha tira 1 de todo dado: 3 vira 2, e 2 é morte
  assert.equal(plan(table([{ cards: ['Maldição! Galinha'], level: 6 }]), '3.872 Orcs', { roll: 3 }).death, true)
})

test('cartas que saem junto com outra', () => {
  const t = table([{ cards: ['Galinha', 'Elfo', 'Mestiço', 'Elmo da Coragem', 'Lanterna de Cavaleiro', '...da Morte!', 'Isso é Trapaça!'].map((n) => (n === 'Galinha' ? 'Maldição! Galinha' : n)) }])
  const along = (...lost: string[]) => goesAlong(t.p(), lost.map((n) => find(n).id)).map((c) => c.name).sort()
  assert.deepEqual(along('Elmo da Coragem'), ['Lanterna de Cavaleiro', 'Maldição! Galinha na Cabeça'])
  assert.deepEqual(along('Elfo'), ['Mestiço'])
  assert.deepEqual(goesAlong(t.p(), [find('Elfo').id], true), [])
  assert.deepEqual(along('Elmo da Coragem', 'Lanterna de Cavaleiro'), ['...da Morte!', 'Isso é Trapaça!', 'Maldição! Galinha na Cabeça'])
  assert.deepEqual(names(plan(t, 'Pé Grande').marked), ['Elmo da Coragem', 'Lanterna de Cavaleiro', 'Maldição! Galinha na Cabeça'])
})

test('Halfling tenta de novo a primeira falha e o Mago completa o dado com o Voo', () => {
  const t = table([{ cards: ['Halfling', 'Mago'] }])
  t.fight('Harpias', 'Palhaços Sinistros')
  const chance = (i: number) => secondChance(fleeing(t.state), fleeing(t.state)[i]!)
  roll(t, 3)
  assert.deepEqual(chance(0), { reroll: true, flight: 2 })
  roll(t, 1, 1)
  assert.deepEqual(chance(1), { reroll: false, flight: 0 })
  assert.match(roll(t, 3, 0, 0, 2), /descartou 2 cartas no Voo e escapou/)
  const plain = table([{}])
  plain.fight('Harpias')
  assert.throws(() => roll(plain, 3, 0, 0, 2), /Só Mago/)
})

test('maldições que valem na hora', () => {
  const t = table([{ cards: ['Guerreiro', 'Elmo Chifrudo', 'Escada de Mão', 'Broquel da Bravata', '-Armadura Rechonchuda'], level: 5 }, { level: 1 }])
  // a escada é só para Halfling: na mão de outro ela não dá bônus nenhum
  assert.deepEqual(names(plan(t, 'Maldição! Realmente Irritante').marked), ['Broquel da Bravata'])
  assert.deepEqual(names(plan(t, 'Maldição! Armadura').marked), [])
  assert.deepEqual([plan(t, 'Maldição! Perca 1 Item Pequeno').need, plan(t, 'Maldição! Perca 1 Item Pequeno').open.length], [1, 3])
  assert.deepEqual(names(plan(t, 'Maldição! Perca 1 Item Grande').marked), ['Escada de Mão'])
  assert.deepEqual(names(plan(t, 'Maldição! Perca sua Classe').marked), ['Guerreiro'])
  assert.equal(plan(t, 'Maldição! Perca sua Raça').levels, 0)
  assert.match(curse(t, 'Maldição! Perca 1 Nível', { levels: 1 }), /^Maldição! Perca 1 Nível: A foi do nível 5 para o 4$/)
  assert.equal(t.p().cards.length, 5)
  t.act({ type: 'card.discard', playerId: t.p().id, card: find('Guerreiro').id })
  assert.equal(plan(t, 'Maldição! Perca sua Classe').levels, 1)
  // todos perdem, e quem está no nível 1 continua nele
  const all = plan(t, 'Maldição! Regras da Nova')
  assert.deepEqual([all.everyone, all.levels], [true, 1])
  t.act({ type: 'curse', playerId: t.p().id, card: find('Maldição! Regras da Nova').id, hits: [hit(t, { levels: 1 }), hit(t, { levels: 1 }, 1)] })
  assert.deepEqual([t.p().level, t.p(1).level], [3, 1])
})

test('maldições que ficam impedem o uso, e as de "próximo combate" acabam com ele', () => {
  const t = table([{ cards: ['Botas de Chutar', 'Lança Muito Grande', 'Elmo da Coragem', 'Armadura de Couro'], sex: 'Homem', level: 3 }, {}])
  assert.deepEqual(names(plan(t, 'Maldição! Pés Grandes').marked), ['Botas de Chutar a Bunda'])
  curse(t, 'Maldição! Mãos Pequeninas', null)
  assert.match(readSheet(t.p()).lines.find((l) => l.card.name.startsWith('Lança'))!.why.join(), /Mãos Pequeninas não deixa/)
  assert.match(curse(t, 'Maldição! Mudança de Sexo', null), /A agora é mulher/)
  assert.equal(t.p().sex, 'Mulher')
  curse(t, 'Maldição! Fedido', null)
  t.fight('Carrapatos')
  assert.equal(totals(t.state)!.party, 3 + 2 + 1 + 1 - 5)
  assert.deepEqual(teamNotices(t.state), ['Fedido: ninguém pode ajudar A.'])
  // a mesa ignorou a regra: a Maldição espera o próximo
  t.act({ type: 'rule.ignore', id: `${t.p().id}:${find('Maldição! Mudança de Sexo').id}` })
  assert.match(t.act({ type: 'combat.end', outcome: 'win', levels: [] }), /Acabou: Fedido \(A\)$/)
  t.fight('Carrapatos')
  assert.equal(totals(t.state)!.party, 2)
  t.act({ type: 'combat.end', outcome: 'lose', levels: [] })
  assert.deepEqual(names(t.p().cards.map((c) => c.card)).filter((x) => x.startsWith('Mald')), ['Maldição! Mãos Pequeninas'])
  assert.equal(t.p().sex, 'Mulher')
  curse(t, 'Maldição! Espelho Mágico', null)
  t.fight('Carrapatos')
  assert.equal(totals(t.state)!.party, 3 + 1)
})

test('Orc ignora a Maldição por 1 nível, menos no nível 1', () => {
  const t = table([{ cards: ['Orc'], level: 2 }])
  const dodge = () => t.act({ type: 'curse', playerId: t.p().id, card: find('Maldição! Pato').id, hits: [], dodge: true })
  assert.match(dodge(), /ignorou .* foi para o nível 1/)
  assert.throws(dodge, /No nível 1/)
  assert.deepEqual(shields(table([{ cards: ['Sandálias', 'Anel do Desejo'] }]).p()).length, 2)
})

test('venda: 1.000 de ouro por nível, sem troco e sem o nível da vitória', () => {
  const t = table([{ cards: ['Cajado de Napalm', 'Compactadeira', 'Pedra Gigante', 'Mago'] }])
  const sell = (cards: string[], extra = 0, double: string | null = null) =>
    t.act({ type: 'sell', playerId: t.p().id, cards: cards.map((n) => find(n).id), extra, double: double && find(double).id })
  assert.throws(() => sell(['Cajado']), /pelo menos 1.000/)
  assert.throws(() => sell(['Mago'], 1000), /não é um item/)
  assert.throws(() => sell(['Cajado'], 200, 'Cajado'), /Só Halfling/)
  assert.match(sell(['Cajado', 'Compactadeira', 'Pedra Gigante']), /por 1.200 e subiu para o nível 2/)
  assert.equal(t.p().cards.length, 1)
  assert.match(sell([], 2500), /itens da mão por 2.500 e subiu para o nível 4/)
  t.act({ type: 'player.level', id: t.p().id, delta: 4 })
  assert.match(sell([], 5000), /subiu para o nível 9/)
  assert.throws(() => sell([], 5000), /só se ganha matando um monstro/)
  const h = table([{ cards: ['Halfling', 'Vitamina de Druida', 'Espada Muito Estranha'] }])
  const sword = find('Espada Muito Estranha').id
  h.act({ type: 'sell', playerId: h.p().id, cards: [sword], extra: 0, double: sword })
  assert.equal(h.p().level, 2)
  h.fight('Harpias')
  assert.throws(() => h.act({ type: 'sell', playerId: h.p().id, cards: [], extra: 1000, double: null }), /Durante um combate/)
})

test('poderes de classe: até 3 cartas por pessoa no combate', () => {
  const t = table([{ cards: ['Guerreiro'] }, { cards: ['Clérigo'] }, { cards: ['Ladrão'] }])
  t.fight('Harpias')
  t.help()
  assert.deepEqual(powers(t.state).map((w) => w.label), ['Fúria de A', 'C apunhala A', 'C apunhala B'])
  const use = (label: string, cards: number) => t.act({ type: 'power', key: powers(t.state).find((w) => w.label.startsWith(label))!.key, cards })
  use('Fúria', 1)
  assert.match(use('Fúria', 3), /\+3 para o grupo \(3 cartas\)/)
  assert.throws(() => use('Fúria', 4))
  assert.equal(totals(t.state)!.party, 2 + 3)
  use('C apunhala B', 1)
  assert.equal(totals(t.state)!.party, 2 + 3 - 2)
  // contra morto-vivo aparece o poder do Clérigo, e quem sai leva o que usou
  t.act({ type: 'monster.add', monster: { art: find('Cavalo Zumbi').id, name: 'Cavalo Zumbi', level: 4, reward: 1, treasures: 2, effect: '' } })
  use('Espantar', 2)
  assert.equal(totals(t.state)!.party, 2 + 3 - 2 + 6)
  t.act({ type: 'combat.helper', playerId: null })
  assert.equal(totals(t.state)!.party, 1 + 3)
  assert.equal(t.state.combat!.bonuses.filter((b) => b.target === PARTY).length, 1)
  const safe = table([{ cards: ['Elmo da Visão'] }, { cards: ['Ladrão'] }])
  safe.fight('Harpias')
  assert.deepEqual(powers(safe.state), [])
})

test('segundo item grande não pode nem ser carregado, a não ser por Anão', () => {
  const big = (cards: string[]) => readSheet(table([{ cards }]).p()).lines.find((l) => l.card.name === 'Pedra Gigante')!.why.join()
  assert.match(big(['Escada de Mão', '-Pedra Gigante']), /só dá para levar um item grande/)
  assert.equal(big(['Anão', 'Escada de Mão', '-Pedra Gigante']), 'guardada, sem usar')
  assert.equal(big(['-Pedra Gigante']), 'guardada, sem usar')
})

test('toda Coisa Ruim e toda Maldição têm efeito descrito com nomes que existem', () => {
  const known = new Set([...CARDS.filter((c) => c.kind === 'raca' || c.kind === 'classe').map((c) => c.name), 'Homem', 'Mulher', 'Humano'])
  for (const c of [...MONSTERS, ...CARDS.filter((x) => x.kind === 'maldicao')]) {
    if (c.kind === 'monstro' && !c.bad) continue
    assert.ok(c.loss.length || c.lasts, c.name)
    for (const l of c.loss) {
      for (const who of [l.exceto, ...Object.keys({ ...l.por, ...l.soma })]) if (who) assert.ok(known.has(who), `${c.name}: ${who}`)
      if (l.dobra_com) assert.ok(CARDS.some((x) => x.name === l.dobra_com), c.name)
      for (const id of l.cartas ?? []) assert.ok(CARDS.some((x) => x.id === id), `${c.name}: ${id}`)
    }
    // uma mesa cheia e uma vazia: nenhuma carta quebra a conta
    for (const t of [table([{}]), table([{ cards: ['Elfo', 'Mago', 'Elmo da Coragem', 'Escada de Mão'], level: 9, sex: 'Mulher' }, {}])])
      for (const choice of c.loss.length ? c.loss.keys() : [0])
        for (const die of [null, 1, 6]) {
          const x = planLoss(t.state, t.p(), c, { choice, roll: die })
          assert.ok(x.die || x.death || x.levels || x.open.length || x.notes.length || c.lasts, `${c.name} sem nada a dizer`)
          assert.ok(x.levels >= 0 && x.levels < t.p().level, c.name)
        }
  }
})

test('combate salvo pela versão anterior ganha os campos novos', () => {
  const t = table([{}])
  t.fight('Harpias')
  t.act({ type: 'bonus.add', target: PARTY, label: '', value: 1 })
  const old = structuredClone(t.state) as any
  delete old.combat.flee
  delete old.combat.bonuses[0].power
  assert.deepEqual([upgrade(old).combat!.flee, old.combat.bonuses[0].power], [{}, null])
})
