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
    expect(atSymbolsForPush(undefined, true)).toBeUndefined()
    expect(JSON.parse(JSON.stringify({ symbols: atSymbolsForPush(undefined, true) }))).toEqual({})
    expect(atSymbolsForPush(null, true)).toBeNull()
    expect(atSymbolsForPush(['BTCUSDT'], true)).toEqual(['BTCUSDT'])
  })
  it('a second client that never touched the grid does not overwrite the choice', () => {
    expect(atSymbolsForPush(null)).toBeUndefined()
    expect(atSymbolsForPush(null, false)).toBeUndefined()
    expect(atSymbolsForPush(['ETHUSDT'], false)).toBeUndefined()
  })
})
