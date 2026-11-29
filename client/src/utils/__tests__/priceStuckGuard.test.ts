import { describe, it, expect, beforeEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { _isPriceSane } from '../guards'

// [2026-11-29] b456, raportat de operator pe contul altui utilizator: antetul ramanea blocat pe un pret
// gresit. La schimbarea monedei (SOL ~72 → BTC ~60.000) un tic intarziat al monedei vechi scria inapoi
// pretul ei; de acolo, garda de „salt de pret" (max 5%) respingea ORICE pret real al monedei noi, la
// infinit. Garda e buna pentru un tic gresit izolat, dar nu are voie sa blocheze pentru totdeauna.
const w = window as any

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  w.S = { symbol: 'BTCUSDT', price: 0, atr: 0 }
})

/** Ce face ingestPrice: daca garda accepta, pretul devine noua referinta. */
const tick = (p: number) => { const ok = _isPriceSane(p); if (ok) w.S.price = p; return ok }

describe('garda de salt de pret', () => {
  it('un tic gresit izolat e respins si nu schimba nimic', () => {
    w.S.price = 60000
    expect(tick(72)).toBe(false)
    expect(tick(60010)).toBe(true)
    expect(w.S.price).toBe(60010)
  })

  it('se deblocheaza singura cand pretul tinut e cel gresit (cateva preturi reale la rand, la fel)', () => {
    w.S.price = 72.12                       // ramas de la SOL
    const seen = [60010, 60015, 60008, 60020, 60012, 60018].map(tick)
    expect(seen.slice(0, 4).every((x) => x === false)).toBe(true)
    expect(seen).toContain(true)
    expect(w.S.price).toBeGreaterThan(59000)
  })

  it('salturi care nu se potrivesc intre ele nu deblocheaza nimic', () => {
    w.S.price = 60000
    for (const p of [72, 90000, 15, 120000, 40, 99999]) expect(tick(p)).toBe(false)
    expect(w.S.price).toBe(60000)
  })
})

describe('ascultatorul de pret de la server', () => {
  it('un tic al monedei vechi, sosit dupa schimbare, nu mai scrie pretul', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/data/marketDataWS.ts'), 'utf8')
    expect(src).toMatch(/on\('market\.price', \(msg: any\) => \{\s*\n(\s*\/\/[^\n]*\n)?\s*if \(msg\.symbol !== sym \|\| msg\.symbol !== w\.S\.symbol\) return/)
  })
})
