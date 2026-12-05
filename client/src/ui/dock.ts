import { openPageView } from './pageview'
// Zeus Terminal — ui/dock.ts (ported from ui/dock.js)
// Icon Dock: module shortcuts grid (Faza A — visual only, no navigation)

// ── DOCK REGISTRY ──────────────────────────────────────────────
// Ordered list of 15 dock items with grouping metadata.
// Each entry: { id, label, group, svg }
// svg = inline SVG path(s) inside a 24x24 viewBox

export var DOCK_ITEMS: any[] = [
  // ── TRADING CORE ──
  { id: 'autotrade',  label: 'AutoTrade',  group: 'trading',
    svg: '<path d="M12 2L2 7l10 5 10-5-10-5z" fill="currentColor" opacity=".12"/><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="7" r="1.2" fill="currentColor" opacity=".5"/>' },

  // [b508] ZEUS GRID — oglinda pentru dock-ul vechi (React-ul e in ZeusDock.tsx)
  { id: 'grid', label: 'Zeus Grid', group: 'trading', svg: '<rect x="3" y="3" width="18" height="18" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.3" opacity=".5"/><path d="M5.5 7h13M5.5 10.3h13M5.5 13.7h13M5.5 17h13" stroke="currentColor" stroke-width="1" stroke-dasharray="1.6 1.4" opacity=".6"/><polyline points="5.5,13.7 8.6,7 11.7,13.7 14.8,10.3 18.5,17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>' },
  { id: 'manual-trade', label: 'Manual Trade', group: 'trading',
    svg: '<rect x="4" y="4" width="16" height="16" rx="3" fill="currentColor" opacity=".08"/><path d="M8 16V11l4-5 4 5v5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><line x1="8" y1="13" x2="16" y2="13" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><circle cx="12" cy="8" r="1.5" fill="currentColor" opacity=".45"/>' },

  { id: 'dsl',        label: 'DSL',        group: 'trading',
    svg: '<path d="M3 17l4-4 4 4 4-8 6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="21" cy="15" r="2" fill="currentColor" opacity=".5"/><circle cx="3" cy="17" r="1.5" fill="currentColor" opacity=".35"/><path d="M3 20h18" stroke="currentColor" stroke-width="1" opacity=".2" stroke-linecap="round"/>' },

  { id: 'dsl-drive', label: 'DSL Drive', group: 'trading', svg: '<circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' },

  // [OMEGA Wave 1 UI 2026-05-15] Ω rune — position 4 (after DSL, before ARES).
  // Geometric capital omega: vertical legs + arching crown + horizontal base.
  // Inner subtle glow + outer halo dot evoke "alien intelligence" presence.
  // Personality-tinted via CSS hover/active states in app.css (.zd-item[data-id=omega]).
  { id: 'omega',      label: 'OMEGA',      group: 'trading',
    svg: '<circle cx="12" cy="12" r="10" fill="currentColor" opacity=".05"/><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="0.8" opacity=".4"/><path d="M7 19 L9 19 L9 15 C9 12 10 9 12 9 C14 9 15 12 15 15 L15 19 L17 19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="6.5" r="1.2" fill="currentColor" opacity=".7"/><circle cx="12" cy="12" r="2" fill="currentColor" opacity=".15"/>' },

  // [MultiExchange 2026-05-20] ₿ glyph — position 5 (after Omega, before ARES).
  // Bitcoin symbol on a hexagonal hub backdrop. Click → MultiExchangePage.
  // NOTE: This is the LEGACY initZeusDock path. Mirror entry MUST also exist
  // in client/src/components/layout/ZeusDock.tsx (React render path used by
  // PanelShell). Discovered 2026-05-21 — adding here alone leaves icon
  // invisible because ZeusDock.tsx has its OWN DOCK_ITEMS constant.
  { id: 'multi-exchange', label: 'MultiExchange', group: 'trading',
    svg: '<polygon points="12,2 21,7 21,17 12,22 3,17 3,7" fill="currentColor" opacity=".08"/><polygon points="12,2 21,7 21,17 12,22 3,17 3,7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M10 8h3.5c1.4 0 2.3.8 2.3 1.9 0 .9-.5 1.6-1.3 1.8.9.2 1.5 1 1.5 2 0 1.3-1 2.1-2.6 2.1H10V8zm1.3 3.3h1.9c.7 0 1.1-.4 1.1-1s-.4-1-1.1-1h-1.9v2zm0 3.4h2.1c.8 0 1.2-.4 1.2-1.1 0-.6-.4-1-1.2-1h-2.1v2.1z" fill="currentColor" stroke="none"/><line x1="12" y1="6.5" x2="12" y2="8" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><line x1="12" y1="16" x2="12" y2="17.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>' },

  { id: 'ares',       label: 'ARES',       group: 'trading',
    svg: '<path d="M12 1.5L4.5 6.5v5.5c0 4.8 3.1 9.8 7.5 11 4.4-1.2 7.5-6.2 7.5-11V6.5L12 1.5z" fill="currentColor" opacity=".1"/><path d="M12 1.5L4.5 6.5v5.5c0 4.8 3.1 9.8 7.5 11 4.4-1.2 7.5-6.2 7.5-11V6.5L12 1.5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M9 11.5l2 2 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' },

  // ── REVIEW / PERFORMANCE ──
  { id: 'postmortem', label: 'Post-Mortem', group: 'review',
    svg: '<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" fill="currentColor" opacity=".1"/><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M14 2v6h6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M9 13h6M9 17h4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>' },

  { id: 'pnllab',     label: 'PnL Lab',    group: 'review',
    svg: '<rect x="4" y="3" width="3" height="17" rx="1.5" fill="currentColor" opacity=".12"/><rect x="10.5" y="3" width="3" height="17" rx="1.5" fill="currentColor" opacity=".08"/><rect x="17" y="3" width="3" height="17" rx="1.5" fill="currentColor" opacity=".05"/><path d="M5.5 20V10M12 20V4M18.5 20v-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' },

  // ── INTELLIGENCE ──
  { id: 'aria',       label: 'ARIA',       group: 'intel',
    svg: '<ellipse cx="12" cy="12" rx="10" ry="6" fill="currentColor" opacity=".08"/><ellipse cx="12" cy="12" rx="10" ry="6" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="12" cy="12" r="3" fill="currentColor" opacity=".2"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.5"/><line x1="12" y1="6" x2="12" y2="2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><line x1="12" y1="22" x2="12" y2="18" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' },

  { id: 'nova',       label: 'Nova',       group: 'intel',
    svg: '<polygon points="12,2 15,9 22,9 16.5,14 18.5,21 12,17 5.5,21 7.5,14 2,9 9,9" fill="currentColor" opacity=".1"/><polygon points="12,2 15,9 22,9 16.5,14 18.5,21 12,17 5.5,21 7.5,14 2,9 9,9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><circle cx="12" cy="12" r="2" fill="currentColor" opacity=".35"/>' },

  { id: 'adaptive',   label: 'Adaptive',   group: 'intel',
    svg: '<circle cx="12" cy="12" r="10" fill="currentColor" opacity=".07"/><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 12s1.5-4 4-4 4 4 4 4-1.5 4-4 4-4-4-4-4" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="12" cy="12" r="1.5" fill="currentColor" opacity=".4"/>' },
  { id: 'theia',      label: 'THEIA',      group: 'intel',
    svg: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="0.8" opacity=".4"/><path d="M3 12 Q12 4 21 12 Q12 20 3 12 Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="12" cy="12" r="3.2" fill="currentColor" opacity=".15" stroke="currentColor" stroke-width="1.4"/><circle cx="12" cy="12" r="1" fill="currentColor"/>' },

  { id: 'flow',       label: 'Flow',       group: 'intel',
    svg: '<path d="M5 12h14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M14 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="5" cy="12" r="2.5" fill="currentColor" opacity=".15"/><circle cx="5" cy="12" r="2.5" fill="none" stroke="currentColor" stroke-width="1.2"/>' },

  { id: 'mtf',        label: 'MTF', group: 'intel',
    svg: '<path d="M3 3v18h18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M7 16l4-5 4 3 5-7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="7" cy="16" r="1.5" fill="currentColor" opacity=".35"/><circle cx="20" cy="7" r="1.5" fill="currentColor" opacity=".35"/>' },

  { id: 'teacher',    label: 'Teacher',    group: 'intel',
    svg: '<path d="M2 3h6a4 4 0 014 4v14a3 3 0 00-3-3H2z" fill="currentColor" opacity=".08"/><path d="M22 3h-6a4 4 0 00-4 4v14a3 3 0 013-3h7z" fill="currentColor" opacity=".08"/><path d="M2 3h6a4 4 0 014 4v14a3 3 0 00-3-3H2zM22 3h-6a4 4 0 00-4 4v14a3 3 0 013-3h7z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' },

  { id: 'sigreg',     label: 'Signals', group: 'intel',
    svg: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" fill="currentColor" opacity=".1"/><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" fill="none" stroke="currentColor" stroke-width="1.5"/><line x1="4" y1="22" x2="4" y2="15" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' },

  // [UI-COMPACT 2026-06-07] Mirror of ZeusDock.tsx entry (both lists must
  // stay in sync — documented 2026-05-21 gotcha).
  { id: 'liquidations', label: 'Liquidations', group: 'intel',
    svg: '<path d="M12 2.5s6.5 7.5 6.5 12.5a6.5 6.5 0 0 1-13 0C5.5 10 12 2.5 12 2.5z" fill="currentColor" opacity=".1"/><path d="M12 2.5s6.5 7.5 6.5 12.5a6.5 6.5 0 0 1-13 0C5.5 10 12 2.5 12 2.5z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M9 15a3 3 0 0 0 3 3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>' },

  // [UI-COMPACT 2026-06-13] Market Metrics page (BTC Market Metrics + Order Book +
  // S/R Levels). MIRROR entry also added in ZeusDock.tsx DOCK_ITEMS — both lists
  // must stay in sync (documented 2026-05-21 gotcha).
  { id: 'market-metrics', label: 'Metrics', group: 'intel',
    svg: '<path d="M3 21h18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><rect x="4" y="14" width="4" height="7" rx="1" fill="currentColor" opacity=".25"/><rect x="4" y="14" width="4" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="1.3"/><rect x="10" y="9" width="4" height="12" rx="1" fill="currentColor" opacity=".25"/><rect x="10" y="9" width="4" height="12" rx="1" fill="none" stroke="currentColor" stroke-width="1.3"/><rect x="16" y="5" width="4" height="16" rx="1" fill="currentColor" opacity=".25"/><rect x="16" y="5" width="4" height="16" rx="1" fill="none" stroke="currentColor" stroke-width="1.3"/>' },

  // ── REVIEW (cont.) ──
  { id: 'activity',   label: 'Activity',   group: 'review',
    svg: '<polyline points="22,12 18,12 15,21 9,3 6,12 2,12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="12" r="1.5" fill="currentColor" opacity=".3"/>' },

  // ── SYSTEM ──
  { id: 'aub',        label: 'Alien',      group: 'review',
    svg: '<path d="M12 2C8 2 4.5 5.5 4.5 10c0 2.5 1 4.5 2.5 6l-1 4 3.5-1.5c.8.3 1.6.5 2.5.5s1.7-.2 2.5-.5L18 20l-1-4c1.5-1.5 2.5-3.5 2.5-6C19.5 5.5 16 2 12 2z" fill="currentColor" opacity=".1"/><path d="M12 2C8 2 4.5 5.5 4.5 10c0 2.5 1 4.5 2.5 6l-1 4 3.5-1.5c.8.3 1.6.5 2.5.5s1.7-.2 2.5-.5L18 20l-1-4c1.5-1.5 2.5-3.5 2.5-6C19.5 5.5 16 2 12 2z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><circle cx="9" cy="9" r="1.5" fill="currentColor" opacity=".5"/><circle cx="15" cy="9" r="1.5" fill="currentColor" opacity=".5"/><path d="M9 13c1.5 1.5 4.5 1.5 6 0" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>' },

  // ── EXPANSION ──
  { id: 'more',       label: 'More',       group: 'expand',
    svg: '<circle cx="12" cy="5" r="2" fill="currentColor" opacity=".2"/><circle cx="12" cy="5" r="2" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="12" cy="12" r="2" fill="currentColor" opacity=".2"/><circle cx="12" cy="12" r="2" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="12" cy="19" r="2" fill="currentColor" opacity=".2"/><circle cx="12" cy="19" r="2" fill="none" stroke="currentColor" stroke-width="1.3"/>' },
];

// ── GROUP ORDER (for visual spacing) ──
export var DOCK_GROUPS: any[] = ['trading', 'review', 'intel', 'expand'];

// ── ENABLED DOCK IDS (modules with page view wired) ──────────
// Add ids here as each module gets its dedicated page view
export var DOCK_ENABLED: any[] = ['autotrade', 'grid', 'manual-trade', 'dsl', 'dsl-drive', 'omega', 'multi-exchange', 'ares', 'postmortem', 'pnllab', 'aria', 'nova', 'adaptive', 'flow', 'mtf', 'teacher', 'sigreg', 'liquidations', 'market-metrics', 'activity', 'aub'];

// ── Z-glyph "Coming Soon" toast (UI-POLISH-1 2026-05-13) ──────
// Operator-approved dedicated brand-aligned overlay (NU emoji).
// Z rune SVG sharp angular, cyan brand, Orbitron 900, glow pulse.
// [UI-POLISH-1 REACT-FIX 2026-05-14] Exported pentru React PanelShell
// handleDockClick — previously `if (id==='more') return` silently
// exited, never showed overlay în React UI. Legacy initZeusDock
// branch still uses local reference at line 136 (no behavior change).
export function _zComingSoon(): void {
  let t = document.getElementById('z-coming-soon-toast') as any;
  if (!t) {
    t = document.createElement('div');
    t.id = 'z-coming-soon-toast';
    t.className = 'z-coming-soon';
    t.innerHTML =
      '<span class="z-cs-badge">' +
        '<svg class="z-cs-glyph" viewBox="0 0 32 32" width="20" height="20">' +
          '<path d="M9 8 H23 L9 24 H23" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>' +
        '</svg>' +
      '</span>' +
      '<span class="z-cs-textwrap">' +
        '<span class="z-cs-text">COMING SOON</span>' +
        '<span class="z-cs-sub">new powers incoming</span>' +
      '</span>';
    document.body.appendChild(t);
  }
  t.style.display = 'flex';
  t.style.opacity = '1';
  clearTimeout(t._zcsT);
  t._zcsT = setTimeout(() => {
    t.style.opacity = '0';
    setTimeout(() => { t.style.display = 'none'; }, 300);
  }, 3000);
}

// ── RENDER ─────────────────────────────────────────────────────
export function initZeusDock(): void {
  var dock = document.getElementById('zeus-dock');
  if (!dock) return;
  if (dock.children.length > 0) return; // already rendered

  var lastGroup = '';
  for (var i = 0; i < DOCK_ITEMS.length; i++) {
    var item = DOCK_ITEMS[i];

    // Group separator (extra gap via CSS class)
    if (lastGroup && item.group !== lastGroup) {
      var sep = document.createElement('div');
      sep.className = 'zd-sep';
      dock.appendChild(sep);
    }
    lastGroup = item.group;

    var enabled = DOCK_ENABLED.indexOf(item.id) !== -1;
    var el = document.createElement('div');
    el.className = 'zd-item' + (enabled ? '' : ' zd-disabled');
    el.setAttribute('data-dock', item.id);
    el.innerHTML =
      '<div class="zd-icon"><svg viewBox="0 0 24 24" width="24" height="24">' + item.svg + '</svg></div>' +
      '<span class="zd-label">' + item.label + '</span>';
    dock.appendChild(el);
  }

  // ── Delegated click handler ──
  dock.addEventListener('click', function(e: any) {
    var item = e.target.closest('.zd-item');
    if (!item) return;

    var dockId = item.getAttribute('data-dock');

    // Disabled icons -> dedicated Z-glyph Coming Soon toast (UI-POLISH-1)
    if (item.classList.contains('zd-disabled')) {
      _zComingSoon();
      return;
    }

    // Set active state — exactly one icon active at a time
    var allItems = dock!.querySelectorAll('.zd-item');
    for (var i = 0; i < allItems.length; i++) {
      allItems[i].classList.remove('active');
    }
    item.classList.add('active');

    // Delegate to page view system
    openPageView(dockId);
  });
}

// ── Clear active state (called by pageview on close) ──────────
export function dockClearActive(): void {
  var dock = document.getElementById('zeus-dock');
  if (!dock) return;
  var allItems = dock.querySelectorAll('.zd-item');
  for (var i = 0; i < allItems.length; i++) {
    allItems[i].classList.remove('active');
  }
}
