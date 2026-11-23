'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ladeLogik, logikDateien, SRC } = require('./hilfen/laden');

const { Wiederholung } = ladeLogik();

const GOOGLE_DIENSTE = /\b(SpreadsheetApp|AdminDirectory|AdminReports|PropertiesService|LockService|ScriptApp|Session|Utilities|HtmlService|UrlFetchApp|DriveApp|Logger|CacheService)\b/;

test('Logik-Dateien verwenden keine Google-Dienste', () => {
  for (const datei of logikDateien()) {
    const code = fs.readFileSync(datei, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, GOOGLE_DIENSTE, path.basename(datei));
  }
});

test('Manifest: nur Lese-Scopes für Admin-APIs, Web App nur Domain, Ausführung als Bereitsteller', () => {
  const m = JSON.parse(fs.readFileSync(path.join(SRC, 'appsscript.json'), 'utf8'));
  const admin = m.oauthScopes.filter((s) => s.includes('/admin.'));
  assert.ok(admin.length > 0);
  assert.ok(admin.every((s) => s.endsWith('.readonly')), admin.join(', '));
  assert.equal(m.webapp.access, 'DOMAIN');
  assert.equal(m.webapp.executeAs, 'USER_DEPLOYING');
  assert.equal(m.runtimeVersion, 'V8');
});

test('Betriebsfunktionen sind gegen Aufruf aus der Web App geschützt', () => {
  const code = fs.readFileSync(path.join(SRC, 'Einstieg.js'), 'utf8');
  const funktionen = [...code.matchAll(/^function (\w+)\(\)\s*\{([\s\S]*?)^\}/gm)];
  for (const [, name, rumpf] of funktionen) {
    if (name.endsWith('_') || name === 'syncFortsetzen') continue;
    assert.match(rumpf, /pruefeBetreiber_\(\)/, name);
  }
});

test('Wiederholung: vorübergehende Fehler werden wiederholt, andere nicht', () => {
  let versuche = 0;
  const wartezeiten = [];
  const ergebnis = Wiederholung.ausfuehren(() => {
    if (++versuche < 3) throw new Error('Rate Limit Exceeded');
    return 'ok';
  }, { warte: (ms) => wartezeiten.push(ms), zufall: () => 0 });
  assert.equal(ergebnis, 'ok');
  assert.deepEqual(wartezeiten, [1000, 2000]);

  versuche = 0;
  assert.throws(() => Wiederholung.ausfuehren(() => { versuche++; throw new Error('Not Authorized'); }, { warte: () => {} }));
  assert.equal(versuche, 1);

  assert.throws(() => Wiederholung.ausfuehren(() => { throw new Error('Backend Error'); }, { warte: () => {}, versuche: 2 }), /Backend Error/);
  assert.equal(Wiederholung.istNichtGefunden(new Error('API call to directory.members.list failed with error: Resource Not Found: groupKey')), true);
});
