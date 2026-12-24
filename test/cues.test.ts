import assert from 'node:assert/strict'
import test from 'node:test'
import type { Action } from '../shared/game.ts'
import { cues, ending, ENDING_MS } from '../src/cues.ts'
import { find, table } from './table.ts'

type Table = ReturnType<typeof table>
/** Faz a ação e devolve os sons que ela pede. */
const hear = (t: Table, action: Action) => {
  const before = t.state
  t.act(action)
  return cues({ n: 1, action, before }, t.state).map(([cue]) => cue)
}
const fight = (t: Table) => t.act({ type: 'combat.start', playerId: t.p().id, monster: { art: null, name: 'Bicho', level: 3, effect: '', reward: 1, treasures: 1 } })
const bonus = (target: string, value: number): Action => ({ type: 'bonus.add', target, label: '', value })

test('no combate, cada lado que ganha força tem o próprio som', () => {
  const t = table([{}, {}])
  assert.deepEqual(hear(t, { type: 'combat.start', playerId: t.p().id, monster: { art: null, name: 'Bicho', level: 3, effect: '', reward: 1, treasures: 1 } }), ['luta'])
  assert.deepEqual(hear(t, bonus('party', 5)), ['golpe'])
  assert.deepEqual(hear(t, bonus(t.foe().id, 2)), ['ameaca'])
  assert.deepEqual(hear(t, bonus('party', -2)), ['ameaca'])
  assert.deepEqual(hear(t, { type: 'combat.helper', playerId: t.p(1).id }), ['golpe'])
  assert.deepEqual(hear(t, { type: 'monster.add', monster: { ...t.foe() } }), ['aparece'])
  assert.deepEqual(hear(t, { type: 'monster.edit', id: t.foe().id, monster: { ...t.foe(), effect: 'Cheira mal' } }), [])
})

test('vitória, fuga e cancelamento terminam de jeitos diferentes', () => {
  const end = (outcome: 'win' | 'lose' | 'cancel', delta: number) => {
    const t = table([{}, {}])
    fight(t)
    const before = t.state
    const action: Action = { type: 'combat.end', outcome, levels: delta ? [{ playerId: t.p().id, delta }] : [] }
    t.act(action)
    const e = { n: 1, action, before }
    return [ending(e, t.state)?.outcome, cues(e, t.state)]
  }
  assert.deepEqual(end('win', 1), ['win', [['vitoria', 0], ['sobe', ENDING_MS]]])
  assert.deepEqual(end('win', 9), ['win', [['vitoria', 0], ['campeao', ENDING_MS]]])
  assert.deepEqual(end('lose', 0), ['lose', [['fuga', 0]]])
  assert.deepEqual(end('cancel', 0), [undefined, []])
})

test('na fuga, o som diz se escapou, se foi pego ou se morreu', () => {
  const t = table([{}, {}])
  fight(t)
  const roll = (n: number): Action => ({ type: 'flee.roll', playerId: t.p().id, monsterId: t.foe().id, roll: n })
  assert.deepEqual(hear(t, roll(6)), ['escapou'])
  assert.deepEqual(hear(t, roll(1)), ['pegou'])
  assert.deepEqual(hear(t, { type: 'flee.suffer', monsterId: t.foe().id, hit: { playerId: t.p().id, levels: 0, cards: [], death: true } }), ['morte'])
})

test('fora do combate, nível, equipamento, vez e chegada', () => {
  const t = table([{}, {}])
  assert.deepEqual(hear(t, { type: 'player.level', id: t.p().id, delta: 2 }), ['sobe'])
  assert.deepEqual(hear(t, { type: 'player.level', id: t.p().id, delta: -1 }), ['desce'])
  assert.deepEqual(hear(t, { type: 'player.gear', id: t.p().id, delta: 3 }), ['equipa'])
  assert.deepEqual(hear(t, { type: 'player.gear', id: t.p().id, delta: -3 }), [])
  assert.deepEqual(hear(t, { type: 'turn.set', playerId: t.p().id, phase: 'inicio' }), ['vez'])
  assert.deepEqual(hear(t, { type: 'sell', playerId: t.p().id, cards: [], extra: 1000, double: null }), ['moedas', 'sobe'])
  assert.deepEqual(hear(t, { type: 'curse', playerId: t.p().id, card: find('Maldição! Perca 1 Nível').id, hits: [{ playerId: t.p().id, levels: 1, cards: [], death: false }] }), ['maldicao'])
})
