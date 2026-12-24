import { useEffect, useState } from 'react'
import type { SessionInfo } from '../shared/protocol.ts'
import { Modal } from './parts.tsx'

/** O QR code e o endereço para entrar pelo celular. Pequeno, divide a tela com a escadaria. */
export function Invite({ session, small, onOpen, onHide }: { session: SessionInfo; small?: boolean; onOpen?: () => void; onHide?: () => void }) {
  // No celular, o primeiro da lista é o endereço que já funcionou para ele.
  const links = [...session.links].sort((a, b) => Number(b.url.includes(`//${location.host}/`)) - Number(a.url.includes(`//${location.host}/`)))
  const [pick, setPick] = useState(0)
  const link = links[pick]
  if (!link) return <p>O notebook está sem rede. Conecte-o ao mesmo Wi-Fi dos celulares e recarregue a página.</p>
  const image = <img src={`data:image/svg+xml;utf8,${encodeURIComponent(link.qr)}`} alt={`QR code para ${link.url}`} />
  if (small)
    return (
      <div className="invite small">
        <button type="button" onClick={onOpen} aria-label="Ampliar o QR code">
          {image}
        </button>
        <div>
          <p>Aponte a câmera do celular para entrar na partida.</p>
          <button type="button" className="link" onClick={onHide}>
            Esconder QR code
          </button>
        </div>
      </div>
    )
  return (
    <div className="invite">
      {image}
      <div>
        <h2>Aponte a câmera do celular</h2>
        <p>O celular precisa estar na mesma rede do notebook. Sem câmera, digite o endereço:</p>
        <code>{link.url}</code>
        {links.length > 1 && (
          <label className="field">
            Não abriu? Tente outra rede
            <select value={pick} onChange={(e) => setPick(Number(e.target.value))}>
              {links.map((l, i) => (
                <option key={l.url} value={i}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </div>
  )
}

export function InviteDialog({ session, onClose }: { session: SessionInfo; onClose: () => void }) {
  return (
    <Modal title="Entrar pelo celular" onClose={onClose}>
      <Invite session={session} />
    </Modal>
  )
}

/** O mesmo convite, aberto de um celular que já está na mesa. */
export function PhoneInvite({ code, onClose }: { code: string; onClose: () => void }) {
  const [session, setSession] = useState<SessionInfo | null>(null)
  useEffect(() => {
    fetch(`/api/session?k=${encodeURIComponent(code)}`)
      .then(async (r) => r.ok && setSession(await r.json()))
      .catch(() => {})
  }, [code])
  return session && <InviteDialog session={session} onClose={onClose} />
}

export const QrIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z" fill="none" strokeLinejoin="round" />
    <path d="M14 14h3v3h-3zM18 18h3v3h-3zM19 13h2v2h-2zM13 19h2v2h-2z" fill="currentColor" stroke="none" />
  </svg>
)
