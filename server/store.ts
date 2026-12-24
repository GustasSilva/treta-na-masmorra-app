import { randomInt, randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { apply, type Action, GameError, type GameState, newGame, upgrade } from '../shared/game.ts'
import type { HistoryItem } from '../shared/protocol.ts'

type Row = { id: number; at: string; actor: string; label: string; undone: number; state: string }

/** Cada mudança vira uma linha com o estado completo depois dela. Desfazer é voltar uma linha. */
export class Store {
  private db: DatabaseSync
  private gameId = 0
  state: GameState = newGame()
  readonly code: string

  constructor(file: string) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
    this.db = new DatabaseSync(file)
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS games (id INTEGER PRIMARY KEY, started_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        game_id INTEGER NOT NULL REFERENCES games(id),
        at TEXT NOT NULL,
        actor TEXT NOT NULL,
        label TEXT NOT NULL,
        action TEXT,
        state TEXT NOT NULL,
        undone INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS events_game ON events (game_id, undone, id);
    `)
    this.code = this.loadCode()
    const last = this.db.prepare('SELECT id FROM games ORDER BY id DESC LIMIT 1').get() as { id: number } | undefined
    if (last) {
      this.gameId = last.id
      this.state = upgrade(JSON.parse(this.live(1)[0]!.state))
    } else this.startGame(newGame(), 'Painel')
  }

  private loadCode(): string {
    const row = this.db.prepare("SELECT value FROM meta WHERE key = 'code'").get() as { value: string } | undefined
    if (row) return row.value
    const letters = 'abcdefghjkmnpqrstuvwxyz23456789'
    const code = Array.from({ length: 10 }, () => letters[randomInt(letters.length)]).join('')
    this.db.prepare("INSERT INTO meta (key, value) VALUES ('code', ?)").run(code)
    return code
  }

  private live(limit: number): Row[] {
    return this.db
      .prepare('SELECT * FROM events WHERE game_id = ? AND undone = 0 ORDER BY id DESC LIMIT ?')
      .all(this.gameId, limit) as unknown as Row[]
  }

  private record(actor: string, label: string, action: Action | null, state: GameState) {
    this.db
      .prepare('INSERT INTO events (game_id, at, actor, label, action, state) VALUES (?, ?, ?, ?, ?, ?)')
      .run(this.gameId, new Date().toISOString(), actor, label, action && JSON.stringify(action), JSON.stringify(state))
    this.state = state
  }

  private startGame(state: GameState, actor: string) {
    const r = this.db.prepare('INSERT INTO games (started_at) VALUES (?)').run(new Date().toISOString())
    this.gameId = Number(r.lastInsertRowid)
    this.record(actor, 'Partida criada', null, state)
  }

  act(action: Action, actor: string): string | undefined {
    const change = apply(this.state, action, randomUUID)
    if (change) this.record(actor, change.label, action, change.state)
    return change?.createdId
  }

  undo(eventId: number) {
    const [last, before] = this.live(2)
    if (!last || !before) throw new GameError('Não há nada para desfazer.')
    if (last.id !== eventId) throw new GameError('A mesa mudou antes do seu toque. Confira e desfaça de novo se precisar.')
    this.db.prepare('UPDATE events SET undone = 1 WHERE id = ?').run(last.id)
    this.state = upgrade(JSON.parse(before.state))
  }

  newGame(goal: number, keepPlayers: boolean, actor: string) {
    if (!Number.isInteger(goal) || goal < 2 || goal > 30) throw new GameError('O nível da vitória vai de 2 a 30.')
    this.startGame(newGame(goal, keepPlayers ? this.state.players : []), actor)
  }

  history(limit = 80): HistoryItem[] {
    const rows = this.db
      .prepare('SELECT id, at, actor, label, undone FROM events WHERE game_id = ? ORDER BY id DESC LIMIT ?')
      .all(this.gameId, limit) as unknown as Row[]
    return rows.map((r) => ({ id: r.id, at: r.at, actor: r.actor, label: r.label, undone: r.undone === 1 }))
  }

  undoable(): HistoryItem | null {
    const [last, before] = this.live(2)
    return last && before ? { id: last.id, at: last.at, actor: last.actor, label: last.label, undone: false } : null
  }

  close() {
    this.db.close()
  }
}
