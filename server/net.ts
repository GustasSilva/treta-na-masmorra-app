import { hostname, networkInterfaces } from 'node:os'

const VIRTUAL = /vethernet|virtualbox|vmware|docker|wsl|hyper-v|tailscale|zerotier|hamachi|vpn|bluetooth/i

/** Endereços do notebook na rede local, com as placas virtuais por último. */
export function lanAddresses(): { name: string; address: string }[] {
  return Object.entries(networkInterfaces())
    .flatMap(([name, list]) => (list ?? []).map((a) => ({ name, ...a })))
    .filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
    .map(({ name, address }) => ({ name, address }))
    .sort((a, b) => Number(VIRTUAL.test(a.name)) - Number(VIRTUAL.test(b.name)))
}

export const isLoopback = (ip = '') => ip === '::1' || ip.replace('::ffff:', '').startsWith('127.')

/** Só atende pelo próprio nome ou IP, para uma página da internet não falar com o painel. */
export function hostAllowed(host = ''): boolean {
  const name = host.replace(/:\d+$/, '').toLowerCase()
  const own = hostname().toLowerCase()
  return (
    ['localhost', '127.0.0.1', '[::1]', own, `${own}.local`].includes(name) ||
    lanAddresses().some((a) => a.address === name)
  )
}
