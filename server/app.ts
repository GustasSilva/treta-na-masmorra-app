import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import QRCode from 'qrcode'
import { type WebSocket, WebSocketServer } from 'ws'
import { GameError } from '../shared/game.ts'
import type { ClientMessage, ServerMessage, SessionInfo } from '../shared/protocol.ts'
import { hostAllowed, isLoopback, lanAddresses } from './net.ts'
import type { Store } from './store.ts'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
}

type Middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => void

export function createApp(store: Store, dist: string) {
  const root = resolve(dist)
  let dev: Middleware | null = null

  async function session(port: number): Promise<SessionInfo> {
    const links = await Promise.all(
      lanAddresses().map(async ({ name, address }) => {
        const url = `http://${address}:${port}/c?k=${store.code}`
        return { name, url, qr: await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }) }
      }),
    )
    return { code: store.code, links }
  }

  async function serveFile(path: string, res: ServerResponse) {
    const file = resolve(join(root, path))
    const inside = file.startsWith(root + sep)
    const wanted = inside && extname(file) ? file : join(root, 'index.html')
    try {
      const body = await readFile(wanted)
      const cache = path.startsWith('/assets/')
        ? 'public, max-age=31536000, immutable'
        : path.startsWith('/cards/')
          ? 'public, max-age=604800'
          : 'no-cache'
      res.writeHead(200, {
        'Content-Type': TYPES[extname(wanted)] ?? 'application/octet-stream',
        'Cache-Control': cache,
      })
      res.end(body)
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Arquivo não encontrado.')
    }
  }

  const http = createServer(async (req, res) => {
    if (!hostAllowed(req.headers.host)) return void res.writeHead(403).end()
    const url = new URL(req.url ?? '/', 'http://local')
    if (url.pathname === '/api/session') {
      // O código da mesa só é entregue no próprio notebook; os celulares o recebem pelo QR.
      if (!isLoopback(req.socket.remoteAddress) && url.searchParams.get('k') !== store.code)
        return void res.writeHead(403).end()
      const port = (http.address() as { port: number }).port
      const body = JSON.stringify(await session(port))
      return void res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(body)
    }
    if (dev) return dev(req, res, () => res.writeHead(404).end())
    let path = '/'
    try {
      path = decodeURIComponent(url.pathname)
    } catch {}
    await serveFile(path, res)
  })

  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 })
  const alive = new WeakSet<WebSocket>()

  const send = (ws: WebSocket, m: ServerMessage) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(m))
  const snapshot = () => ({ type: 'state' as const, state: store.state, history: store.history(), undoable: store.undoable() })

  http.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://local')
    if (url.pathname !== '/ws') {
      // Em desenvolvimento, o Vite atende o próprio canal de atualização.
      if (!dev) socket.destroy()
      return
    }
    const host = req.headers.host
    const sameSite = req.headers.origin === `http://${host}`
    if (!hostAllowed(host) || !sameSite || url.searchParams.get('k') !== store.code) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
  })

  wss.on('connection', (ws: WebSocket) => {
    alive.add(ws)
    ws.on('pong', () => alive.add(ws))
    ws.on('error', () => ws.terminate())
    ws.on('message', (raw) => {
      let reqId = 0
      try {
        const m = JSON.parse(String(raw)) as ClientMessage
        if (typeof m !== 'object' || m === null) throw new GameError('Mensagem inválida.')
        reqId = Number(m.reqId) || 0
        const actor = typeof m.actor === 'string' ? m.actor.trim().slice(0, 20) || 'Alguém' : 'Alguém'
        let createdId: string | undefined
        const before = store.state
        if (m.type === 'action') createdId = store.act(m.action ?? {}, actor)
        else if (m.type === 'undo') store.undo(m.eventId)
        else if (m.type === 'new-game') store.newGame(m.goal, m.keepPlayers === true, actor)
        else throw new GameError('Mensagem desconhecida.')
        const s = { ...snapshot(), action: m.type === 'action' && store.state !== before ? m.action : undefined }
        // Quem pediu recebe a confirmação junto do estado, para a tela mudar uma vez só.
        for (const c of wss.clients) send(c, c === ws ? { ...s, ack: { reqId, createdId } } : s)
      } catch (e) {
        if (!(e instanceof GameError) && !(e instanceof SyntaxError)) console.error(e)
        send(ws, { type: 'error', reqId, message: e instanceof GameError ? e.message : 'Não deu para aplicar essa mudança.' })
      }
    })
    send(ws, snapshot())
  })

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.has(ws)) ws.terminate()
      else {
        alive.delete(ws)
        ws.ping()
      }
    }
  }, 20_000)

  return {
    http,
    useDev(m: Middleware) {
      dev = m
    },
    async close() {
      clearInterval(heartbeat)
      for (const ws of wss.clients) ws.terminate()
      http.closeAllConnections()
      await new Promise((r) => http.close(r))
    },
  }
}
