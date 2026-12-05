/** ARES dock page view — 1:1 from initARES() + initAriaBrain() in deepdive.js
 *  Entire panel is JS-generated in original. This is the visual shell
 *  including the strip bar, neural brain SVG, and all sections. */
import { useCallback } from 'react'
import { useAresStore } from '../../stores/aresStore'
import { StripBadge } from './ares/StripBadge'
import { StripConf } from './ares/StripConf'
import { ImmSpan } from './ares/ImmSpan'
import { EmotionSpan } from './ares/EmotionSpan'
import { CognitiveBar } from './ares/CognitiveBar'
import { StatsRow } from './ares/StatsRow'
import { StageCol } from './ares/StageCol'
import { AresPrimeHero } from './ares/AresPrimeHero'
import { AresSignals } from './ares/AresSignals'
import { ObjectivesCol } from './ares/ObjectivesCol'
import { PositionsList } from './ares/PositionsList'
import { MissionArc } from './ares/MissionArc'
import { WoundLine } from './ares/WoundLine'
import { DecisionLine } from './ares/DecisionLine'
import { ThoughtStream } from './ares/ThoughtStream'
import { LessonText } from './ares/LessonText'
import { HistoryBar } from './ares/HistoryBar'

// [b490] Desenul creierului (136 noduri, muchii, stele) a fost scos impreuna cu creierul. Revenire: tag pre-b490.

export function ARESPanel() {
  const stripOpen = useAresStore((s) => s.ui.stripOpen)
  const setStripOpen = useAresStore((s) => s.setStripOpen)

  const toggleOpen = useCallback(() => {
    setStripOpen(!useAresStore.getState().ui.stripOpen)
  }, [setStripOpen])

  return (
    <div id="ares-strip" className={stripOpen ? 'open' : ''}>
      {/* ── Strip Bar (collapsible header) — 1:1 from deepdive.js line 3579 ── */}
      <div id="ares-strip-bar" onClick={toggleOpen}>
        <div className="v6-accent">
          <div className="v6-ico">
            <svg viewBox="0 0 24 24">
              <polygon points="12 2 22 8.5 22 15.5 12 22 2 15.5 2 8.5"/>
              <circle cx="12" cy="12" r="4"/>
              <line x1="12" y1="2" x2="12" y2="8"/>
              <line x1="22" y1="8.5" x2="16" y2="12"/>
              <line x1="12" y1="22" x2="12" y2="16"/>
              <line x1="2" y1="8.5" x2="8" y2="12"/>
            </svg>
          </div>
          <span className="v6-lbl">ARES</span>
        </div>
        <div className="v6-content">
          <div id="ares-strip-title">
            <span>ARES</span>
            <span style={{ fontSize: 11, color: '#00d9ff44', letterSpacing: 1 }}>NEURAL COMMAND</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <StripBadge />
            <StripConf />
            <ImmSpan />
            <EmotionSpan />
            <span id="ares-strip-chev">▼</span>
          </div>
        </div>
      </div>

      {/* Wound line + Decision line (R28.2-G store-driven) */}
      <WoundLine />
      <DecisionLine />

      <div id="ares-strip-panel">
        <div id="ares-panel" className="ap-skin">
      {/* [b489] ARES PRIME: imaginea operatorului cu butoanele si valorile noastre (portofel, ARES/REAL/KILL) */}
      <AresPrimeHero />
      <AresSignals />

      {/* ── META ROW: Stage + Wallet + Objectives (R28.2-D store-driven) ── */}
      <div id="ares-meta-row">
        <StageCol />
        {/* [b489] WalletCol + SafetyCol s-au mutat in AresPrimeHero (aceleasi butoane, aceeasi logica) */}
        <ObjectivesCol />
      </div>

      {/* ── POSITIONS (R28.2-E store-driven) ── */}
      <PositionsList />

      {/* ── ARC SVG (R28.2-F store-driven) ── */}
      <div id="ares-arc-wrap">
        <MissionArc />
      </div>

      {/* [b490] creierul animat (136 noduri, requestAnimationFrame) a fost scos — bloca telefonul.
          Etichetele lui sunt acum pastile: <AresSignals /> sub imagine. */}

      {/* ── COGNITIVE CLARITY BAR (R28.2-C store-driven) ── */}
      <CognitiveBar />

      {/* ── STATS ROW (R28.2-C store-driven) ── */}
      <StatsRow />

      {/* ── THOUGHT LOG (R28.2-G store-driven) ── */}
      <div id="ares-thought-wrap">
        <ThoughtStream />
      </div>

      {/* ── LESSON FROM MEMORY (R28.2-G store-driven) ── */}
      <div id="ares-lesson-wrap">
        <div id="ares-lesson-label">◈ LAST LESSON FROM MEMORY</div>
        <LessonText />
        <HistoryBar />
      </div>

        </div>
      </div>
    </div>
  )
}
