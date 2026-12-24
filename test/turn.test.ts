import assert from 'node:assert/strict'
import test from 'node:test'
import type { Phase } from '../shared/turn.ts'
import { charity, handLimit } from '../shared/turn.ts'
import { stealNeed, victims } from '../shared/losses.ts'
import { find, table } from './table.ts'

type Table = ReturnType<typeof table>
const begin = (t: Table, i = 0, phase: Phase = 'inicio', order?: string[]) => t.act({ type: 'turn.set', playerId: t.p(i).id, phase, order })
const step = (t: Table, s: 'porta' | 'saquear' | 'passar') => t.act({ type: 'turn.step', step: s })
const now = (t: Table) => [t.state.players.find((p) => p.id === t.state.turn!.playerId)!.name, t.state.turn!.phase]
const end = (t: Table, outcome: 'win' | 'lose' | 'cancel', delta = 0) =>
  t.act({ type: 'combat.end', outcome, levels: outcome === 'cancel' ? [] : [{ playerId: t.state.combat!.playerId, delta }] })
const die = (t: Table, i = 0) => {
  const foe = t.foe()
  t.act({ type: 'flee.roll', playerId: t.p(i).id, monsterId: foe.id, roll: 1 })
  t.act({ type: 'flee.suffer', monsterId: foe.id, hit: { playerId: t.p(i).id, levels: 0, cards: [], death: true } })
}
const steal = (t: Table, name: string, roll: number, paid: string | null = null) => t.act({ type: 'steal', playerId: t.p().id, card: find(name).id, paid, roll })

test('Porta sem monstro, Saquear, Caridade e a vez passa para a esquerda', () => {
  const t = table([{}, {}, {}])
  assert.equal(begin(t), 'Turnos: A começa')
  assert.throws(() => step(t, 'saquear'), /depois de abrir a Porta/)
  assert.throws(() => step(t, 'passar'), /precisa abrir uma Porta/)
  step(t, 'porta')
  assert.throws(() => step(t, 'porta'), /já abriu a Porta/)
  assert.throws(() => step(t, 'passar'), /Procurar Encrenca ou Saquear a Sala/)
  step(t, 'saquear')
  assert.deepEqual([now(t), t.state.turn!.due], [['A', 'caridade'], 'A compra 1 carta de Porta, sem mostrar.'])
  assert.throws(() => step(t, 'saquear'), /depois de abrir a Porta/)
  assert.equal(step(t, 'passar'), 'Vez de B')
  assert.deepEqual([now(t), t.state.turn!.due], [['B', 'inicio'], ''])
  begin(t, 2, 'caridade')
  step(t, 'passar')
  assert.deepEqual(now(t), ['A', 'inicio'])
})

test('quem achou monstro não Saqueia, nem fugindo', () => {
  for (const outcome of ['win', 'lose'] as const) {
    const t = table([{ level: 5 }, {}])
    begin(t)
    t.fight('Pit Bull')
    assert.deepEqual(now(t), ['A', 'combate'])
    assert.throws(() => step(t, 'passar'), /Encerre o combate/)
    assert.throws(() => begin(t, 1), /Encerre o combate/)
    end(t, outcome)
    assert.deepEqual([now(t), t.state.turn!.due], [['A', 'caridade'], outcome === 'win' ? 'A compra 1 Tesouro, sem mostrar.' : ''])
    assert.throws(() => step(t, 'saquear'))
  }
})

test('o combate é de quem está jogando, e cancelar volta para onde estava', () => {
  const t = table([{}, {}])
  begin(t, 1)
  assert.throws(() => t.fight('Pit Bull'), /A vez é de B/)
  begin(t, 0)
  step(t, 'porta')
  t.fight('Pit Bull')
  end(t, 'cancel')
  assert.deepEqual(now(t), ['A', 'porta'])
})

test('Maldição da Porta não conta como monstro, mesmo ignorada por um Orc', () => {
  const t = table([{ cards: ['Orc'], level: 3 }, {}])
  begin(t)
  const c = find('Maldição! Perca 1 Nível').id
  t.act({ type: 'curse', playerId: t.p().id, card: c, hits: [], dodge: true, door: true })
  assert.deepEqual(now(t), ['A', 'porta'])
  begin(t)
  // Maldição jogada por outra pessoa não mexe no turno
  t.act({ type: 'curse', playerId: t.p().id, card: c, hits: [] })
  assert.deepEqual(now(t), ['A', 'inicio'])
  t.act({ type: 'curse', playerId: t.p(1).id, card: c, hits: [], door: true })
  assert.deepEqual(now(t), ['A', 'inicio'])
})

