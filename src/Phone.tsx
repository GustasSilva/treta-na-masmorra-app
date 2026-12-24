import { useState } from 'react'
import { equipment, flee, type Player, signed, strength, totals } from '../shared/game.ts'
import { about, CatalogDialog, Hand, HandDialog } from './cards.tsx'
import { Combat, verdict } from './Combat.tsx'
import { MonsterPicker, PlayerDialog } from './dialogs.tsx'
import { PhoneInvite, QrIcon } from './invite.tsx'
import type { Sex } from '../shared/rules.ts'
import { FigureField, History, Notice, PlayerChoice, SexField, Standee, Stepper, TextField, UndoButton, useFreeLook } from './parts.tsx'
import { TurnBox, TurnDialog } from './turn.tsx'
import { TableContext, useGame, useTable } from './useGame.ts'

const KEY = 'treta.jogador'

export function Phone({ code }: { code: string }) {
  const [id, setId] = useState(() => localStorage.getItem(KEY))
  const [name, setName] = useState('Celular')
  const { table, notice } = useGame(code, name)
  if (!table) return <main className="alone">Procurando o painel…</main>
  const me = table.state.players.find((p) => p.id === id)
  if (me && me.name !== name) setName(me.name)
  const choose = (next: string | null) => {
    if (next) localStorage.setItem(KEY, next)
    else localStorage.removeItem(KEY)
    setId(next)
  }
  return (
    <TableContext value={table}>
      {me ? <Sheet me={me} code={code} onLeave={() => choose(null)} /> : <WhoAreYou onChoose={choose} />}
      <Notice notice={notice} online={table.online} />
    </TableContext>
  )
}

function WhoAreYou({ onChoose }: { onChoose: (id: string) => void }) {
  const { state, act } = useTable()
  const free = useFreeLook()
  const [name, setName] = useState('')
  const [figure, setFigure] = useState<string | null>(null)
  const [sex, setSex] = useState<Sex | null>(null)
  return (
    <main className="phone join">
      <h1>Quem é você?</h1>
      {state.players.length > 0 && (
        <PlayerChoice legend="Já está na mesa? Toque na sua figura" players={state.players} value={null} onChange={onChoose} />
      )}
      <form
        className="paper"
        onSubmit={async (e) => {
          e.preventDefault()
          const r = await act({ type: 'player.add', name, figure: figure ?? free.figure, color: free.color, sex })
          if (r.createdId) onChoose(r.createdId)
        }}
      >
        <TextField label="Seu nome" value={name} max={16} onChange={setName} />
        <SexField value={sex} onChange={setSex} />
        <FigureField value={figure ?? free.figure} onChange={setFigure} />
        <button type="submit" className="primary large">
          Entrar na partida
        </button>
      </form>
    </main>
  )
}

