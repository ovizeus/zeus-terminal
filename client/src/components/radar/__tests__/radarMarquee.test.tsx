import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { render } from '@testing-library/react'
import { MarketRadar, marqueeSeconds } from '../MarketRadar'
import { useMarketRadarStore } from '../../../stores/marketRadarStore'

// [b507] Varianta A (aleasa de operator dupa B si C): banda care curge ca la inceput, dar mutata de
// placa grafica (animatie CSS pe transform), nu din JS cadru cu cadru → nu mai sacadeaza cand
// telefonul e ocupat cu chartul. B si C scoase la cererea lui.
const ev = (i: number) => ({ ts: 1000 + i, symbol: 'C' + i + 'USDT', category: 'spike24h', changePct: i } as any)
const SRC = readFileSync('/opt/zeus-terminal/client/src/components/radar/MarketRadar.tsx', 'utf8')
const CSS = readFileSync('/opt/zeus-terminal/client/src/components/radar/MarketRadar.css', 'utf8')

describe('banda TOP 300 pe placa grafica', () => {
  it('nu mai muta banda din JS (fara requestAnimationFrame)', () => {
    expect(SRC.replace(/\/\/.*$/gm, '')).not.toMatch(/requestAnimationFrame\(/)
  })
  it('doua copii identice ale listei → bucla fara salt la -50%', () => {
    useMarketRadarStore.setState({ green: [0, 1, 2].map(ev), red: [], lastEventTs: Date.now() } as any)
    const { container } = render(<MarketRadar />)
    const copies = container.querySelectorAll('.mr-band--green .mr-track > .mr-copy')
    expect(copies.length).toBe(2)
    expect(copies[0].textContent).toBe(copies[1].textContent)
    const track = container.querySelector('.mr-band--green .mr-track') as HTMLElement
    expect(track.style.getPropertyValue('--mr-dur')).toBe(marqueeSeconds(3) + 's')
  })
  it('viteza ca inainte: 60–240 s pe o tura, 10 s pe moneda', () => {
    expect(marqueeSeconds(3)).toBe(60)
    expect(marqueeSeconds(12)).toBe(120)
    expect(marqueeSeconds(100)).toBe(240)
  })
  it('animatia CSS e pornita si pe telefon (id + !important bate oprirea globala)', () => {
    expect(CSS).toMatch(/@keyframes mr-marquee/)
    expect(CSS).toMatch(/#market-radar \.mr-track\s*\{[^}]*animation-name:\s*mr-marquee !important/)
    expect(CSS).toMatch(/animation-iteration-count:\s*infinite !important/)
  })
})
