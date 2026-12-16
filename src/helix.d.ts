import type { themes } from './themes'

export function makeHelix(canvas: HTMLCanvasElement, select: (height: number | null) => void):
  null | ((state: {
    theme: typeof themes[keyof typeof themes]
    source: string
    selected: number | null
    blocks: { height: number; color: string; label: string; arrived?: number }[]
  }, now: number) => void)
