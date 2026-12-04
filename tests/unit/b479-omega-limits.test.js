'use strict';
// [b479] OMEGA: rezumatul de stiri la 2 h (nu 30 min) si refuzurile Groq lasa urma in jurnal.
const fs = require('fs');
const path = require('path');

test('news brief runs every 2 hours', () => {
    const src = fs.readFileSync(path.join(__dirname, '../../server/services/newsFeed.js'), 'utf8');
    expect(src).toMatch(/const BRIEF_MS = 2 \* 60 \* 60_000;/);
});

test('a provider refusal is logged on both chat paths, at most once a minute', () => {
    const src = fs.readFileSync(path.join(__dirname, '../../server/services/ml/_voice/llmClient.js'), 'utf8');
    expect((src.match(/_logRefusal\(res\.status, provider\.name, 'chat'\)/g) || []).length).toBe(1);
    expect((src.match(/_logRefusal\(res\.status, provider\.name, 'stream'\)/g) || []).length).toBe(1);
    expect(src).toMatch(/now - _lastRefusalLog < 60_000/);
});
