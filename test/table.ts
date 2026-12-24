// Monta mesas de teste com cartas de verdade, pelo nome.
import assert from 'node:assert/strict'
import { CARDS, MONSTERS } from '../shared/cards.ts'
import { type Action, apply, COLORS, type GameState, newGame } from '../shared/game.ts'
import type { Sex, Use } from '../shared/rules.ts'

let n = 0
const id = () => `id${++n}`
export const find = (name: string, skip = 0) => {
  const c = CARDS.filter((x) => x.name.startsWith(name))[skip]
  assert.ok(c, name)
  return c
}

/** Mesa em que cada pessoa já tem suas cartas. Prefixo "+" força o uso, "-" só carrega. */
export function table(players: { cards?: string[]; sex?: Sex; level?: number }[]) {
  let state: GameState = newGame()
  const act = (a: Action) => {
    const r = apply(state, a, id)
    if (r) state = r.state
    return r?.label ?? ''
  }
  const used = new Set<string>()
  players.forEach((p, i) => {
    act({ type: 'player.add', name: 'ABCD'[i]!, figure: 'b081', color: COLORS[i]!, sex: p.sex ?? null })
    const me = state.players[i]!.id
    for (const raw of p.cards ?? []) {
      const use: Use = raw[0] === '+' ? 'forced' : raw[0] === '-' ? 'off' : 'auto'
      const name = raw.replace(/^[+-]/, '')
      const c = CARDS.find((x) => x.name.startsWith(name) && !used.has(x.id))
      assert.ok(c, name)
      used.add(c.id)
      act({ type: 'card.play', playerId: me, card: c.id, use })
    }
    if (p.level) act({ type: 'player.level', id: me, delta: p.level - 1 })
  })
  const fight = (...names: string[]) => {
    names.forEach((name, i) => {
      const c = MONSTERS.find((m) => m.name.startsWith(name))
      assert.ok(c, name)
      const monster = { art: c.id, name: c.name, level: c.level, reward: c.reward, treasures: c.treasures, effect: c.text }
      act(i ? { type: 'monster.add', monster } : { type: 'combat.start', playerId: state.players[0]!.id, monster })
    })
  }
  const help = () => act({ type: 'combat.helper', playerId: state.players[1]!.id })
  return { act, fight, help, get state() { return state }, p: (i = 0) => state.players[i]!, foe: (i = 0) => state.combat!.monsters[i]! }
}
