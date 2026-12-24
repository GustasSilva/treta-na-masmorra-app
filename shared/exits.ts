// Jeitos de tirar um monstro do combate sem vencê-lo na força, e o que fica para comprar depois.
// Nada é ganho antes de todos os monstros saírem; quem foge dos que restam perde o que tinha juntado.
import { type Card, CARDS, findCard, type Way } from './cards.ts'
import { type GameState, loot, type Monster, monsterLoot, type Player, treasuresText } from './game.ts'
import { itemsOf } from './losses.ts'
import { fightersOf, list, readSheet } from './rules.ts'
import { alive } from './turn.ts'

/** Um monstro que saiu e o que deixou para quem lutava. */
export interface Gone {
  name: string
  playerId: string
  treasures: number
  /** Tesouros para cada pessoa da mesa. */
  each: number
  levels: number
  kills: number
}

export interface Exit {
  key: string
  label: string
  note: string
  card: Card | null
  /** Tira todos os monstros de uma vez. */
  all: boolean
  treasures: number
  each: number
  kills: boolean
  /** Cartas da mesa que servem de pagamento. null: não custa carta. */
  pay: Card[] | null
  gear: number
  /** Por que não vale agora. */
  blocked: string
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

/** Quem está com a Maldição Ouro de Tolo não recebe Tesouro neste combate. */
export const noLoot = (p: Player) => readSheet(p).lines.some((l) => l.card.kind === 'maldicao' && l.card.extraTreasures === 'none')

export const running = (state: GameState) => Object.keys(state.combat?.flee ?? {}).length > 0

/** Tudo que pode tirar este monstro: quem está lutando, uma carta ou uma decisão da mesa. */
export function exits(state: GameState, m: Monster): Exit[] {
  const c = state.combat
  if (!c) return []
  const team = fightersOf(state, c).map((p) => ({ p, sheet: readSheet(p) }))
  const printed = findCard(m.art)
  const single = monsterLoot(state, m)
  const build = (key: string, way: Way, card: Card | null, who?: Player): Exit => {
    const kept = { todos: true, nenhum: false, se_unico: c.monsters.length === 1, se_sobrar_outro: c.monsters.length > 1 }
    const whole = typeof way.tesouros === 'string' && kept[way.tesouros]
    const { own, each } = way.combate_inteiro ? loot(state) : single
    const clash = c.bonuses.map((b) => findCard(b.card)?.name).filter((n) => n && way.nao_com?.includes(n))
    const pay = way.paga_ouro || way.paga_carta ? team.flatMap(({ p }) => itemsOf(p)) : null
    return {
      key,
      label: way.nome?.replace('{quem}', who?.name ?? '') ?? card!.name,
      note: way.nota ?? '',
      card,
      all: way.combate_inteiro ?? false,
      treasures: typeof way.tesouros === 'number' ? way.tesouros : whole ? own : 0,
      each: whole ? each : 0,
      kills: way.mata ?? false,
      pay: pay?.filter((x) => (way.paga_carta ? x.name === way.paga_carta : (x.gold ?? 0) >= way.paga_ouro!)) ?? null,
      gear: way.ganha ?? 0,
      blocked: running(state) && !way.mesmo_fugindo ? 'Só valia antes de começar a Fugir.' : clash.length ? `Não vale com ${clash[0]} no combate.` : '',
    }
  }
  const fits = (way: Way) => !way.contra || way.contra.includes(printed?.name ?? '')

  const found: Exit[] = []
  const way = printed?.way
  if (way && !(way.exceto && team.some(({ sheet }) => sheet.hated.has(way.exceto!)))) {
    const open = !way.quem && !way.usando && !way.mudou_sexo
    const who = team.find(
      ({ p, sheet }) =>
        open ||
        way.quem?.some((x) => sheet.traits.has(x)) ||
        (way.mudou_sexo && p.changedSex) ||
        sheet.lines.some((l) => l.counts && l.card.name === way.usando),
    )
    if (who) found.push(build('monstro', way, null, who.p))
  }
  for (const { p, sheet } of team)
    for (const { card, counts } of sheet.lines)
      if (counts && card.way && (card.kind === 'classe' || card.kind === 'maldicao') && fits(card.way)) found.push(build(`${p.id}:${card.id}`, card.way, null, p))
  for (const card of CARDS)
    if (card.way && ['uso_unico', 'especial', 'ampliador'].includes(card.kind) && fits(card.way) && !c.bonuses.some((b) => b.card === card.id))
      found.push(build(card.id, card.way, card))
  const table = { note: '', card: null, all: false, kills: false, pay: null, gear: 0, blocked: '' }
  return [
    ...found,
    { ...table, key: 'com-tesouro', label: 'Foi embora e deixou o Tesouro', treasures: single.own, each: single.each },
    { ...table, key: 'sem-tesouro', label: 'Foi embora sem deixar nada', treasures: 0, each: 0 },
  ]
}

/** O que cada um compra quando o combate acaba. */
export function prize(state: GameState, won: boolean): { treasures: number; text: string } {
  const c = state.combat
  const team = c ? fightersOf(state, c) : []
  const [fighter, helper] = team
  if (!c || !fighter) return { treasures: 0, text: '' }
  const mine = won ? c.out.filter((g) => g.playerId === c.playerId) : []
  // Quem passou o combate adiante recebe o que já tinha vencido, mesmo se o outro fugir.
  const before = c.out.filter((g) => g.playerId !== c.playerId)
  const now = won ? loot(state) : { own: 0, each: 0 }
  const cursed = team.filter(noLoot)
  const own = now.own + sum(mine.map((g) => g.treasures))
  const each = now.each + sum([...mine, ...before].map((g) => g.each))
  const lines: string[] = []
  for (const p of state.players) {
    const n = sum(before.filter((g) => g.playerId === p.id).map((g) => g.treasures))
    if (n && alive(p)) lines.push(`${p.name} compra ${treasuresText(n)} pelo que já tinha vencido`)
  }
  const nobody = own > 0 && cursed.length === team.length
  if (own && !nobody)
    lines.push(helper ? `${fighter.name} e ${helper.name} dividem ${treasuresText(own)}, abertos, como combinaram` : `${fighter.name} compra ${treasuresText(own)}, sem mostrar`)
  if (each) {
    const out = state.players.filter((p) => !alive(p) || cursed.includes(p))
    lines.push(`Cada pessoa da mesa compra ${treasuresText(each)}${out.length ? `, menos ${list(out.map((p) => p.name))}` : ''}, na ordem que ${fighter.name} escolher`)
  }
  if ((own || each) && cursed.length) lines.push(`${list(cursed.map((p) => p.name))} ${cursed.length > 1 ? 'não recebem' : 'não recebe'} Tesouro neste combate, pela Maldição Ouro de Tolo`)
  return { treasures: (nobody ? 0 : own) + each, text: lines.map((l) => `${l}.`).join(' ') }
}
