import { useCallback, useEffect, useRef, useState } from 'react'
import type { GameState } from '../shared/game.ts'
import { type Cue, cues } from './cues.ts'
import type { GameEvent } from './useGame.ts'

/* Os efeitos são feitos na hora, com osciladores e ruído: o app não traz nenhum arquivo de áudio. */

export interface Out {
  ctx: BaseAudioContext
  to: AudioNode
  /** Quando o efeito começa, no relógio do contexto. */
  t: number
}

const HUSH = 0.0001

/** Sobe em `attack`, segura por `hold` da duração e some. Sem segurar, soa como batida. */
function envelope({ ctx, to }: Out, t: number, dur: number, gain: number, attack: number, hold: number) {
  const g = ctx.createGain()
  g.gain.setValueAtTime(HUSH, t)
  g.gain.exponentialRampToValueAtTime(gain, t + attack)
  g.gain.setValueAtTime(gain, t + Math.max(attack, dur * hold))
  g.gain.exponentialRampToValueAtTime(HUSH, t + dur)
  g.connect(to)
  return g
}

type Tone = { to?: number; type?: OscillatorType; gain?: number; attack?: number; hold?: number; dull?: number }

function tone(o: Out, at: number, freq: number, dur: number, { to, type = 'triangle', gain = 0.3, attack = 0.006, hold = 0, dull }: Tone = {}) {
  const t = o.t + at
  const osc = o.ctx.createOscillator()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t)
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur)
  let end: AudioNode = osc
  if (dull) {
    const soft = o.ctx.createBiquadFilter()
    soft.type = 'lowpass'
    soft.frequency.value = dull
    end = osc.connect(soft)
  }
  end.connect(envelope(o, t, dur, gain, attack, hold))
  osc.start(t)
  osc.stop(t + dur + 0.02)
}

const noises = new WeakMap<BaseAudioContext, AudioBuffer>()
function noise(ctx: BaseAudioContext) {
  let b = noises.get(ctx)
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const d = b.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    noises.set(ctx, b)
  }
  return b
}

type Hiss = { to?: number; type?: BiquadFilterType; q?: number; gain?: number; attack?: number; hold?: number }

function hiss(o: Out, at: number, freq: number, dur: number, { to, type = 'bandpass', q = 1, gain = 0.3, attack = 0.004, hold = 0 }: Hiss = {}) {
  const t = o.t + at
  const src = o.ctx.createBufferSource()
  src.buffer = noise(o.ctx)
  src.loop = true
  const f = o.ctx.createBiquadFilter()
  f.type = type
  f.Q.value = q
  f.frequency.setValueAtTime(freq, t)
  if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur)
  src.connect(f).connect(envelope(o, t, dur, gain, attack, hold))
  src.start(t, Math.random() * 0.5)
  src.stop(t + dur + 0.02)
}

const drum = (o: Out, at: number, gain = 0.7) => {
  tone(o, at, 130, 0.34, { to: 46, type: 'sine', gain })
  hiss(o, at, 500, 0.09, { type: 'lowpass', gain: gain * 0.5 })
}
/** Metal batendo: parciais que não formam acorde. */
const metal = (o: Out, at: number, gain = 0.14, dur = 0.4, base = 1) => {
  hiss(o, at, 5200, 0.05, { type: 'highpass', gain: gain * 1.8 })
  for (const [i, f] of [1870, 2790, 3960, 5410].entries()) tone(o, at, f * base, dur / (1 + i * 0.35), { type: 'sine', gain: gain / (1 + i * 0.5) })
}
const horn = (o: Out, at: number, freq: number, dur: number, gain = 0.16) => {
  tone(o, at, freq, dur, { type: 'sawtooth', gain, attack: 0.02, hold: 0.55, dull: 1900 })
  tone(o, at, freq * 1.004, dur, { type: 'square', gain: gain * 0.45, attack: 0.02, hold: 0.55, dull: 1300 })
}
/** Acorde de suspense. Fica acima de 140 Hz: mais grave que isso, a caixa do notebook só zumbe. */
const dread = (o: Out, at: number, dur: number, gain = 0.15) => {
  for (const f of [146.8, 207.7, 293.7]) horn(o, at, f, dur, gain)
}
const coins = (o: Out, at: number, n: number) => {
  for (let i = 0; i < n; i++) {
    const f = 2300 + ((i * 7) % 5) * 340
    tone(o, at + i * 0.075, f, 0.2, { type: 'sine', gain: 0.13 })
    tone(o, at + i * 0.075, f * 1.52, 0.13, { type: 'sine', gain: 0.07 })
  }
}
const knock = (o: Out, at: number) => {
  tone(o, at, 330, 0.1, { to: 190, type: 'sine', gain: 0.6 })
  hiss(o, at, 900, 0.045, { q: 1.5, gain: 0.45 })
}

