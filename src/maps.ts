import type { activity } from './blocks'

type Groups = ReturnType<typeof activity>
export const short = (s: string) => s.length > 18 ? `${s.slice(0, 8)}…${s.slice(-5)}` : s

/** One hub per contract, one satellite per transaction. Each city lot is one active block. */
export function drawMap(canvas: HTMLCanvasElement, city: boolean, groups: Groups,
  color: (target: string) => string, select: (height: number) => void) {
  const ctx = canvas.getContext('2d')!
  const w = canvas.clientWidth, h = canvas.clientHeight, scale = Math.min(2, devicePixelRatio)
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  ctx.scale(scale, scale)
  const hits: { x: number; y: number; r: number; height: number }[] = []
  if (!groups.length) { canvas.onclick = null; return }
  const columns = Math.min(groups.length, Math.max(1, Math.round(Math.sqrt(groups.length * w / h))))
  const dx = w / columns, dy = h / Math.ceil(groups.length / columns)
  const radius = Math.min(dx, dy) * .38
  const circle = (x: number, y: number, r: number) => {
    ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fill()
  }
  ctx.font = '12px ui-monospace, monospace'
  ctx.textAlign = 'center'
  groups.forEach(({ target, heights }, i) => {
    const x = dx * (i % columns + .5), y = dy * (Math.floor(i / columns) + .5)
    const c = color(target)
    ctx.fillStyle = c
    if (city) {
      const counts = new Map<number, number>()
      for (const n of heights) counts.set(n, (counts.get(n) ?? 0) + 1)
      const size = Math.ceil(Math.sqrt(counts.size))
      const peak = Math.max(...counts.values())
      const unit = radius / size
      Array.from(counts).forEach(([height, count], j) => {
        const a = j % size, b = Math.floor(j / size)
        const cx = x + (a - b) * unit, cy = y + (a + b - size + 1) * unit / 2 + radius * .16
        const lift = radius * .45 * Math.sqrt(count / peak)
        const r = unit * .85
        const face = (alpha: number, ...points: number[]) => {
          ctx.globalAlpha = alpha
          ctx.beginPath()
          for (let k = 0; k < points.length; k += 2) ctx.lineTo(cx + points[k], cy + points[k + 1])
          ctx.fill()
        }
        face(.42, -r, 0, 0, r/2, 0, r/2-lift, -r, -lift)
        face(.72, 0, r/2, r, 0, r, -lift, 0, r/2-lift)
        face(1, -r, -lift, 0, -r/2-lift, r, -lift, 0, r/2-lift)
        hits.push({ x: cx, y: cy - lift, r, height })
      })
    } else {
      heights.forEach((height, j) => {
        const angle = j * 2.4
        const dist = radius * (.28 + .72 * Math.sqrt((j + 1) / heights.length))
        const px = x + dist * Math.cos(angle), py = y + dist * Math.sin(angle)
        ctx.strokeStyle = c + '55'
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(px, py); ctx.stroke()
        circle(px, py, Math.min(5, radius / 12))
        hits.push({ x: px, y: py, r: 8, height })
      })
      const core = Math.min(24, radius / 5)
      ctx.shadowBlur = 24; ctx.shadowColor = c
      circle(x, y, core)
      ctx.shadowBlur = 0
      hits.push({ x, y, r: core, height: heights.at(-1)! })
    }
    if (dx > 115 && dy > 76) ctx.fillText(`${short(target)} · ${heights.length}`, x, y + radius + 10, dx - 6)
  })
  canvas.onclick = event => {
    const hit = hits.findLast(p => Math.hypot(p.x - event.offsetX, p.y - event.offsetY) < p.r)
    if (hit) select(hit.height)
  }
}
