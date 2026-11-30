// Candle Type Switcher — replaces w.cSeries with the requested series type,
// transforms klines when needed (Heikin Ashi), and persists the choice.
// Supported types: candles, hollow, heikin, bars, line, line-markers, step, area, volume-candles.

import { USER_SETTINGS, _usScheduleSave } from '../core/config'
import { setCandleSeries } from '../bridge/chartBridge'
import { terminatorTintBars, heikinAshiBars } from '../engine/indicatorCalc'

const w = window as any

export type CandleType =
  | 'candles'
  | 'hollow'
  | 'heikin'
  | 'bars'
  | 'line'
  | 'line-markers'
  | 'step'
  | 'area'
  | 'volume-candles'

export const CANDLE_TYPES: { id: CandleType; label: string; icon: string }[] = [
  { id: 'candles', label: 'Candles', icon: '▮' },
  { id: 'hollow', label: 'Hollow Candles', icon: '▯' },
  { id: 'heikin', label: 'Heikin Ashi', icon: '◧' },
  { id: 'bars', label: 'Bars', icon: '├' },
  { id: 'line', label: 'Line', icon: '⟋' },
  { id: 'line-markers', label: 'Line with Markers', icon: '◆⟋' },
  { id: 'step', label: 'Step Line', icon: '⌐' },
  { id: 'area', label: 'Area', icon: '▲' },
  { id: 'volume-candles', label: 'Volume Candles', icon: '▊' },
]

function _colors() {
  const c = (w.S && w.S._savedChartColors) || {}
  return {
    bull: c.bull || '#00d97a',
    bear: c.bear || '#ff3355',
    bullW: c.bullW || c.bull || '#00d97a',
    bearW: c.bearW || c.bear || '#ff3355',
  }
}

// [2026-10-16] Delegates to the single implementation in indicatorCalc. There
// used to be a copy here; two copies of a transform the TERMINATOR tint must
// agree with is exactly how the colours would drift apart again later.
function _heikinAshi(klines: any[]): any[] { return heikinAshiBars(klines) }

function _removeOldSeries() {
  try {
    if (w.cSeries && w.mainChart) {
      w.mainChart.removeSeries(w.cSeries)
    }
  } catch (_) { }
  // [2026-10-24] Prin punte, nu direct: `w.cSeries = null` lasa aliasul `_zCSeries`
  // sa arate in continuare spre seria tocmai STEARSA, iar desenul il citeste pe el.
  setCandleSeries(null)
}

function _buildSeries(type: CandleType): any {
  const col = _colors()
  const chart = w.mainChart
  if (!chart) return null

  if (type === 'candles') {
    return chart.addCandlestickSeries({
      upColor: col.bull, downColor: col.bear,
      borderUpColor: col.bull, borderDownColor: col.bear,
      wickUpColor: col.bullW + '77', wickDownColor: col.bearW + '77',
    })
  }
  if (type === 'hollow') {
    return chart.addCandlestickSeries({
      upColor: 'rgba(0,0,0,0)',
      downColor: col.bear,
      borderUpColor: col.bull,
      borderDownColor: col.bear,
      wickUpColor: col.bullW,
      wickDownColor: col.bearW,
    })
  }
  if (type === 'heikin') {
    return chart.addCandlestickSeries({
      upColor: col.bull, downColor: col.bear,
      borderUpColor: col.bull, borderDownColor: col.bear,
      wickUpColor: col.bullW + '77', wickDownColor: col.bearW + '77',
    })
  }
  if (type === 'volume-candles') {
    return chart.addCandlestickSeries({
      upColor: col.bull, downColor: col.bear,
      borderUpColor: col.bull, borderDownColor: col.bear,
      wickUpColor: col.bullW + '77', wickDownColor: col.bearW + '77',
    })
  }
  if (type === 'bars') {
    return chart.addBarSeries({
      upColor: col.bull, downColor: col.bear, thinBars: false,
    })
  }
  if (type === 'line') {
    return chart.addLineSeries({
      color: col.bull, lineWidth: 2, priceLineVisible: false, lastValueVisible: true,
    })
  }
  if (type === 'line-markers') {
    return chart.addLineSeries({
      color: col.bull, lineWidth: 2,
      priceLineVisible: false, lastValueVisible: true,
      pointMarkersVisible: true, pointMarkersRadius: 3,
    })
  }
  if (type === 'step') {
    return chart.addLineSeries({
      color: col.bull, lineWidth: 2,
      priceLineVisible: false, lastValueVisible: true,
      lineType: 1, // LineType.WithSteps
    })
  }
  if (type === 'area') {
    return chart.addAreaSeries({
      topColor: col.bull + 'aa',
      bottomColor: col.bull + '00',
      lineColor: col.bull,
      lineWidth: 2,
      priceLineVisible: false, lastValueVisible: true,
    })
  }
  return null
}

function _applyData(series: any, type: CandleType, klines: any[]) {
  if (!series || !klines || !klines.length) return
  const col = _colors()
  try {
    if (type === 'candles' || type === 'hollow' || type === 'bars') {
      series.setData(klines.map(k => ({ time: k.time, open: k.open, high: k.high, low: k.low, close: k.close })))
    } else if (type === 'heikin') {
      series.setData(_heikinAshi(klines))
    } else if (type === 'volume-candles') {
      // Scale width/color by volume percentile
      const vols = klines.map(k => k.volume || 0)
      const sorted = [...vols].sort((a, b) => a - b)
      const p75 = sorted[Math.floor(sorted.length * 0.75)] || 1
      series.setData(klines.map(k => {
        const bullish = k.close >= k.open
        const hi = (k.volume || 0) >= p75
        const base = bullish ? col.bull : col.bear
        const shade = hi ? base : base + '88'
        return { time: k.time, open: k.open, high: k.high, low: k.low, close: k.close, color: shade, borderColor: shade, wickColor: shade }
      }))
    } else if (type === 'line' || type === 'line-markers' || type === 'step' || type === 'area') {
      series.setData(klines.map(k => ({ time: k.time, value: k.close })))
    }
  } catch (e) {
    console.warn('[candleType] setData failed:', (e as Error).message)
  }
}

