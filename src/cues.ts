import { type Combat, equipment, type GameState, totals } from '../shared/game.ts'
import type { GameEvent } from './useGame.ts'

export type Cue =
  | 'luta'
  | 'golpe'
  | 'aparece'
  | 'ameaca'
  | 'vitoria'
  | 'fuga'
  | 'escapou'
  | 'pegou'
  | 'morte'
  | 'maldicao'
  | 'sobe'
  | 'desce'
  | 'moedas'
  | 'equipa'
  | 'vez'
  | 'entrou'
  | 'campeao'

/** Quanto dura a cena que fecha o combate antes de a escadaria voltar. */
export const ENDING_MS = 1700

/** Como o combate acabou de terminar. Nulo se ele continua ou se foi cancelado. */
export function ending(e: GameEvent | null, after: GameState): { combat: Combat; outcome: 'win' | 'lose' } | null {
  const combat = e?.before.combat
  if (!e || !combat || after.combat) return null
  const outcome = e.action.type === 'combat.end' ? e.action.outcome : 'win'
  return outcome === 'cancel' ? null : { combat, outcome }
}

/** De que lado veio a mudança de força: 'party' avança, 'lair' avança, ou ninguém. */
export function push(before: GameState, after: GameState): 'party' | 'lair' | null {
  const b = totals(before)
  const a = totals(after)
  if (!a || !b || a.party - b.party === a.monsters - b.monsters) return null
  return a.party - b.party > a.monsters - b.monsters ? 'party' : 'lair'
}

/** O som que conta melhor o que aconteceu, e quanto esperar por ele. Uma mudança toca no máximo dois. */
export function cues(e: GameEvent, after: GameState): [Cue, number][] {
  const { before, action } = e
  const old = (id: string) => before.players.find((p) => p.id === id)
  const moved = after.players.map((p) => p.level - (old(p.id)?.level ?? p.level))
  const up = moved.some((n) => n > 0)
  const down = moved.some((n) => n < 0)
  const died = after.players.some((p) => p.died && !old(p.id)?.died)
  const end = ending(e, after)

  if (after.players.some((p) => p.level >= after.goal && (old(p.id)?.level ?? 0) < after.goal))
    return end ? [['vitoria', 0], ['campeao', ENDING_MS]] : [['campeao', 0]]
  if (end?.outcome === 'win') return up ? [['vitoria', 0], ['sobe', ENDING_MS]] : [['vitoria', 0]]
  if (end) return [['fuga', 0]]
  if (died || (action.type === 'flee.suffer' && action.hit.death)) return [['morte', 0]]
  if (!before.combat && after.combat) return [['luta', 0]]
  switch (action.type) {
    case 'curse':
      return [['maldicao', 0]]
    case 'player.add':
      return [['entrou', 0]]
    case 'flee.roll':
      return [[after.combat?.flee[`${action.monsterId}:${action.playerId}`]?.escaped === false ? 'pegou' : 'escapou', 0]]
    case 'flee.suffer':
      return [['pegou', 0]]
  }
  if (after.combat && before.combat) {
    if (after.combat.monsters.length > before.combat.monsters.length) return [['aparece', 0]]
    const side = push(before, after)
    if (side) return [[side === 'party' ? 'golpe' : 'ameaca', 0]]
  }
  if (up && down) return [['desce', 0], ['sobe', 350]]
  if (up) return action.type === 'sell' ? [['moedas', 0], ['sobe', 350]] : [['sobe', 0]]
  if (down) return [['desce', 0]]
  if (after.turn && after.turn.playerId !== before.turn?.playerId) return [['vez', 0]]
  if (after.players.some((p) => old(p.id) && equipment(p) > equipment(old(p.id)!))) return [['equipa', 0]]
  return []
}
