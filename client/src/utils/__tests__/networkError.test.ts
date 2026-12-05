import { describe, it, expect } from 'vitest'
import { isTransientNetworkError } from '../networkError'

// [b497] La revenirea din fundal reteaua telefonului nu e gata cateva secunde; un fetch care pica atunci
// („Failed to fetch") aprindea banda rosie „DEGRADED MODE — engine error, Refresh recommended". Nu e o eroare a motorului.
describe('[b497] isTransientNetworkError', () => {
  it('network failures are transient', () => {
    for (const m of ['TypeError: Failed to fetch', 'Failed to fetch', 'NetworkError when attempting to fetch resource.', 'Load failed', 'TypeError: network error', 'net::ERR_INTERNET_DISCONNECTED'])
      expect(isTransientNetworkError(m)).toBe(true)
  })
  it('real engine errors are not', () => {
    for (const m of ["TypeError: Cannot read properties of undefined (reading 'price')", 'RangeError: toFixed() digits', ''])
      expect(isTransientNetworkError(m)).toBe(false)
  })
})
