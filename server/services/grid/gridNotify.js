'use strict';
// [b515] Notificarile Zeus Grid pe telefon (fel nou „grid" in notifyEvents, bifa „Zeus Grid" in Alerts).
// Doar ce conteaza: oprirea botului si iesirea/revenirea in interval. Umplerile NU (ar fi prea multe).
const _envName = (e) => (e === 'testnet' ? 'TESTNET' : e === 'live' ? 'LIVE' : 'DEMO');
const _px = (p) => { const n = Number(p); return !Number.isFinite(n) ? '' : n >= 1000 ? n.toLocaleString('en-US', { maximumFractionDigits: 0 }) : n >= 1 ? n.toFixed(2) : n.toFixed(4); };

const STOP_TEXT = {
    stop_loss: (p) => `stopped by its stop-loss at ${_px(p)}`,
    take_profit: (p) => `stopped by its take-profit at ${_px(p)}`,
    liquidated: (p) => `liquidated at ${_px(p)} — margin lost`,
    closed_on_exchange: () => 'position closed on Binance (stop, take-profit, liquidation or by hand) — grid stopped',
    kill_switch: () => 'stopped by the kill switch — orders cancelled',
};

function send(row, text, now) {
    try { return require('../notifyEvents').push(row.user_id, 'grid', `${row.symbol} (${_envName(row.env)}): ${text}`, now); } catch (_) { return false; }
}

/** Oprire din motiv „important" (nu cea ceruta de user din panou — acolo e deja in fata). */
function stopped(row, reason, price, now) {
    const f = STOP_TEXT[reason];
    if (f) send(row, f(price), now);
}

/**
 * Iesirea din interval: o notificare la iesire, una la revenire. `state.oor` tine ultima parte
 * ('above' | 'below' | null). Intoarce true daca starea s-a schimbat (de salvat).
 */
function range(row, state, p, price, now) {
    const lower = Number(p.lower), upper = Number(p.upper);
    if (!(price > 0)) return false;
    const side = price > upper ? 'above' : price < lower ? 'below' : null;
    const prev = state.oor || null;
    if (side === prev) return false;
    state.oor = side;
    if (side) send(row, `left the grid range (${side} ${_px(side === 'above' ? upper : lower)}) — no new fills until the price comes back`, now);
    else send(row, `back in range at ${_px(price)} — the grid trades again`, now);
    return true;
}

module.exports = { stopped, range, send };