test('Transferência: quem estava jogando ainda pode Saquear a Sala', () => {
  for (const outcome of ['win', 'lose'] as const) {
    const t = table([{}, { level: 9 }])
    begin(t)
    t.fight('Pit Bull')
    t.act({ type: 'combat.transfer', playerId: t.p(1).id, card: find('Poção da Transferência').id })
    end(t, outcome)
    assert.deepEqual(now(t), ['A', 'saque'])
    step(t, 'saquear')
    assert.deepEqual(now(t), ['A', 'caridade'])
  }
  // O que já tinha saído continua lembrado depois de Saquear
  const t = table([{ cards: ['Mago'] }, { level: 9 }])
  begin(t)
  t.fight('Troll da Internet', 'Pit Bull')
  t.act({ type: 'monster.leave', id: t.foe().id, way: 'com-tesouro' })
  t.act({ type: 'combat.transfer', playerId: t.p(1).id, card: find('Poção da Transferência').id })
  end(t, 'lose')
  step(t, 'saquear')
  assert.equal(t.state.turn!.due, 'A compra 3 Tesouros pelo que já tinha vencido. A compra 1 carta de Porta, sem mostrar.')
})

test('Cavalo de Troia: outro combate depois de vencer, sem perder os Tesouros do primeiro', () => {
  const t = table([{ level: 5 }, {}])
  begin(t)
  t.fight('Pit Bull')
  end(t, 'win', 1)
  t.fight('Troll da Internet')
  end(t, 'lose')
  assert.deepEqual([now(t), t.state.turn!.due], [['A', 'caridade'], 'A compra 1 Tesouro, sem mostrar.'])
})

test('morte: fora até a vez passar, e no próprio turno recomeça com 4 e 4', () => {
  const t = table([{ level: 5, cards: ['Elfo'] }, { level: 5 }, {}])
  begin(t)
  t.fight('Balrog')
  t.help()
  die(t, 0)
  die(t, 1)
  end(t, 'lose')
  assert.deepEqual(t.state.players.map((p) => p.died), ['agora', 'agora', null])
  assert.match(charity(t.state, t.p()), /A morreu e está sem cartas/)
  assert.throws(() => t.act({ type: 'sell', playerId: t.p().id, cards: [], extra: 1000, double: null }), /A morreu/)
  assert.throws(() => t.act({ type: 'card.play', playerId: t.p(1).id, card: find('Botas para Correr').id, use: 'auto' }), /B morreu e só volta quando a vez passar/)
  assert.throws(() => t.act({ type: 'card.level', playerId: t.p(1).id, card: find('Invocar Regras').id }), /B morreu/)
  step(t, 'passar')
  assert.deepEqual([now(t), t.state.players.map((p) => p.died)], [['B', 'inicio'], ['volta', 'volta', null]])
  // Já pode ajudar, com nível e raça
  t.act({ type: 'card.level', playerId: t.p(0).id, card: find('Invocar Regras').id })
  begin(t, 1, 'caridade')
  step(t, 'passar')
  assert.deepEqual(t.state.players.map((p) => p.died), ['volta', null, null])
  begin(t, 2, 'caridade')
  step(t, 'passar')
  assert.deepEqual([now(t), t.p().died], [['A', 'inicio'], 'volta'])
  begin(t, 0, 'caridade')
  step(t, 'passar')
  assert.equal(t.p().died, null)
})

test('sem turnos marcados, a morte não tira ninguém da mesa', () => {
  const t = table([{ level: 5 }, {}])
  t.fight('Balrog')
  die(t)
  end(t, 'lose')
  assert.equal(t.p().died, null)
  t.fight('Pit Bull')
  end(t, 'cancel')
  begin(t)
  t.fight('Pit Bull')
  die(t)
  end(t, 'lose')
  t.act({ type: 'turn.stop' })
  assert.deepEqual([t.state.turn, t.p().died], [null, null])
})

test('Caridade: menor nível, empate, Anão e quem morreu', () => {
  const t = table([{ level: 4 }, { level: 2 }, { level: 2 }, { level: 7 }])
  assert.match(charity(t.state, t.p()), /^Com mais de 5 cartas na mão, A põe em jogo o que sobra ou divide entre B e C \(nível 2\)\.$/)
  assert.match(charity(t.state, t.p(1)), /B põe em jogo ou descarta o que sobra, por estar no menor nível/)
  const d = table([{ level: 4, cards: ['Anão'] }, {}, { level: 2 }])
  assert.equal(handLimit(d.p()), 6)
  assert.match(charity(d.state, d.p()), /^Com mais de 6 cartas na mão, A põe em jogo o que sobra ou dá para B \(nível 1\)\.$/)
  d.p(1).died = 'agora'
  assert.match(charity(d.state, d.p()), /dá para C \(nível 2\)/)
})

test('venda só na própria vez, dobro uma vez por turno e item de troca só no próximo', () => {
  const t = table([{ cards: ['Halfling', 'Armadura Flamejante', 'Botas para Correr'] }, { cards: ['Elmo da Coragem'] }])
  const sell = (i: number, name: string, double = false) =>
    t.act({ type: 'sell', playerId: t.p(i).id, cards: [find(name).id], extra: 1000, double: double ? find(name).id : null })
  begin(t, 1)
  assert.throws(() => sell(0, 'Botas para Correr'), /Só dá para vender itens no próprio turno, e a vez é de B/)
  begin(t, 0)
  t.act({ type: 'card.play', playerId: t.p().id, card: find('Elmo da Coragem').id, use: 'auto' })
  assert.throws(() => sell(0, 'Elmo da Coragem'), /veio de uma troca neste turno/)
  sell(0, 'Botas para Correr', true)
  assert.throws(() => sell(0, 'Armadura Flamejante', true), /já vendeu um item pelo dobro neste turno/)
  sell(0, 'Armadura Flamejante')
  begin(t, 0, 'caridade')
  step(t, 'passar')
  begin(t, 0)
  sell(0, 'Elmo da Coragem', true)
  assert.equal(t.p().cards.length, 1)
})

