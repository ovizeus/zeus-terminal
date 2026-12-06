import { useState, useRef, useEffect, useLayoutEffect } from 'react'
import { sendChatStream, MOOD_COLOR } from './omegaApi'
import { useOmegaChatStore, type ChatRow } from '../../stores/omegaChatStore'
import { keyboardInset, readViewport } from './chatViewport'

/**
 * Talk With Me — OMEGA chat panel.
 *
 * Operator types a question, OMEGA replies in character. Wave 1 = stub
 * responder (state-aware basic phrases). Wave 8 polish: real chatResponder
 * that consumes all rings' state. Replies appear inline + persist to
 * ml_voice_log so the Voice feed also shows the conversation.
 *
 * Optional browser SpeechSynthesis when voiceOn enabled. ON/OFF + speed
 * controls live in parent OmegaPage settings header.
 */
interface Props {
    voiceOn: boolean
    onUtteranceLogged: () => void
    /**
     * [OMEGA CHAT CARD 2026-11-01] Rendered as its own sub-page instead of the
     * bar that used to be stuck to the bottom of the OMEGA page. In that mode
     * there is no collapsed state to return to and no header to tap: the page
     * header's Back button is the way out, so the toggle is gone and the chat
     * simply fills the view.
     */
    fullPage?: boolean
    /** [b480] Intrebarea scrisa in bara Ask OMEGA de pe pagina: se trimite o singura data, la deschidere. */
    initialQuestion?: string | null
    onInitialSent?: () => void
    /** [b527] deschis din bara „Ask OMEGA...” → cursorul direct in caseta, tastatura ramane deschisa */
    autoFocus?: boolean
}

