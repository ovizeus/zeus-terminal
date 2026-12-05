/** [b490] Creierul vechi (harta cu lobi, 136 de noduri animate cu requestAnimationFrame) era greu si
 *  a fost scos la cererea operatorului. Ce arata etichetele lui ramane, ca pastile. */
import { describe, it, expect, beforeEach } from 'vitest'
import { render } from '@testing-library/react'
import { AresSignals } from '../AresSignals'
import { ARESPanel } from '../../ARESPanel'
import { useAresStore } from '../../../../stores/aresStore'

describe('[b490] ARES without the old brain', () => {
  beforeEach(() => { useAresStore.setState(useAresStore.getInitialState()) })

  it('the panel no longer renders the brain SVG (so its animation loop never starts)', () => {
    const { container } = render(<ARESPanel />)
    expect(container.querySelector('#ares-core-svg')).toBeNull()
    expect(container.querySelector('#ares-core-wrap')).toBeNull()
    expect(container.querySelector('.ap-hero')).toBeTruthy()
  })

  it('the brain labels survive as chips: lobe statuses + current stage', () => {
    const s = useAresStore.getState()
    useAresStore.setState({ ui: { ...s.ui,
      lobDots: [
        { id: 'ldot-frontal', level: 'ok', text: 'POLICY: BALANCED', color: '#00ff88' },
        { id: 'ldot-trunchi', level: 'bad', text: 'SURVIVAL: CRITICAL', color: '#ff3355' },
      ],
      consciousnessActiveIdx: 1,
    } })
    const { container } = render(<AresSignals />)
    const txt = container.textContent || ''
    expect(txt).toContain('POLICY: BALANCED')
    expect(txt).toContain('SURVIVAL: CRITICAL')
    expect(txt).toContain('ASCENT')
    expect(container.querySelector('[data-level="bad"]')).toBeTruthy()
  })
})
