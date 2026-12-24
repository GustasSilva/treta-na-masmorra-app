import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { Action, GameState } from '../shared/game.ts'
import type { ClientMessage, ServerMessage, StateMessage } from '../shared/protocol.ts'

export type Result = { ok: boolean; createdId?: string }
type Request = ClientMessage extends infer M ? (M extends ClientMessage ? Omit<M, 'reqId' | 'actor'> : never) : never

/** A última mudança feita na mesa e como ela estava antes. */
export interface GameEvent {
  n: number
  action: Action
  before: GameState
}

export interface Table extends Omit<StateMessage, 'type' | 'ack' | 'action'> {
  online: boolean
  event: GameEvent | null
  act(action: Action): Promise<Result>
  undo(): Promise<void>
  newGame(goal: number, keepPlayers: boolean): Promise<Result>
}

export const TableContext = createContext<Table | null>(null)
export const useTable = () => useContext(TableContext)!

/** Mantém a conexão com o notebook e a refaz sozinha quando o celular acorda. */
export function useGame(code: string, actor: string) {
  const [snap, setSnap] = useState<(StateMessage & { event: GameEvent | null }) | null>(null)
  const [online, setOnline] = useState(false)
  const [notice, setNotice] = useState<{ text: string; bad: boolean; n: number } | null>(null)
  const socket = useRef<WebSocket | null>(null)
  const waiting = useRef(new Map<number, (r: Result) => void>())
  const lastReq = useRef(0)

  const say = useCallback((text: string, bad = false) => setNotice((o) => ({ text, bad, n: (o?.n ?? 0) + 1 })), [])

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 4500)
    return () => clearTimeout(t)
  }, [notice])

  useEffect(() => {
    let stopped = false
    let delay = 500
    let timer: ReturnType<typeof setTimeout>
    const settle = (id: number, r: Result) => {
      waiting.current.get(id)?.(r)
      waiting.current.delete(id)
    }
    const connect = () => {
      clearTimeout(timer)
      const ws = new WebSocket(`ws://${location.host}/ws?k=${encodeURIComponent(code)}`)
      socket.current = ws
      ws.onopen = () => {
        delay = 500
        setOnline(true)
      }
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data) as ServerMessage
        if (m.type === 'error') {
          say(m.message, true)
          settle(m.reqId, { ok: false })
        } else {
          setSnap((old) => ({
            ...m,
            event: m.action && old ? { n: (old.event?.n ?? 0) + 1, action: m.action, before: old.state } : (old?.event ?? null),
          }))
          if (m.ack) settle(m.ack.reqId, { ok: true, createdId: m.ack.createdId })
        }
      }
      ws.onclose = () => {
        if (socket.current !== ws) return
        setOnline(false)
        for (const id of [...waiting.current.keys()]) settle(id, { ok: false })
        if (!stopped) timer = setTimeout(connect, delay)
        delay = Math.min(delay * 2, 5000)
      }
    }
    const wake = () => {
      if (document.visibilityState === 'visible' && socket.current?.readyState === WebSocket.CLOSED) connect()
    }
    connect()
    document.addEventListener('visibilitychange', wake)
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', wake)
      const ws = socket.current
      socket.current = null
      ws?.close()
    }
  }, [code, say])

  const request = useCallback(
    (body: Request) =>
      new Promise<Result>((done) => {
        const ws = socket.current
        if (ws?.readyState !== WebSocket.OPEN) {
          say('Sem conexão com o notebook. Tente de novo quando ela voltar.', true)
          return done({ ok: false })
        }
        const reqId = ++lastReq.current
        waiting.current.set(reqId, done)
        ws.send(JSON.stringify({ ...body, reqId, actor }))
      }),
    [actor, say],
  )

  const table: Table | null = snap && {
    state: snap.state,
    history: snap.history,
    undoable: snap.undoable,
    event: snap.event,
    online,
    act: (action) => request({ type: 'action', action }),
    async undo() {
      const target = snap.undoable
      if (target && (await request({ type: 'undo', eventId: target.id })).ok) say(`Desfeito: ${target.label}`)
    },
    newGame: (goal, keepPlayers) => request({ type: 'new-game', goal, keepPlayers }),
  }
  return { table, notice }
}