export function TalkWithMe({ voiceOn, onUtteranceLogged, fullPage = false, initialQuestion = null, onInitialSent, autoFocus = false }: Props) {
    // [Sub-A 2026-05-19] consume Zustand store instead of local state — enables
    // cross-component sync with Settings Clear button + persistence on refresh
    const history = useOmegaChatStore((s) => s.history)
    const loadHistory = useOmegaChatStore((s) => s.loadHistory)
    const [input, setInput] = useState('')
    const [sending, setSending] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [expanded, setExpanded] = useState(false)
    // On a full page there is nothing to expand into — it is already the page.
    const isOpen = fullPage || expanded
    const inputRef = useRef<HTMLTextAreaElement | null>(null)
    // [b527] Focus in useLayoutEffect: ruleaza in aceeasi atingere a operatorului (React aplica
    // sincron schimbarea din focus), deci telefonul lasa tastatura deschisa pe caseta noua.
    useLayoutEffect(() => {
        if (autoFocus && fullPage) inputRef.current?.focus()
        // doar la deschidere: altfel focusul ar sari inapoi in caseta la fiecare schimbare
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
    const scrollRef = useRef<HTMLDivElement | null>(null)
    const sectionRef = useRef<HTMLElement | null>(null)

    // [Sub-A 2026-05-19] Load chat history from DB on mount
    useEffect(() => {
        void loadHistory()
    }, [loadHistory])

    // Scroll the chat conversation to its bottom — used at multiple triggers
    // (new message arrives, input focus, input grows, viewport resize).
    function _scrollChatToBottom() {
        const el = scrollRef.current
        if (!el) return
        el.scrollTop = el.scrollHeight
    }

    // [Day 35] Auto-grow textarea up to 6 lines. Run on every input change.
    // Also re-scroll conversation to bottom so user keeps latest messages
    // in view while typing (especially when input row grows multi-line).
    useEffect(() => {
        const el = inputRef.current
        if (!el) return
        el.style.height = 'auto'
        const newH = Math.min(el.scrollHeight, 160) // ~6 lines × ~26px
        el.style.height = newH + 'px'
        _scrollChatToBottom()
    }, [input])

    useEffect(() => {
        _scrollChatToBottom()
    }, [history])

    // [2026-05-20] When chat is expanded (user starts interaction),
    // pin scroll to bottom so latest messages stay in view. On mobile,
    // also re-scroll whenever the visual viewport resizes (soft keyboard
    // show/hide). Otherwise the chat content drifts up and the user
    // loses sight of the most recent message.
    // [2026-11-04] Gated on isOpen, not `expanded`. On the full page `expanded`
    // stays false forever (both setters are guarded with !fullPage and the
    // header that toggles it is not rendered), so from b353 until now the chat
    // PAGE had no soft-keyboard handling at all -- this effect never ran there.
    //
    // Keyboards only shrink the VISUAL viewport, so the page keeps its layout
    // height and the input row ends up under the keyboard. We publish the
    // covered height as --omega-kb-inset and let CSS give that space back.
    useEffect(() => {
        if (!isOpen) return
        // Captured once, NOT read in the cleanup: React detaches the ref before
        // effect cleanups run, so reading it there leaves the inset stuck on the
        // element. That matters in bar mode, where collapsing re-runs this effect
        // while the component stays mounted.
        const el = sectionRef.current
        const applyInset = () => {
            if (!el) return
            el.style.setProperty('--omega-kb-inset', keyboardInset(readViewport()) + 'px')
        }
        const onViewportChange = () => {
            applyInset()
            _scrollChatToBottom()
        }
        // Use rAF so the first measure runs after the layout settles
        const raf = requestAnimationFrame(onViewportChange)
        const vv = (typeof window !== 'undefined' && window.visualViewport) || null
        if (vv) {
            vv.addEventListener('resize', onViewportChange)
            // iOS pans the visual viewport instead of resizing it when moving
            // between inputs; without this the inset goes stale mid-typing.
            vv.addEventListener('scroll', onViewportChange)
        }
        return () => {
            cancelAnimationFrame(raf)
            if (vv) {
                vv.removeEventListener('resize', onViewportChange)
                vv.removeEventListener('scroll', onViewportChange)
            }
            el?.style.removeProperty('--omega-kb-inset')
        }
    }, [isOpen])

    // [b480] intrebarea venita din bara de pe pagina se trimite o singura data
    const _initialSent = useRef(false)
    useEffect(() => {
        if (!initialQuestion || _initialSent.current) return
        _initialSent.current = true
        void handleSend(initialQuestion)
        if (onInitialSent) onInitialSent()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [initialQuestion])

    async function handleSend(override?: string) {
        const text = (typeof override === 'string' ? override : input).trim()
        if (!text || sending) return
        setError(null)
        setSending(true)
        const userRow: ChatRow = { role: 'you', text, ts: Date.now() }
        // [Day 32D] Streaming — append an omega placeholder row immediately
        // and mutate its text as chunks arrive. Final mood comes from 'done' frame.
        const omegaTs = Date.now()
        const omegaPlaceholder: ChatRow = { role: 'omega', text: '', mood: 'CALM', ts: omegaTs }
        useOmegaChatStore.setState((s) => ({ history: [...s.history, userRow, omegaPlaceholder] }))
        setInput('')
        try {
            const reply = await sendChatStream(text, (chunk) => {
                useOmegaChatStore.setState((s) => {
                    const next = s.history.slice()
                    // last row is the omega placeholder
                    const last = next[next.length - 1]
                    if (last && last.role === 'omega' && last.ts === omegaTs) {
                        next[next.length - 1] = { ...last, text: (last.text || '') + chunk }
                    }
                    return { history: next }
                })
            })
            // Patch final mood on the row in case 'done' carried a refined mood
            useOmegaChatStore.setState((s) => {
                const next = s.history.slice()
                const last = next[next.length - 1]
                if (last && last.role === 'omega' && last.ts === omegaTs) {
                    next[next.length - 1] = { ...last, mood: reply.mood, text: reply.reply || last.text }
                }
                return { history: next }
            })
            if (voiceOn) {
                // [Day 30.2] Server-side TTS via /api/omega/tts (Google Translate
                // proxy → MP3). Works reliably cross-platform: desktop + mobile,
                // no SpeechSynthesis API quirks. Chunks long replies to 180-char
                // segments (Google limit ~200). Plays sequentially.
                try {
                    const txt = reply.reply.slice(0, 1000) // hard cap to avoid endless queue
                    const isRo = /\b(este|sunt|despre|pentru|cu|în|ai|am|esti|ești|faci|salut|bună|și|ce|cum|nu|da|să|simt|gândesc|părere)\b/i.test(txt)
                    const lang = isRo ? 'ro' : 'en'
                    // Split into ≤180-char chunks at sentence boundaries when possible.
                    const chunks: string[] = []
                    const parts = txt.split(/([.!?]\s+|,\s+)/g) // keep delimiter via capture
                    let buf = ''
                    for (const p of parts) {
                        if ((buf + p).length > 180) {
                            if (buf) chunks.push(buf.trim())
                            buf = p
                        } else {
                            buf += p
                        }
                    }
                    if (buf.trim()) chunks.push(buf.trim())
                    // Play chunks sequentially.
                    let i = 0
                    const playNext = () => {
                        if (i >= chunks.length) return
                        const chunk = chunks[i++]
                        const audio = new Audio(`/api/omega/tts?text=${encodeURIComponent(chunk)}&lang=${lang}`)
                        audio.onended = playNext
                        audio.onerror = (ev) => console.warn('[TTS] audio error', ev)
                        audio.play().catch(err => console.warn('[TTS] play() rejected', err))
                    }
                    playNext()
                } catch (err) {
                    console.warn('[TTS] threw', err)
                }
            }
            onUtteranceLogged()
        } catch (err: any) {
            setError(String(err && err.message || err))
        } finally {
            setSending(false)
            setTimeout(() => inputRef.current?.focus(), 50)
        }
    }

    function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
        // [Day 35] Enter sends, Shift+Enter inserts newline (textarea convention).
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            handleSend()
        }
    }

    return (
        <section ref={sectionRef} className={`omega-chat${isOpen ? ' omega-chat-expanded' : ''}${fullPage ? ' omega-chat-full' : ''}`}>
            {!fullPage && (
                <div className="omega-chat-header" onClick={() => setExpanded(e => !e)}>
                    <span className="omega-chat-title">💬 TALK WITH ME</span>
                    <span className="omega-chat-hint">
                        {expanded ? 'tap to minimize · esc' : history.length > 0 ? `${history.length} messages — tap to open` : 'tap to chat'}
                    </span>
                </div>
            )}
            <div className="omega-chat-scroll" ref={scrollRef}>
                {history.length === 0 ? (
                    <div className="omega-chat-empty">
                        <div className="omega-chat-empty-glyph">Ω</div>
                        <div className="omega-chat-empty-text">say something boss. i'm here.</div>
                    </div>
                ) : (
                    history.map((row, i) => (
                        <div key={i} className={`omega-chat-row omega-chat-${row.role}`}>
                            <div className={`omega-chat-bubble${row.role === 'you' && row.text === '(?)' ? ' omega-chat-orphan' : ''}`} style={row.role === 'omega' && row.mood ? { borderColor: MOOD_COLOR[row.mood] } : undefined}>
                                <span className="omega-chat-prefix">{row.role === 'you' ? 'YOU' : 'Ω'}</span>
                                <span className="omega-chat-text">{row.text}</span>
                            </div>
                        </div>
                    ))
                )}
            </div>
            {error && <div className="omega-chat-error">⚠ {error}</div>}
            <div className="omega-chat-input-row">
                <textarea
                    ref={inputRef}
                    className="omega-chat-input"
                    placeholder="ask omega anything... (Shift+Enter = newline, Enter = send)"
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    onKeyDown={e => {
                        if (e.key === 'Escape') {
                            // On a full page Escape just drops the keyboard —
                            // collapsing would leave an empty page behind.
                            if (!fullPage) setExpanded(false);
                            (e.target as HTMLTextAreaElement).blur();
                        } else {
                            handleKeyDown(e);
                        }
                    }}
                    onFocus={() => {
                        if (!fullPage) setExpanded(true);
                        // small delay so keyboard layout settles before scroll
                        setTimeout(_scrollChatToBottom, 250);
                    }}
                    disabled={sending}
                    maxLength={5000}
                    rows={1}
                />
                <button
                    className="omega-chat-send"
                    onClick={() => { void handleSend() }}
                    disabled={sending || !input.trim()}
                    aria-label="send to omega"
                >
                    {sending ? '◌' : '→'}
                </button>
            </div>
        </section>
    )
}
