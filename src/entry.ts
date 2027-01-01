export function wantsGame(query: URLSearchParams, arcade: boolean): boolean {
  if (query.has('play')) return query.get('play') === '1'
  return arcade && !query.has('watch') && !query.has('t') && !query.has('film')
}

export const otherSide = (arcade: boolean, game: boolean): string =>
  game ? (arcade ? '?watch' : './') : arcade ? './' : '?play=1'

export const scoreOf = (kills: number, cleared: number): number => kills * 100 + cleared * 250