const C5 = 523.25
const E5 = 659.25
const G5 = 783.99
const C6 = 1046.5

export const SOUNDS: Record<Cue, (o: Out) => void> = {
  luta(o) {
    // Tan, tan, TAAAN.
    for (const at of [0, 0.2]) {
      drum(o, at, 0.5)
      horn(o, at, 220, 0.15, 0.2)
    }
    drum(o, 0.42)
    dread(o, 0.42, 1.1)
  },
  golpe(o) {
    hiss(o, 0, 900, 0.14, { to: 4200, q: 1.2, gain: 0.2, attack: 0.05 })
    metal(o, 0.13)
  },
  aparece(o) {
    drum(o, 0, 0.5)
    horn(o, 0, 220, 0.15, 0.2)
    drum(o, 0.2)
    dread(o, 0.2, 0.8)
  },
  ameaca(o) {
    drum(o, 0, 0.6)
    dread(o, 0, 0.34, 0.12)
  },
  vitoria(o) {
    for (const [at, f, d] of [[0, G5 / 2, 0.13], [0.14, G5 / 2, 0.13], [0.28, G5 / 2, 0.13], [0.42, C5, 0.34], [0.78, G5 / 2, 0.16], [0.96, C5, 0.62]] as const) horn(o, at, f, d)
    horn(o, 0.96, E5, 0.62, 0.1)
    drum(o, 0.96, 0.4)
    coins(o, 1.05, 6)
  },
  fuga(o) {
    // Passos cada vez mais rápidos, indo embora.
    let at = 0
    for (let i = 0; i < 9; i++) {
      hiss(o, at, i % 2 ? 620 : 480, 0.06, { q: 2, gain: 1.3 * (1 - i * 0.08) })
      at += 0.17 - i * 0.009
    }
    tone(o, 0.35, 1250, 0.95, { to: 380, type: 'sine', gain: 0.17, attack: 0.1, hold: 0.6 })
  },
  escapou(o) {
    tone(o, 0, 420, 0.32, { to: 1500, type: 'sine', gain: 0.24, attack: 0.03, hold: 0.5 })
    hiss(o, 0.05, 900, 0.3, { to: 3600, gain: 0.1, attack: 0.1 })
  },
  pegou(o) {
    tone(o, 0, 1100, 0.32, { to: 240, type: 'sine', gain: 0.22, attack: 0.02, hold: 0.7 })
    drum(o, 0.31, 0.7)
    tone(o, 0.31, 210, 0.16, { to: 120, type: 'square', gain: 0.12, dull: 700 })
  },
  morte(o) {
    for (const at of [0, 0.95]) for (const [f, g] of [[98, 0.4], [196, 0.18], [233, 0.16], [294, 0.1], [466, 0.05]] as const) tone(o, at, f, 1.5, { type: 'sine', gain: g })
  },
  maldicao(o) {
    for (const f of [311, 440]) tone(o, 0, f, 0.95, { to: f * 0.68, type: 'sawtooth', gain: 0.17, attack: 0.08, hold: 0.5, dull: 1500 })
    for (let i = 0; i < 6; i++) hiss(o, i * 0.14, 1800 - i * 190, 0.12, { q: 6, gain: 0.45 })
  },
  sobe(o) {
    for (const [i, f] of [C5, E5, G5, C6].entries()) horn(o, i * 0.095, f, i === 3 ? 0.42 : 0.12, 0.13)
  },
  desce(o) {
    for (const [i, f] of [392, 349, 294].entries()) tone(o, i * 0.17, f, i === 2 ? 0.42 : 0.16, { to: f * 0.88, type: 'sawtooth', gain: 0.24, attack: 0.02, hold: 0.55, dull: 1100 })
  },
  moedas(o) {
    coins(o, 0, 5)
  },
  equipa(o) {
    knock(o, 0)
    metal(o, 0.07, 0.08, 0.25, 0.8)
  },
  vez(o) {
    knock(o, 0)
    knock(o, 0.17)
  },
  entrou(o) {
    // Porta abrindo e um cumprimento.
    knock(o, 0)
    tone(o, 0.12, C5, 0.13, { gain: 0.24 })
    tone(o, 0.24, G5, 0.26, { gain: 0.24 })
  },
  campeao(o) {
    for (const [at, f, d] of [[0, C5, 0.16], [0.17, C5, 0.16], [0.34, C5, 0.16], [0.51, E5, 0.32], [0.85, C5, 0.16], [1.02, E5, 0.16], [1.19, G5, 0.95]] as const) horn(o, at, f, d)
    horn(o, 1.19, C6, 0.95, 0.09)
    horn(o, 1.19, E5, 0.95, 0.09)
    for (const at of [0, 0.51, 1.19, 1.36, 1.53]) drum(o, at, 0.4)
    coins(o, 1.4, 9)
  },
}

