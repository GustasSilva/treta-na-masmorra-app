import type { Action, GameState } from './game.ts'

export interface HistoryItem {
  id: number
  at: string
  actor: string
  label: string
  undone: boolean
}

export type ClientMessage =
  | { type: 'action'; reqId: number; actor: string; action: Action }
  /** eventId é o que a pessoa viu na tela: se outro celular já desfez, nada acontece. */
  | { type: 'undo'; reqId: number; actor: string; eventId: number }
  | { type: 'new-game'; reqId: number; actor: string; goal: number; keepPlayers: boolean }

export interface StateMessage {
  type: 'state'
  state: GameState
  history: HistoryItem[]
  /** Último evento que ainda pode ser desfeito. */
  undoable: HistoryItem | null
  /** O que acabou de mudar a mesa, para a tela reagir. Não vem ao conectar nem ao desfazer. */
  action?: Action
  ack?: { reqId: number; createdId?: string }
}

export type ServerMessage = StateMessage | { type: 'error'; reqId: number; message: string }

export interface SessionInfo {
  code: string
  links: { name: string; url: string; qr: string }[]
}
