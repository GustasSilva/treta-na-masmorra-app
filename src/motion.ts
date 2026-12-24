import type { GameState } from '../shared/game.ts'
import { monsterTotal, totals } from '../shared/game.ts'
import { push } from './cues.ts'

/** Quem pediu menos movimento no sistema vê só o resultado. */
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

const LUNGE = { duration: 460, easing: 'ease-out' } as const

const lunge = (el: Element, way: 1 | -1) =>
  el.animate(
    [
      { translate: '0 0', rotate: '0deg' },
      { translate: `${way * -16}px 0`, rotate: `${way * -7}deg`, offset: 0.25, easing: 'cubic-bezier(0.6, 0, 0.9, 0.5)' },
      { translate: `${way * 58}px -14px`, rotate: `${way * 9}deg`, offset: 0.5, easing: 'ease-out' },
      { translate: '0 0', rotate: '0deg' },
    ],
    LUNGE,
  )

const recoil = (el: Element, way: 1 | -1) =>
  el.animate(
    [
      { translate: '0 0', rotate: '0deg' },
      { translate: `${way * 22}px -6px`, rotate: `${way * 8}deg`, offset: 0.2 },
      { translate: `${way * -8}px 0`, rotate: `${way * -4}deg`, offset: 0.5 },
      { translate: `${way * 4}px 0`, rotate: `${way * 2}deg`, offset: 0.75 },
      { translate: '0 0', rotate: '0deg' },
    ],
    { duration: 420, delay: 220 },
  )

/** Quem ganhou força avança, e o outro lado sente o golpe. */
export function clash(arena: Element, before: GameState, after: GameState) {
  if (still() || !totals(before) || !totals(after)) return
  const side = push(before, after)
  const heroes = [...arena.querySelectorAll('.fighters .standee')]
  const grew = after.combat!.monsters.filter((m) => {
    const old = before.combat!.monsters.find((x) => x.id === m.id)
    return old && monsterTotal(after, m) > monsterTotal(before, old)
  })
  if (side === 'party') {
    heroes.forEach((el) => lunge(el, 1))
    for (const el of arena.querySelectorAll('.foe .standee')) recoil(el, 1)
  } else if (side === 'lair' && grew.length) {
    for (const m of grew) for (const el of arena.querySelectorAll(`[data-monster="${m.id}"] .standee`)) lunge(el, -1)
    heroes.forEach((el) => recoil(el, -1))
  } else if (side === 'lair') heroes.forEach((el) => recoil(el, -1))
}

/** A figura sobe ou cai um degrau de cada vez, do nível antigo até o novo. */
export function climb(stairs: Element, before: GameState, after: GameState) {
  if (still()) return
  const risers = [...stairs.querySelectorAll('.riser')].map((r) => r.getBoundingClientRect())
  after.players.forEach((p) => {
    const from = before.players.find((x) => x.id === p.id)?.level ?? p.level
    const el = stairs.querySelector(`[data-player="${p.id}"] .standee`)
    if (from === p.level || !el) return
    const here = el.getBoundingClientRect()
    const step = Math.sign(p.level - from)
    const path = Array.from({ length: Math.abs(p.level - from) + 1 }, (_, i) => from + i * step).map((level) => {
      const r = risers[Math.min(level, risers.length) - 1]!
      const end = risers[Math.min(p.level, risers.length) - 1]!
      return level === p.level ? { x: 0, y: 0 } : { x: r.left + r.width / 2 - here.left - here.width / 2, y: r.top - end.top }
    })
    const frames = path.flatMap((at, i): Keyframe[] => {
      const next = path[i + 1]
      const stand = { translate: `${at.x}px ${at.y}px`, rotate: '0deg', easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)' }
      if (!next) return [stand]
      const top = Math.min(at.y, next.y) - 46
      return [stand, { translate: `${(at.x + next.x) / 2}px ${top}px`, rotate: `${step * 9}deg`, easing: 'cubic-bezier(0.6, 0, 0.8, 0.3)' }]
    })
    el.animate(frames, { duration: Math.min(1700, 430 * (path.length - 1)), delay: 120, fill: 'backwards' })
  })
}

/** Um pulinho de "sou eu". */
export function hop(el: Element | null) {
  if (!el || still()) return
  el.animate(
    [
      { translate: '0 0', easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)' },
      { translate: '0 -34px', rotate: '-5deg', easing: 'cubic-bezier(0.6, 0, 0.8, 0.3)' },
      { translate: '0 0', easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)' },
      { translate: '0 -12px', rotate: '3deg', easing: 'cubic-bezier(0.6, 0, 0.8, 0.3)' },
      { translate: '0 0' },
    ],
    { duration: 720 },
  )
}
