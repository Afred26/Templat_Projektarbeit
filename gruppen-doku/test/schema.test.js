'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ladeLogik } = require('./hilfen/laden');

const { Schema } = ladeLogik();

test('Tabellenblätter und Spalten entsprechen Konzept Abschnitt 4', () => {
  assert.deepEqual(Schema.kopfzeile('gruppen'),
    ['E-Mail', 'Name', 'Beschreibung', 'Aliasse', 'Anzahl direkter Mitglieder', 'Zuletzt geprüft']);
  assert.deepEqual(Schema.kopfzeile('mitgliedschaften'), ['Gruppe', 'Mitglied', 'Typ', 'Rolle', 'Status']);
  assert.deepEqual(Schema.kopfzeile('nutzer'), ['E-Mail', 'Name', 'Gesperrt']);
  assert.deepEqual(Schema.kopfzeile('aenderungsverlauf'), ['Zeitpunkt', 'Art', 'Gruppe', 'Mitglied']);
  assert.deepEqual(Schema.HAUPTTABELLEN.map((k) => Schema.tabelle(k).blatt),
    ['Gruppen', 'Mitgliedschaften', 'Nutzer', 'Änderungsverlauf', 'Meta']);
});

test('Hin- und Rückumwandlung einer Gruppe', () => {
  const zeit = new Date('2026-11-23T08:00:00Z');
  const g = { email: 'a@x', name: 'A', beschreibung: '=1+1', aliasse: ['b@x', 'c@x'], anzahl: 4, zuletztGeprueft: zeit };
  const zeile = Schema.zuZeile('gruppen', g);
  assert.deepEqual(zeile, ['a@x', 'A', '=1+1', 'b@x, c@x', 4, zeit]);
  assert.deepEqual(Schema.ausZeile('gruppen', zeile), g);
});

test('Leere Werte', () => {
  const g = Schema.ausZeile('gruppen', ['a@x', '', '', '', '', '']);
  assert.deepEqual(g.aliasse, []);
  assert.equal(g.anzahl, null);
  assert.equal(g.zuletztGeprueft, null);
});

test('Gesperrt als ja/nein', () => {
  assert.deepEqual(Schema.zuZeile('nutzer', { email: 'a', name: 'A', gesperrt: true }), ['a', 'A', 'ja']);
  assert.equal(Schema.ausZeile('nutzer', ['a', 'A', 'nein']).gesperrt, false);
  assert.equal(Schema.ausZeile('nutzer', ['a', 'A', true]).gesperrt, true);
});

test('Textspalten sind als Nur-Text formatiert (Schutz vor Formeln)', () => {
  assert.deepEqual(Schema.zahlenformate('gruppen'), ['@', '@', '@', '@', '0', 'yyyy-mm-dd hh:mm:ss']);
});

test('Meta als Schlüssel-Wert-Tabelle', () => {
  const t = new Date('2026-11-23T08:00:00Z');
  const meta = { [Schema.META.LETZTER_ABGLEICH]: t, [Schema.META.LETZTER_VOLLABGLEICH]: t, [Schema.META.LETZTER_PROTOKOLLEINTRAG]: t };
  const zeilen = Schema.metaZuZeilen(meta);
  assert.equal(zeilen.length, 3);
  assert.deepEqual(Schema.metaAusZeilen(zeilen), meta);
});
