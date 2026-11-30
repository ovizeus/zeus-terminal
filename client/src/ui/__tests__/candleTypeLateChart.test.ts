import { describe, it, expect, vi } from 'vitest'

// [2026-11-30] b460 — „schimb stilul lumanarilor si revine la loc".
// Tipul salvat se aplica la pornire O SINGURA DATA (config: dupa 1,2 s; settingsStore: cand vin
// setarile de pe server). Pe telefon chartul nu exista inca in acel moment, iar applyCandleType
// iese fara sa faca nimic. Dupa aceea fiecare reincarcare de lumanari (renderChart -> rebuild...)
// refacea seria din `_currentType`, care ramasese 'candles'. Meniul arata Heikin Ashi (citit din
// setari), chartul desena lumanari obisnuite. Reconstructia trebuie sa urmeze tipul SALVAT.

import { USER_SETTINGS } from '../../core/config'
import { applyCandleType, rebuildCandleSeriesFromKlines, getCandleType } from '../candleTypeSwitcher'

type W = Record<string, unknown>

function mountChart() {
  const w = window as unknown as W
  const removeSeries = vi.fn()
  const mk = () => ({ setData: vi.fn(), applyOptions: vi.fn(), update: vi.fn() })
  w.mainChart = {
    removeSeries,
    addCandlestickSeries: vi.fn(mk), addBarSeries: vi.fn(mk), addLineSeries: vi.fn(mk),
    addAreaSeries: vi.fn(mk), addHistogramSeries: vi.fn(mk),
  }
  const original = mk()
  w.cSeries = original
  w.S = { klines: [{ time: 1, open: 10, high: 12, low: 9, close: 11 }, { time: 2, open: 11, high: 13, low: 10, close: 12 }] }
  return { removeSeries, original }
}

describe('saved candle type survives a chart that appears late', () => {
  it('applies the saved type on the first reload after the chart exists', () => {
    const w = window as unknown as W
    delete w.mainChart
    ;(USER_SETTINGS as any).chart = (USER_SETTINGS as any).chart || {}
    ;(USER_SETTINGS as any).chart.candleType = 'heikin'

    applyCandleType('heikin', { persist: false })   // boot apply: no chart yet → nothing happens
    expect(getCandleType()).toBe('candles')

    const { removeSeries, original } = mountChart()
    rebuildCandleSeriesFromKlines()                  // what renderChart calls after klines load

    expect(removeSeries).toHaveBeenCalledWith(original)
    expect(w.cSeries).not.toBe(original)
    expect(getCandleType()).toBe('heikin')
  })

  it('leaves plain candles alone when plain candles are saved', () => {
    ;(USER_SETTINGS as any).chart.candleType = 'candles'
    applyCandleType('candles', { persist: false })
    const { removeSeries, original } = mountChart()
    rebuildCandleSeriesFromKlines()
    expect(removeSeries).not.toHaveBeenCalled()
    expect((window as unknown as W).cSeries).toBe(original)
  })
})