/** Volume geral, com um limitador para dois sons juntos não estourarem. */
export function mixer(ctx: BaseAudioContext): AudioNode {
  const gain = ctx.createGain()
  gain.gain.value = 0.85
  const limit = ctx.createDynamicsCompressor()
  limit.threshold.value = -12
  limit.ratio.value = 12
  limit.attack.value = 0.002
  limit.release.value = 0.12
  gain.connect(limit).connect(ctx.destination)
  return gain
}

const KEY = 'treta.som'

/** Som só no painel, que é a tela da mesa. O navegador só libera áudio depois do primeiro clique na página. */
export function useSound(event: GameEvent | null, state: GameState | undefined) {
  const [on, setOn] = useState(() => localStorage.getItem(KEY) !== 'nao')
  const [ready, setReady] = useState(false)
  const audio = useRef<{ ctx: AudioContext; to: AudioNode } | null>(null)
  const heard = useRef(event?.n ?? 0)

  useEffect(() => {
    const unlock = () => {
      if (!audio.current) {
        const ctx = new AudioContext()
        audio.current = { ctx, to: mixer(ctx) }
      }
      const { ctx } = audio.current
      void ctx.resume().then(() => setReady(ctx.state === 'running'))
    }
    document.addEventListener('click', unlock, true)
    document.addEventListener('keydown', unlock, true)
    return () => {
      document.removeEventListener('click', unlock, true)
      document.removeEventListener('keydown', unlock, true)
      void audio.current?.ctx.close()
      audio.current = null
    }
  }, [])

  const play = useCallback((cue: Cue, wait = 0) => {
    const a = audio.current
    if (a?.ctx.state === 'running') SOUNDS[cue]({ ...a, t: a.ctx.currentTime + 0.02 + wait / 1000 })
  }, [])

  useEffect(() => {
    if (!event || !state || event.n === heard.current) return
    heard.current = event.n
    if (on) for (const [cue, wait] of cues(event, state)) play(cue, wait)
  }, [event, state, on, play])

  const toggle = () => {
    // Ligado, mas ainda mudo por falta do primeiro clique: este clique só libera o som.
    const next = !(on && ready)
    setOn(next)
    localStorage.setItem(KEY, next ? 'sim' : 'nao')
    if (next) setTimeout(() => play('vez'), 60)
  }
  return { audible: on && ready, toggle }
}
