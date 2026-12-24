// De quem é a vez e em que parte do turno: abrir uma Porta, Procurar Encrenca
// ou Saquear a Sala, e Caridade. Marcar os turnos é opcional.
import type { GameState, Player } from './game.ts'
import { list, readSheet } from './rules.ts'

/** porta: abriu e não era monstro. saque: o combate foi passado adiante, então ainda dá para Saquear a Sala. */
export type Phase = 'inicio' | 'porta' | 'combate' | 'saque' | 'caridade'

export interface Turn {
  playerId: string
  phase: Phase
  /** O que comprar antes de seguir. */
  due: string
  /** Tesouros ganhos no combate que acabou. */
  treasures: number
  /** Halfling já vendeu um item pelo dobro. */
  doubled: boolean
  /** Itens recebidos em troca neste turno: só dá para vendê-los no próximo. */
  traded: string[]
}

export const PHASES: Record<Phase, string> = {
  inicio: 'Abrir uma Porta',
  porta: 'Procurar Encrenca ou Saquear a Sala',
  combate: 'Combate',
  saque: 'Saquear a Sala',
  caridade: 'Caridade',
}

export const newTurn = (playerId: string, phase: Phase = 'inicio'): Turn => ({ playerId, phase, due: '', treasures: 0, doubled: false, traded: [] })

/** Quem está sentado à esquerda de quem joga agora. */
export function nextPlayer(state: GameState): Player {
  const i = state.players.findIndex((p) => p.id === state.turn?.playerId)
  return state.players[(i + 1) % state.players.length]!
}

/** Quem morreu fica fora do jogo até a próxima pessoa começar a jogar. */
export const alive = (p: Player) => p.died !== 'agora'

export const handLimit = (p: Player) => Math.max(5, ...readSheet(p).lines.map((l) => (l.counts ? l.card.handLimit : 0)))

/** O que fazer com as cartas que passam do limite da mão. */
export function charity(state: GameState, p: Player): string {
  if (!alive(p)) return `${p.name} morreu e está sem cartas. Volta a jogar assim que a vez passar.`
  const others = state.players.filter((x) => x !== p && alive(x))
  const lowest = Math.min(...others.map((x) => x.level))
  const most = `Com mais de ${handLimit(p)} cartas na mão, ${p.name}`
  if (p.level <= lowest) return `${most} põe em jogo ou descarta o que sobra, por estar no menor nível.`
  const poor = others.filter((x) => x.level === lowest)
  return `${most} põe em jogo o que sobra ou ${poor.length > 1 ? 'divide entre' : 'dá para'} ${list(poor.map((x) => x.name))} (nível ${lowest}).`
}