test('corrigir a vez reordena a mesa e recusa ordem quebrada', () => {
  const t = table([{}, {}, {}])
  const [a, b, c] = t.state.players.map((p) => p.id) as [string, string, string]
  begin(t, 0, 'inicio', [a, c, b])
  assert.deepEqual(t.state.players.map((p) => p.name), ['A', 'C', 'B'])
  assert.equal(begin(t, 0, 'inicio', [b, a, c]), 'Ordem da mesa: B, A e C')
  for (const bad of [[a, b], [a, a, b], [a, b, 'x']]) assert.throws(() => begin(t, 0, 'inicio', bad))
  for (const phase of ['combate', 'toString', '']) assert.throws(() => t.act({ type: 'turn.set', playerId: a, phase: phase as Phase }), /parte do turno/)
  t.act({ type: 'player.remove', id: a })
  assert.deepEqual(now(t)[1], 'inicio')
})

test('Ladrão rouba com 4 ou mais, e o ampliador do item vai junto', () => {
  const t = table([{ cards: ['Ladrão', 'Espetinho'], level: 3 }, { cards: ['Botas para Correr', 'Armadura Flamejante'] }])
  assert.match(steal(t, 'Botas para Correr', 4, find('Espetinho').id), /A tirou 4 e roubou Botas para Correr Muito Rápido de B \(descartou Espetinho de Rato\)/)
  assert.deepEqual([t.p().level, t.p().cards.length, t.p(1).cards.length], [3, 2, 1])
  assert.match(steal(t, 'Armadura Flamejante', 3), /não roubou .*: foi para o nível 2/)
  assert.equal(t.p(1).cards.length, 1)
})

test('limites do roubo', () => {
  const t = table([{ cards: ['Ladrão', 'Maldição! Galinha'] }, { cards: ['Botas para Correr'] }, { cards: ['Elmo da Visão Periférica'] }, { cards: ['Elfo'] }])
  assert.equal(stealNeed(t.p()), 5)
  assert.match(steal(t, 'Botas para Correr', 4), /continua no nível 1/)
  assert.throws(() => steal(t, 'Elmo da Visão Periférica', 6), /C usa Elmo da Visão Periférica/)
  assert.throws(() => steal(t, 'Elfo', 6), /só dá para roubar um item Pequeno/i)
  assert.throws(() => steal(t, 'Espetinho', 6), /não está mais com outra pessoa/)
  assert.throws(() => steal(t, 'Botas para Correr', 6, find('Ladrão').id), /não pode ser descartada/)
  assert.throws(() => t.act({ type: 'steal', playerId: t.p(1).id, card: find('Ladrão').id, paid: null, roll: 6 }), /Só Ladrão/)
  // Combate alheio não impede; o do Ladrão ou o da vítima, sim
  begin(t, 1)
  const m = find('Pit Bull')
  t.act({ type: 'combat.start', playerId: t.p(1).id, monster: { art: m.id, name: m.name, level: 2, reward: 1, treasures: 1, effect: '' } })
  assert.throws(() => steal(t, 'Botas para Correr', 6), /B está em combate/)
  t.act({ type: 'combat.end', outcome: 'cancel', levels: [] })
  begin(t, 2)
  t.act({ type: 'combat.start', playerId: t.p(2).id, monster: { art: m.id, name: m.name, level: 2, reward: 1, treasures: 1, effect: '' } })
  t.act({ type: 'combat.helper', playerId: t.p(0).id })
  assert.throws(() => steal(t, 'Botas para Correr', 6), /A está em combate/)
  t.act({ type: 'combat.helper', playerId: null })
  assert.match(steal(t, 'Botas para Correr', 6), /roubou/)
  const big = table([{ cards: ['Ladrão'] }, { cards: ['Pedra Gigante'] }])
  assert.deepEqual(victims(big.state, big.p()).map((v) => v.items), [[]])
})

test('Roubar 1 Nível sobe um e desce o outro, sem dar a vitória', () => {
  const card = find('Roubar 1 Nível').id
  const t = table([{ level: 3 }, { level: 5 }, {}])
  const use = (i: number, victim?: number) => t.act({ type: 'card.level', playerId: t.p(i).id, card, victim: victim === undefined ? undefined : t.p(victim).id })
  assert.throws(() => use(0, 0), /outra pessoa/)
  assert.throws(() => use(0, 2), /C está no nível 1 e não tem o que perder/)
  assert.throws(() => use(0))
  assert.equal(use(0, 1), 'A roubou 1 nível de B: A foi para o 4 e B para o 4')
  t.act({ type: 'player.level', id: t.p().id, delta: 5 })
  assert.throws(() => use(0, 1), /só se ganha matando um monstro/)
})
