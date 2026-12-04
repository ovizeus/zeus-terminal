// [OMEGA CHAT CARD 2026-11-01] Cererea lui: "chatul e jos nu vezi de unde sa-l
// inchizi... o caseta mare... si cand dai click pe ea se deschide omega chatul".
//
// Captura arata de ce: bara TALK WITH ME statea PESTE lista de ganduri, taind un
// gand la jumatate de propozitie, iar singurul mod de a o inchide era sa apesi pe
// antetul ei, lucru pe care nu-l scria nicaieri.
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { OmegaChatCard } from '../OmegaChatCard'
import { chatCardHint, chatCardAriaLabel, chatOpenLine } from '../chatCardText'

describe('chatCardHint', () => {
  it('counts messages, and gets the plural right', () => {
    expect(chatCardHint(50)).toBe('50 messages — tap to open')
    expect(chatCardHint(2)).toBe('2 messages — tap to open')
    expect(chatCardHint(1)).toBe('1 message — tap to open')
  })

  it('an empty history invites, it does not report a zero', () => {
    expect(chatCardHint(0)).toBe('tap to chat')
  })

  it('a non-number is NOT a zero count — Number(null) is 0 and passes isFinite', () => {
    expect(chatCardHint(null)).toBe('tap to chat')
    expect(chatCardHint(undefined)).toBe('tap to chat')
    expect(chatCardHint('50')).toBe('tap to chat')
    expect(chatCardHint(true)).toBe('tap to chat')
    expect(chatCardHint(NaN)).toBe('tap to chat')
    expect(chatCardHint(-3)).toBe('tap to chat')
  })

  it('the aria label carries the same sentence, so the tile is not just a picture', () => {
    expect(chatCardAriaLabel(50)).toBe('Open OMEGA chat — 50 messages — tap to open')
    expect(chatCardAriaLabel(0)).toBe('Open OMEGA chat — tap to chat')
  })
})

// [b480 2026-12-04] Cererea operatorului (cu poza): in locul casetei „OMEGA CHAT AI", o bara „Ask OMEGA...".
// Intrebarea scrisa aici deschide chatul si se trimite; fara text, butonul doar deschide conversatia.
describe('<OmegaChatCard> — Ask OMEGA bar', () => {
  it('shows the Ask OMEGA field and the message count line', () => {
    render(<OmegaChatCard count={50} onOpen={() => {}} />)
    expect(screen.getByPlaceholderText('Ask OMEGA...')).toBeTruthy()
    expect(screen.getByText(chatOpenLine(50))).toBeTruthy()
  })

  it('a typed question goes to onAsk (the page opens the chat and sends it)', () => {
    const onAsk = vi.fn(); const onOpen = vi.fn()
    render(<OmegaChatCard count={3} onOpen={onOpen} onAsk={onAsk} />)
    fireEvent.change(screen.getByPlaceholderText('Ask OMEGA...'), { target: { value: '  how is BTC?  ' } })
    fireEvent.click(screen.getByLabelText('Send to OMEGA'))
    expect(onAsk).toHaveBeenCalledWith('how is BTC?')
    expect(onOpen).not.toHaveBeenCalled()
    expect((screen.getByPlaceholderText('Ask OMEGA...') as HTMLInputElement).value).toBe('')
  })

  it('REGRESSION: with nothing typed, the button and the line still open the chat', () => {
    const onOpen = vi.fn()
    render(<OmegaChatCard count={3} onOpen={onOpen} onAsk={() => {}} />)
    fireEvent.click(screen.getByLabelText('Send to OMEGA'))
    fireEvent.click(screen.getByText(chatOpenLine(3)))
    expect(onOpen).toHaveBeenCalledTimes(2)
  })

  it('the open line reads well', () => {
    expect(chatOpenLine(0)).toBe('Open chat')
    expect(chatOpenLine(1)).toBe('Open chat · 1 message')
    expect(chatOpenLine(50)).toBe('Open chat · 50 messages')
    expect(chatOpenLine(null)).toBe('Open chat')
  })
})
