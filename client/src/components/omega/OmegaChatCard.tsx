import { useState } from 'react'
import type { FormEvent } from 'react'
import { chatCardAriaLabel, chatOpenLine } from './chatCardText'

// [OMEGA CHAT CARD 2026-11-01] The way into the chat.
//
// It replaces a bar that was stuck to the bottom of the OMEGA page: it sat on
// top of the thought list (the operator's screenshot shows it covering a
// thought mid-sentence) and the only way to close it was to tap its header,
// which nothing said. "chatul e jos nu vezi de unde sa-l inchizi".
//
// So the chat stops being an overlay and becomes a place you go to: this tile,
// then a full sub-view with the page's own Back button — the same shape DOCTOR,
// RINGS and REPORT already use on this page.
//
// [b480 2026-12-04] Cerut de operator, cu poza: in locul casetei „OMEGA CHAT AI", o bara „Ask OMEGA..."
// (neagra, rama aurie spre cyan, buton rotund auriu cu sageata). Scrii aici, trimiti, si se deschide chatul
// cu intrebarea deja trimisa. Fara text, butonul (sau randul de dedesubt) deschide doar conversatia.

interface Props {
    count: number
    onOpen: () => void
    /** O intrebare scrisa in bara: pagina deschide chatul si o trimite. */
    onAsk?: (text: string) => void
    /** [b527] Atingerea barii deschide chatul imediat (cerut de operator), cu cursorul in caseta lui. */
    onTypeOpen?: () => void
}

export function OmegaChatCard({ count, onOpen, onAsk, onTypeOpen }: Props) {
    const [q, setQ] = useState('')
    const has = q.trim().length > 0

    function submit(e: FormEvent) {
        e.preventDefault()
        const t = q.trim()
        if (t && onAsk) { onAsk(t); setQ(''); return }
        onOpen()
    }

    return (
        <div className="omega-ask">
            <form className="omega-ask-bar" onSubmit={submit} role="search" aria-label="Ask OMEGA">
                <input
                    className="omega-ask-input"
                    type="text"
                    placeholder="Ask OMEGA..."
                    value={q}
                    maxLength={500}
                    enterKeyHint="send"
                    autoComplete="off"
                    aria-label="Ask OMEGA"
                    onChange={(e) => setQ(e.target.value)}
                    onFocus={() => { if (onTypeOpen) onTypeOpen() }}
                />
                <button type="submit" className={'omega-ask-send' + (has ? ' ready' : '')} aria-label="Send to OMEGA">
                    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                        <path d="M12 19V5M5.5 11.5L12 5l6.5 6.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                </button>
            </form>
            <button type="button" className="omega-ask-open" onClick={onOpen} aria-label={chatCardAriaLabel(count)}>
                {chatOpenLine(count)}
            </button>
        </div>
    )
}