let _currentType: CandleType = 'candles'
let _hookInstalled = false

export function getCandleType(): CandleType {
  return _currentType
}

export function applyCandleType(type: CandleType, opts?: { persist?: boolean }): void {
  if (!w.mainChart) return
  // [2026-10-07] Validate BEFORE touching the chart. _removeOldSeries() used to
  // run first and _buildSeries() returned null for an unknown id, so a bad type
  // wiped the candles and left an empty chart. The persisted chartType for the
  // operator is the legacy singular 'candle', which is not one of these ids, so
  // honouring the saved value would have blanked the chart on every boot.
  if (!CANDLE_TYPES.some(c => c.id === type)) {
    console.warn('[candleType] ignoring unknown type:', type)
    return
  }
  const klines = (w.S && w.S.klines) || []
  _removeOldSeries()
  const series = _buildSeries(type)
  if (!series) return
  setCandleSeries(series)
  _currentType = type
  _applyData(series, type, klines)
  if (opts?.persist !== false) {
    try {
      USER_SETTINGS.chart.candleType = type
      _usScheduleSave()
    } catch (_) { }
  }
  _installUpdateHook()
}

// Intercept w.cSeries.update so streaming ticks keep the type-specific transform.
// For heikin-ashi we need full recompute; for others update() works natively.
function _installUpdateHook() {
  if (_hookInstalled) return
  _hookInstalled = true
  // Patch a "tick" function called on each kline WS update.
  // We wrap it via a global helper that renderChart/kline WS handler can call.
  w._applyLatestBar = (bar: any) => {
    const series = w.cSeries
    if (!series) return
    try {
      if (_currentType === 'heikin') {
        // recompute entire HA — cheap for 1500 bars
        const klines = (w.S && w.S.klines) || []
        const _ha = _heikinAshi(klines)
        // [2026-10-16] Carry the TERMINATOR tint here too. Without it the live
        // path handed back untinted bars on every tick and Heikin Ashi lost the
        // colours the other candle types keep.
        // [2026-10-16] No exact length match. A forming bar makes klines grow by
        // one while _termTrend is still from the last full render, so demanding
        // equality would drop the tint from the ENTIRE series for exactly the
        // moment a candle appears — a flicker on every new bar. terminatorTintBars
        // leaves bars beyond the trend vector uncoloured, which is what we want:
        // the new bar waits for the next render, everything before it keeps its
        // colour.
        if (w._termActive && Array.isArray(w._termTrend) && w._termTrend.length > 0) {
          series.setData(terminatorTintBars(_ha as any, w._termTrend, w._termUpColor, w._termDnColor) as any)
        } else {
          series.setData(_ha)
        }
      } else if (_currentType === 'line' || _currentType === 'line-markers' || _currentType === 'step' || _currentType === 'area') {
        series.update({ time: bar.time, value: bar.close })
      } else if (_currentType === 'volume-candles') {
        const col = _colors()
        const bullish = bar.close >= bar.open
        const base = bullish ? col.bull : col.bear
        series.update({ time: bar.time, open: bar.open, high: bar.high, low: bar.low, close: bar.close, color: base, borderColor: base, wickColor: base })
      } else {
        // [2026-10-07] Carry the TERMINATOR tint onto the live bar. Without
        // this the newest candle reverted to the user's default colours on
        // every tick and only regained the trend colour at the next full
        // render. The colour is the trend TERMINATOR last computed; if a tick
        // flips the trend, the next full render corrects it.
        const _tc = (w._termActive && typeof w._termLastTrendColor === 'string') ? w._termLastTrendColor : null
        const _u: any = { time: bar.time, open: bar.open, high: bar.high, low: bar.low, close: bar.close }
        if (_tc) { _u.color = _tc; _u.borderColor = _tc; _u.wickColor = _tc }
        series.update(_u)
      }
    } catch (_) { }
  }
}

export function rebuildCandleSeriesFromKlines(): void {
  // Called by renderChart AFTER klines refresh, so series matches current type.
  if (!w.mainChart || !w.S || !w.S.klines) return
  // [2026-11-30] b460: urmeaza tipul SALVAT, nu doar `_currentType`. Aplicarea de la pornire
  // ruleaza o singura data si, pe telefon, de obicei inainte sa existe chartul: applyCandleType
  // iesea fara sa faca nimic, `_currentType` ramanea 'candles', iar fiecare reincarcare refacea
  // lumanari obisnuite. Meniul arata tipul ales, chartul altul („revine la loc").
  let want: CandleType = _currentType
  try {
    const saved = USER_SETTINGS && USER_SETTINGS.chart && USER_SETTINGS.chart.candleType
    if (typeof saved === 'string' && CANDLE_TYPES.some(c => c.id === saved)) want = saved as CandleType
  } catch (_) { }
  if (want === 'candles' && _currentType === 'candles' && w.cSeries) {
    // default series already handled by caller's setData; nothing to do
    return
  }
  applyCandleType(want, { persist: false })
}

// Expose globally for legacy bootstrap
w.applyCandleType = applyCandleType
w.getCandleType = getCandleType
w.rebuildCandleSeriesFromKlines = rebuildCandleSeriesFromKlines
