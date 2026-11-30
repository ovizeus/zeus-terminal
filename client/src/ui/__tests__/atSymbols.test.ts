import { describe, it, expect } from 'vitest'
import { savedAtSymbols, atSymbolsForPush } from '../atSymbols'

const ALL = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT']
describe('autotrade symbol selection survives a refresh', () => {
  it('restores a saved subset', () => { expect(savedAtSymbols(ALL, ['BTCUSDT'])).toEqual(['BTCUSDT']) })
  it('treats nothing saved / everything saved as all', () => {
    expect(savedAtSymbols(ALL, null)).toBeNull()
    expect(savedAtSymbols(ALL, ALL)).toBeNull()
  })
  it('drops coins that are no longer offered', () => { expect(savedAtSymbols(ALL, ['BTCUSDT', 'PEPEUSDT'])).toEqual(['BTCUSDT']) })
  it('does not push a selection that was never read (keeps the server value)', () => {
    expect(atSymbolsForPush(undefined)).toBeUndefined()
    expect(JSON.parse(JSON.stringify({ symbols: atSymbolsForPush(undefined) }))).toEqual({})
    expect(atSymbolsForPush(null)).toBeNull()
    expect(atSymbolsForPush(['BTCUSDT'])).toEqual(['BTCUSDT'])
  })
})