function Sheet({ me, code, onLeave }: { me: Player; code: string; onLeave: () => void }) {
  const { state, history, act } = useTable()
  const [tab, setTab] = useState<'me' | 'combat' | 'table'>('me')
  const [dialog, setDialog] = useState<'edit' | 'fight' | 'cards' | 'turns' | 'invite' | { sheet: string } | null>(null)
  const t = totals(state)
  const other = dialog && typeof dialog === 'object' ? state.players.find((p) => p.id === dialog.sheet) : null
  const go = (next: typeof tab) => {
    setTab(next)
    window.scrollTo(0, 0)
  }
  const start = state.turn ? (
    <TurnBox me={me.id} onFight={() => go('combat')} />
  ) : (
    <button type="button" className="primary large" onClick={() => setDialog('fight')}>
      Começar combate
    </button>
  )
  return (
    <div className="phone">
      <header className="bar">
        <h1>{me.name}</h1>
        <UndoButton />
      </header>

      {tab === 'me' && (
        <main className="sheet">
          <button type="button" className="latest" onClick={() => go('table')} aria-label="Ver o histórico">
            {history
              .filter((h) => !h.undone)
              .slice(0, 2)
              .map((h) => (
                <span key={h.id}>{h.label}</span>
              ))}
          </button>
          {!state.combat && state.turn && start}
          <div className="hero">
            <Standee player={me} />
            <output>
              <b>{strength(me)}</b>
              <small>Força total</small>
              {flee(me) !== 0 && <small>{signed(flee(me))} para Fugir</small>}
            </output>
          </div>
          <div className="paper controls">
            <Stepper size="big" label="Nível" value={me.level} min={1} max={state.goal} onChange={(delta) => act({ type: 'player.level', id: me.id, delta })} />
            <Stepper
              size="big"
              label="Equipamento"
              value={equipment(me)}
              min={-20}
              max={99}
              format={signed}
              onChange={(delta) => act({ type: 'player.gear', id: me.id, delta })}
            />
          </div>
          {t ? (
            <button type="button" className="primary large" onClick={() => go('combat')}>
              Ver combate: {verdict(t).toLowerCase()}
            </button>
          ) : (
            !state.turn && start
          )}
          <div className="paper">
            <Hand player={me} />
          </div>
          <div className="note">
            <p>{me.note || 'Anote o que você não pode esquecer.'}</p>
            <button type="button" onClick={() => setDialog('edit')}>
              Editar ficha
            </button>
          </div>
        </main>
      )}

      {tab === 'combat' &&
        (state.combat ? (
          <Combat me={me.id} />
        ) : (
          <main className="sheet">
            <p className="calm">Ninguém está lutando agora.</p>
            {start}
          </main>
        ))}

      {tab === 'table' && (
        <main className="sheet">
          <ul className="rank paper">
            {[...state.players]
              .sort((a, b) => b.level - a.level || strength(b) - strength(a))
              .map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => setDialog({ sheet: p.id })} aria-label={`Abrir ficha de ${p.name}`}>
                    <Standee player={p} />
                    <span>
                      <strong>{p.name}</strong>
                      {about(p) && <small>{about(p)}</small>}
                    </span>
                    <output>
                      <b>{p.level}</b>
                      <small>Nível</small>
                    </output>
                    <output>
                      <b>{strength(p)}</b>
                      <small>Força</small>
                    </output>
                  </button>
                </li>
              ))}
          </ul>
          <button type="button" className="primary" onClick={() => setDialog('cards')}>
            Consultar todas as cartas
          </button>
          <section className="paper">
            <h2>Histórico</h2>
            <History />
          </section>
          {!state.combat && state.players.length > 1 && (
            <button type="button" onClick={() => setDialog('turns')}>
              {state.turn ? 'Corrigir a vez' : 'Marcar os turnos'}
            </button>
          )}
          <button type="button" onClick={() => setDialog('invite')}>
            <QrIcon /> Mostrar QR code para mais alguém
          </button>
          <button type="button" onClick={onLeave}>
            Trocar de jogador neste celular
          </button>
        </main>
      )}

      <nav className="tabs">
        <button type="button" aria-pressed={tab === 'me'} onClick={() => go('me')}>
          Eu
        </button>
        <button type="button" aria-pressed={tab === 'combat'} onClick={() => go('combat')}>
          Combate
          {t && <small>{`${t.party} contra ${t.monsters}`}</small>}
        </button>
        <button type="button" aria-pressed={tab === 'table'} onClick={() => go('table')}>
          Mesa
        </button>
      </nav>

      {dialog === 'edit' && <PlayerDialog player={me} onClose={() => setDialog(null)} />}
      {dialog === 'cards' && <CatalogDialog onClose={() => setDialog(null)} />}
      {dialog === 'invite' && <PhoneInvite code={code} onClose={() => setDialog(null)} />}
      {dialog === 'turns' && <TurnDialog onClose={() => setDialog(null)} />}
      {other && <HandDialog player={other} onClose={() => setDialog(null)} />}
      {dialog === 'fight' && (
        <MonsterPicker
          fighter={me.id}
          onClose={() => {
            setDialog(null)
            go('combat')
          }}
        />
      )}
    </div>
  )
}
