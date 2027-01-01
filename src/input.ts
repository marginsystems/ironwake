export type Command = 'toggle' | 'restart' | 'back' | 'forward' | 'previous' | 'next' | 'hide'

const KEYS: Readonly<Record<string, Command>> = {
  Space: 'toggle',
  KeyK: 'toggle',
  KeyR: 'restart',
  Home: 'restart',
  ArrowLeft: 'back',
  ArrowRight: 'forward',
  ArrowUp: 'previous',
  ArrowDown: 'next',
  KeyH: 'hide',
}

export const command = (code: string): Command | null => KEYS[code] ?? null
