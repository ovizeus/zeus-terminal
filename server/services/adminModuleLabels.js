'use strict';
// [b481 2026-12-04] Unde ruleaza AutoTrade si Brain — doar pentru eticheta din Admin → Modules.
// Inainte se citeau doar steagurile „mari" (SERVER_AT / SERVER_BRAIN), care n-au fost aprinse niciodata,
// asa ca panoul arata „client" in timp ce serverul facea treaba prin portitele DEMO/TESTNET.
function moduleLocations(MF) {
    const f = MF || {};
    const atServer = !!(f.SERVER_AT || f.SERVER_AT_FULL_OWNERSHIP || f.SERVER_AT_DEMO || f.SERVER_AT_TESTNET);
    const brainServer = !!(f.SERVER_BRAIN || f.SERVER_BRAIN_DEMO);
    return {
        at: { location: atServer ? 'server' : (f.CLIENT_AT ? 'client' : 'off'), state: atServer || f.CLIENT_AT ? 'ok' : 'off' },
        brain: { location: brainServer ? 'server' : (f.CLIENT_BRAIN ? 'client' : 'off'), state: brainServer || f.CLIENT_BRAIN ? 'ok' : 'off' },
    };
}
module.exports = { moduleLocations };
