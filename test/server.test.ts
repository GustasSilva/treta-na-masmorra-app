import assert from 'node:assert/strict'
import { once } from 'node:events'
import { request } from 'node:http'
import { after, before, test } from 'node:test'
import { WebSocket } from 'ws'
import { createApp } from '../server/app.ts'
import { Store } from '../server/store.ts'
import { COLORS } from '../shared/game.ts'
import type { StateMessage } from '../shared/protocol.ts'

const store = new Store(':memory:')
const app = createApp(store, 'dist')
let port = 0

before(async () => {
  app.http.listen(0, '127.0.0.1')
  await once(app.http, 'listening')
  port = (app.http.address() as { port: number }).port
})
after(async () => {
  await app.close()
  store.close()
})

function client(code = store.code, origin = `http://127.0.0.1:${port}`) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?k=${code}`, { origin })
  const inbox: any[] = []
  let wake = () => {}
  ws.on('message', (d) => (inbox.push(JSON.parse(String(d))), wake()))
  const next = async () => {
    while (!inbox.length) await new Promise<void>((r) => (wake = r))
    return inbox.shift()
  }
  return { ws, next, send: (m: unknown) => ws.send(typeof m === 'string' ? m : JSON.stringify(m)) }
}

const status = (path: string, host: string) =>
  new Promise<number>((ok, fail) => {
    request({ host: '127.0.0.1', port, path, headers: { host } }, (r) => (r.resume(), ok(r.statusCode!))).on('error', fail).end()
  })

test('uma mudança feita num celular chega a todos, e só quem pediu recebe a confirmação', async () => {
  const a = client()
  const b = client()
  await a.next()
  await b.next()
  a.send({ type: 'action', reqId: 7, actor: 'Ana', action: { type: 'player.add', name: 'Ana', figure: 'm023', color: COLORS[0], sex: null } })
  const mine: StateMessage = await a.next()
  const theirs: StateMessage = await b.next()
  assert.equal(mine.ack!.reqId, 7)
  assert.equal(mine.ack!.createdId, mine.state.players[0]!.id)
  assert.equal(theirs.ack, undefined)
  assert.equal(theirs.state.players[0]!.name, 'Ana')
  assert.equal(theirs.history[0]!.actor, 'Ana')
  assert.equal(theirs.action!.type, 'player.add')

  // dois toques em desfazer ao mesmo tempo desfazem uma vez só
  const eventId = theirs.undoable!.id
  a.send({ type: 'undo', reqId: 8, actor: 'Ana', eventId })
  const undone = await a.next()
  assert.equal(undone.state.players.length, 0)
  assert.equal(undone.action, undefined)
  b.send({ type: 'undo', reqId: 1, actor: 'Beto', eventId })
  await b.next()
  assert.match((await b.next()).message, /mudou antes|nada para desfazer/)
  a.ws.close()
  b.ws.close()
})

test('mensagem malformada devolve erro e não derruba o servidor', async () => {
  const c = client()
  await c.next()
  for (const m of ['{', 'null', '{"type":"action","reqId":1}', { type: 'nada', reqId: 2 }]) {
    c.send(m)
    assert.equal((await c.next()).type, 'error')
  }
  c.ws.close()
})

test('sem o código da mesa, ou vindo de outro site, a conexão é recusada', async () => {
  for (const c of [client('errado'), client(store.code, 'http://site-qualquer.com')]) {
    const [e] = await once(c.ws, 'error')
    assert.match(String(e), /403/)
  }
  assert.equal(await status('/api/session', 'site-qualquer.com'), 403)
  assert.equal(await status('/api/session', `localhost:${port}`), 200)
})
