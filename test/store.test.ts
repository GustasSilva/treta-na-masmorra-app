import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { Store } from '../server/store.ts'
import { COLORS } from '../shared/game.ts'

test('desfaz em ordem, ignora toque repetido e mantém o histórico', () => {
  const s = new Store(':memory:')
  const ana = s.act({ type: 'player.add', name: 'Ana', figure: 'm023', color: COLORS[0], sex: null }, 'Ana')!
  s.act({ type: 'player.level', id: ana, delta: 2 }, 'Ana')
  s.act({ type: 'player.level', id: ana, delta: 1 }, 'Ana')
  const last = s.undoable()!.id
  s.undo(last)
  assert.equal(s.state.players[0]!.level, 3)
  assert.throws(() => s.undo(last), /mudou antes/)
  assert.equal(s.state.players[0]!.level, 3)
  s.act({ type: 'player.gear', id: ana, delta: 5 }, 'Ana')
  s.undo(s.undoable()!.id)
  s.undo(s.undoable()!.id)
  assert.equal(s.state.players[0]!.level, 1)
  assert.deepEqual(s.history().map((h) => h.undone), [true, true, true, false, false])
  s.undo(s.undoable()!.id)
  assert.equal(s.undoable(), null)
  assert.throws(() => s.undo(1), /nada para desfazer/)
  s.close()
})

test('a partida e o código continuam depois de reiniciar', () => {
  const dir = mkdtempSync(join(tmpdir(), 'treta-'))
  const file = join(dir, 'sub', 'treta.db')
  try {
    const a = new Store(file)
    const id = a.act({ type: 'player.add', name: 'Ana', figure: 'm023', color: COLORS[0], sex: null }, 'Ana')!
    a.act({ type: 'player.level', id, delta: 3 }, 'Ana')
    a.act({ type: 'player.level', id, delta: 1 }, 'Ana')
    a.undo(a.undoable()!.id)
    const code = a.code
    a.close()
    const b = new Store(file)
    assert.equal(b.code, code)
    assert.equal(b.state.players[0]!.level, 4)
    b.newGame(12, true, 'Painel')
    assert.deepEqual([b.state.goal, b.state.players[0]!.level, b.state.players[0]!.id], [12, 1, id])
    assert.equal(b.undoable(), null)
    b.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
