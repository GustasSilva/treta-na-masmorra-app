import { join } from 'node:path'
import { createApp } from './app.ts'
import { lanAddresses } from './net.ts'
import { Store } from './store.ts'

const root = join(import.meta.dirname, '..')
const port = Number(process.env.PORT ?? 4777)
const store = new Store(process.env.TRETA_DB ?? join(root, 'data', 'treta.db'))
const app = createApp(store, join(root, 'dist'))

if (process.argv.includes('--dev')) {
  const { createServer } = await import('vite')
  const vite = await createServer({ root, server: { middlewareMode: true, hmr: { server: app.http } } })
  app.useDev(vite.middlewares)
}

app.http.on('error', (e: NodeJS.ErrnoException) => {
  if (e.code !== 'EADDRINUSE') throw e
  console.error(`A porta ${port} já está em uso. Feche o outro painel ou rode com outra porta: PORT=4778 npm start`)
  process.exit(1)
})

app.http.listen(port, '0.0.0.0', () => {
  console.log(`\nPainel:    http://localhost:${port}`)
  for (const a of lanAddresses()) console.log(`Celulares: http://${a.address}:${port}/c?k=${store.code}  (${a.name})`)
  console.log('\nCtrl+C encerra. A partida fica salva.\n')
})

for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, async () => {
    await app.close()
    store.close()
    process.exit(0)
  })
