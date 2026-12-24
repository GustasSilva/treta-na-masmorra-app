// Os desenhos das cartas são arte da editora e podem não estar em public/cards.
// Sem o arquivo, a imagem vira uma ficha com as iniciais e o nome.
import { FIGURES, findCard } from '../shared/cards.ts'

const safe = (t: string) => t.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`)

/** Quebra o nome em até três linhas que cabem na ficha. */
function wrap(name: string): string[] {
  const lines = ['']
  for (const word of name.split(' ')) {
    const last = lines.at(-1)!
    if (last && last.length + word.length >= 13) lines.push(word)
    else lines[lines.length - 1] = `${last} ${word}`.trim()
  }
  return lines.length > 3 ? [...lines.slice(0, 2), `${lines[2]}…`] : lines
}

function placeholder(name: string) {
  const words = name.replace(/^Maldição! /, '').match(/[\p{L}\d]+/gu) ?? ['?']
  const main = words.filter((w) => w.length > 2)
  const initials = (main.length ? main : words).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('')
  const lines = wrap(name).map((l, i) => `<text x='50' y='${80 + i * 14}' font-size='12.5' font-weight='600'>${safe(l)}</text>`)
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='200' height='240' viewBox='0 0 100 120' font-family='Segoe UI, Roboto, sans-serif' text-anchor='middle' fill='#1a1613'><rect x='2' y='2' width='96' height='116' rx='9' fill='#fbf2d9' stroke='#c98f45' stroke-width='4'/><text x='50' y='56' font-size='44' font-weight='900' fill='#c74a12'>${initials}</text>${lines.join('')}</svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

/** Erro de imagem não sobe pela página, então é ouvido na descida. */
export function replaceMissingDrawings() {
  addEventListener(
    'error',
    ({ target }) => {
      if (!(target instanceof HTMLImageElement)) return
      const id = target.getAttribute('src')?.match(/^\/cards\/(\w+)\.webp$/)?.[1]
      if (!id) return
      const figure = target.closest('.standee, .figures') && FIGURES.find((f) => f.id === id)
      target.src = placeholder(figure ? figure.name : (findCard(id)?.name ?? '?'))
    },
    true,
  )
}
