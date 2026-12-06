'use strict';
// [b521] Mesajele DSL de pe server rotunjeau la 2 zecimale: pe monede mici cardul arata
// „Restored from DB — PL=$0.05" in loc de $0.04655. Doar textul — valorile nu se ating.
const serverDSL = require('../../server/services/serverDSL');

const DOGE = { seq: 9521001, userId: 1, symbol: 'DOGEUSDT', side: 'LONG', price: 0.04652, sl: 0.0458, tp: 0.04747 };
const BTC = { seq: 9521002, userId: 1, symbol: 'BTCUSDT', side: 'LONG', price: 44772.25, sl: 44000, tp: 45685.6 };
const P = { openDslPct: 0.35, pivotLeftPct: 0.5, pivotRightPct: 0.4, impulseVPct: 0.2 };
afterEach(() => { serverDSL.detach(DOGE.seq); serverDSL.detach(BTC.seq); });

test('restaurare pe moneda mica: pretul intreg, nu $0.05', () => {
    const s = serverDSL.attach(DOGE, P, { active: true, pivotLeft: 0.04655, pivotRight: 0.047, impulseVal: 0.04707, currentSL: 0.04655 });
    expect(s.log[s.log.length - 1].msg).toMatch(/PL=\$0\.04655\b/);
    expect(s.pivotLeft).toBe(0.04655); // valoarea neatinsa
});

test('activare pe moneda mica: PL/PR/IV cu zecimalele care conteaza', () => {
    serverDSL.attach(DOGE, P);
    serverDSL.tick(DOGE.seq, 0.04681);
    const msg = serverDSL.getState(DOGE.seq).lastLog; // getState expune doar ultimul mesaj
    expect(msg).toMatch(/activated/);
    expect(msg).toMatch(/@\$0\.04681 /);
    expect(msg).not.toMatch(/\$0\.05\b/);
});

test('BTC ramane cu 2 zecimale', () => {
    const s = serverDSL.attach(BTC, P, { active: true, pivotLeft: 45023.4, pivotRight: 45470.01, impulseVal: 45521.51, currentSL: 45023.4 });
    expect(s.log[s.log.length - 1].msg).toMatch(/PL=\$45023\.40\b/);
});
