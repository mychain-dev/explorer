export const themes = {
  dark: { bg: '#0A0D13', sf: '#10141C', sf2: '#182030', ln: '#242C3B', tx: '#E8EDF4', mu: '#8E99AB', ac: '#5BE4C8', on: '#04221C', ok: '#7BD88F', bad: '#FF6B6B', badbg: 'rgba(255,107,107,0.10)',
    c: { contacts: '#5BE4C8', kv: '#7AA2FF', tasks: '#FFB35C', prefs: '#E38BFF' }, hf: "'Space Grotesk', sans-serif", grid: null,
    hdr: { bg: '#10141C', tx: '#E8EDF4', mu: '#8E99AB', ln: '#242C3B', bg2: '#0A0D13', sf2: '#182030', ac: '#5BE4C8', on: '#04221C' } },
  light: { bg: '#F5F5F0', sf: '#FFFFFF', sf2: '#ECECE5', ln: '#D9D9D0', tx: '#15181D', mu: '#5A616E', ac: '#1F56D8', on: '#FFFFFF', ok: '#1E7B34', bad: '#C42B2B', badbg: 'rgba(196,43,43,0.07)',
    c: { contacts: '#0B8571', kv: '#1F56D8', tasks: '#BF5408', prefs: '#9030AE' }, hf: "'Space Grotesk', sans-serif", grid: null,
    hdr: { bg: '#FFFFFF', tx: '#15181D', mu: '#5A616E', ln: '#D9D9D0', bg2: '#F5F5F0', sf2: '#ECECE5', ac: '#1F56D8', on: '#FFFFFF' } },
  blueprint: { bg: '#10264A', sf: '#152E57', sf2: '#1C3866', ln: '#2C4A7C', tx: '#F1F5FB', mu: '#A6B7D5', ac: '#E6EEFA', on: '#0E2142', ok: '#86E0A0', bad: '#FF8C8C', badbg: 'rgba(255,140,140,0.12)',
    c: { contacts: '#7FD8B8', kv: '#8DB7F5', tasks: '#F2C46B', prefs: '#F29CB0' }, hf: "'JetBrains Mono', ui-monospace, monospace", grid: 'rgba(120,160,230,0.13)',
    hdr: { bg: '#0C1D3A', tx: '#F1F5FB', mu: '#A6B7D5', ln: '#24416F', bg2: '#10264A', sf2: '#1C3866', ac: '#E6EEFA', on: '#0E2142' } },
  warm: { bg: '#F3EEE6', sf: '#FFFCF7', sf2: '#EFE7DA', ln: '#E0D5C3', tx: '#2A1E17', mu: '#6E6052', ac: '#7A2E1F', on: '#FFF8EF', ok: '#2E7040', bad: '#B3261E', badbg: 'rgba(179,38,30,0.08)',
    c: { contacts: '#3F7A4A', kv: '#2F5A9A', tasks: '#B4562A', prefs: '#8A3A6E' }, hf: "'Fraunces', Georgia, serif", grid: 'rgba(120,90,60,0.08)',
    hdr: { bg: '#2B211B', tx: '#F4ECE0', mu: '#C9B9A6', ln: '#4A3A30', bg2: '#362A23', sf2: '#3E3129', ac: '#EFE3D0', on: '#2B211B' } }
};

export function targetColor(theme: typeof themes[keyof typeof themes]) {
  const palette = Object.values(theme.c)
  return (target: string) => {
    const hash = [...target].reduce((n, c) => Math.imul(n, 31) + c.charCodeAt(0), 0)
    return palette[Math.abs(hash) % palette.length]!
  }
}
