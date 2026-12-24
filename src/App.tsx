import { useEffect, useState } from 'react'
import { FIGURES, MONSTERS } from '../shared/cards.ts'
import type { SessionInfo } from '../shared/protocol.ts'
import { Panel } from './Panel.tsx'
import { Phone } from './Phone.tsx'

const query = new URLSearchParams(location.search).get('k')

export function App() {
  // Baixa os desenhos logo na entrada, para a lista de monstros abrir pronta.
  useEffect(() => {
    for (const c of [...FIGURES, ...MONSTERS]) new Image().src = `/cards/${c.id}.webp`
  }, [])
  return location.pathname.startsWith('/c') ? query ? <Phone code={query} /> : <NeedsCode /> : <PanelGate />
}

function PanelGate() {
  const [session, setSession] = useState<SessionInfo | 'denied' | null>(null)
  useEffect(() => {
    fetch(`/api/session${query ? `?k=${encodeURIComponent(query)}` : ''}`)
      .then(async (r) => setSession(r.ok ? await r.json() : 'denied'))
      .catch(() => setSession('denied'))
  }, [])
  if (session === 'denied') return <NeedsCode />
  return session && <Panel session={session} />
}

function NeedsCode() {
  return (
    <main className="alone">
      <h1>Falta o código da mesa</h1>
      <p>Escaneie o QR code que aparece no notebook. Ele abre esta página já ligada à partida.</p>
    </main>
  )
}
