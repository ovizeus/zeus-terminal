/**
 * [b527] Cerut de operator: cand apas pe „Ask OMEGA..." sa se deschida chatul imediat
 * (nu dupa ce scriu si trimit), cu tastatura deja in caseta chatului.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { readFileSync } from 'fs'
import { join } from 'path'
import { OmegaChatCard } from '../OmegaChatCard'

describe('Ask OMEGA deschide chatul la atingere', () => {
  it('focus pe bara → onTypeOpen, o singura data', () => {
    const onTypeOpen = vi.fn(), onOpen = vi.fn()
    render(<OmegaChatCard count={3} onOpen={onOpen} onTypeOpen={onTypeOpen} />)
    fireEvent.focus(screen.getByPlaceholderText('Ask OMEGA...'))
    expect(onTypeOpen).toHaveBeenCalledTimes(1)
    expect(onOpen).not.toHaveBeenCalled()
  })
  it('fara onTypeOpen bara merge ca inainte (scrii aici, trimiti)', () => {
    const onAsk = vi.fn()
    render(<OmegaChatCard count={0} onOpen={() => {}} onAsk={onAsk} />)
    const inp = screen.getByPlaceholderText('Ask OMEGA...')
    fireEvent.focus(inp)
    fireEvent.change(inp, { target: { value: 'salut' } })
    fireEvent.submit(inp.closest('form')!)
    expect(onAsk).toHaveBeenCalledWith('salut')
  })
  it('pagina trimite onTypeOpen si chatul pune cursorul in caseta la deschidere (sursa)', () => {
    const page = readFileSync(join(__dirname, '../OmegaPage.tsx'), 'utf8')
    expect(page).toMatch(/onTypeOpen=\{/)
    expect(page).toMatch(/<TalkWithMe[^>]*autoFocus=\{chatFocus\}/)
    const talk = readFileSync(join(__dirname, '../TalkWithMe.tsx'), 'utf8')
    // useLayoutEffect = inca in atingerea lui → telefonul lasa tastatura deschisa
    expect(talk).toMatch(/useLayoutEffect\(\(\) => \{\s*if \(autoFocus && fullPage\) inputRef\.current\?\.focus\(\)/)
  })
})
