/**
 * Lädt Config.js und alle Dateien aus src/logik so, wie Apps Script sie lädt:
 * als Skripte in einen gemeinsamen globalen Kontext, ohne Module und ohne Build-Schritt.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = path.join(__dirname, '..', '..', 'src');
const LOGIK = path.join(SRC, 'logik');

function logikDateien() {
  return fs.readdirSync(LOGIK).filter((f) => f.endsWith('.js')).sort().map((f) => path.join(LOGIK, f));
}

function ladeLogik() {
  for (const datei of [path.join(SRC, 'Config.js'), ...logikDateien()]) {
    vm.runInThisContext(fs.readFileSync(datei, 'utf8'), { filename: datei });
  }
  return {
    KONFIG: globalThis.KONFIG,
    Schema: globalThis.Schema,
    Import: globalThis.Import,
    Abgleichlauf: globalThis.Abgleichlauf,
    Wiederholung: globalThis.Wiederholung,
    Diagnose: globalThis.Diagnose
  };
}

/** Tiefe Kopie der Konfiguration mit Überschreibungen. */
function konfig(ueberschreibungen) {
  return Object.assign(JSON.parse(JSON.stringify(globalThis.KONFIG)), ueberschreibungen || {});
}

module.exports = { ladeLogik, logikDateien, konfig, SRC };
