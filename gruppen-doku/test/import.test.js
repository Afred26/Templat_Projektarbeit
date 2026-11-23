'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ladeLogik, konfig } = require('./hilfen/laden');
const daten = require('./testdaten');

const { Import, Schema } = ladeLogik();
const K = konfig();
const D = daten.D;

function kontext() {
  const gruppen = daten.gruppen.map(Import.gruppeAusApi);
  const nutzer = daten.nutzer.map(Import.nutzerAusApi);
  return { aliasIndex: Import.aliasIndex(gruppen, nutzer), konfig: K };
}

test('Gruppe: Adresse klein geschrieben, Aliasse, Anzahl als Zahl', () => {
  const g = Import.gruppeAusApi({
    email: ' G.Finanzen@STUV-Mannheim.de ', name: 'Finanzen', description: 'x',
    aliases: ['Fin@stuv-mannheim.de'], nonEditableAliases: ['fin@stuv-mannheim.de', 'g.finanzen@test.stuv-mannheim.de'],
    directMembersCount: '3'
  });
  assert.equal(g.email, `g.finanzen@${D}`);
  assert.deepEqual(g.aliasse, [`fin@${D}`, `g.finanzen@test.${D}`]);
  assert.equal(g.anzahl, 3);
});

test('Nutzer: Name, Sperrstatus, Aliasse', () => {
  const n = Import.nutzerAusApi(daten.nutzer[1]);
  assert.equal(n.email, `erika@${D}`);
  assert.equal(n.name, 'Erika Beispiel');
  assert.equal(n.gesperrt, true);
});

test('Sonderfall Alias: Mitglied mit Alias-Adresse wird auf primäre Adresse abgebildet', () => {
  const m = Import.mitgliedAusApi(`g.finanzen@${D}`, { email: `Max.Muster@${D}`, type: 'USER', role: 'OWNER' }, kontext());
  assert.equal(m.mitglied, `max@${D}`);
  assert.equal(m.typ, Schema.TYP.PERSON);
  assert.equal(m.rolle, Schema.ROLLE.INHABER);
});

test('Sonderfall Alias: Untergruppe mit Alias-Adresse wird auf primäre Adresse abgebildet', () => {
  const m = Import.mitgliedAusApi(`g.vorstand@${D}`, { email: `finanzen@${D}`, type: 'GROUP' }, kontext());
  assert.equal(m.mitglied, `g.finanzen@${D}`);
  assert.equal(m.typ, Schema.TYP.GRUPPE);
  assert.equal(m.rolle, Schema.ROLLE.MITGLIED);
});

test('Sonderfall Alle Nutzer der Domain: Typ und Kennung', () => {
  const m = Import.mitgliedAusApi(`g.alle@${D}`, { id: 'C0abc', type: 'CUSTOMER', role: 'MEMBER' }, kontext());
  assert.equal(m.typ, Schema.TYP.ALLE_NUTZER);
  assert.equal(m.mitglied, `*@${D}`);
});

test('Sonderfall Externe: fremde Domain oder API-Typ EXTERNAL', () => {
  const k = kontext();
  assert.equal(Import.mitgliedAusApi(`g.x@${D}`, { email: 'a@gmail.com', type: 'USER' }, k).typ, Schema.TYP.EXTERN);
  assert.equal(Import.mitgliedAusApi(`g.x@${D}`, { email: 'b@example.org', type: 'EXTERNAL' }, k).typ, Schema.TYP.EXTERN);
  assert.equal(Import.mitgliedAusApi(`g.x@${D}`, { email: `c@${D}`, type: 'USER' }, k).typ, Schema.TYP.PERSON);
});

test('Weitere Domains gelten als intern', () => {
  const k = { aliasIndex: {}, konfig: konfig({ WEITERE_DOMAINS: ['Alt.Example.org'] }) };
  assert.equal(Import.mitgliedAusApi(`g.x@${D}`, { email: 'a@alt.example.org', type: 'USER' }, k).typ, Schema.TYP.PERSON);
});

test('Sonderfall Gruppe außerhalb der Domain als Mitglied bleibt Typ Gruppe', () => {
  const m = Import.mitgliedAusApi(`g.it@${D}`, { email: 'extern-gruppe@example.org', type: 'GROUP' }, kontext());
  assert.equal(m.typ, Schema.TYP.GRUPPE);
});

test('Rollen werden übersetzt, Status übernommen', () => {
  const k = kontext();
  assert.equal(Import.mitgliedAusApi('g', { email: `a@${D}`, type: 'USER', role: 'MANAGER' }, k).rolle, 'Manager');
  assert.equal(Import.mitgliedAusApi('g', { email: `a@${D}`, type: 'USER', role: 'owner' }, k).rolle, 'Inhaber');
  assert.equal(Import.mitgliedAusApi('g', { email: `a@${D}`, type: 'USER' }, k).rolle, 'Mitglied');
  assert.equal(Import.mitgliedAusApi('g', { email: `a@${D}`, type: 'USER', status: 'SUSPENDED' }, k).status, 'SUSPENDED');
});

test('Doppelte Einträge (primär und Alias) werden zusammengeführt, höchste Rolle bleibt', () => {
  const liste = Import.mitgliedschaftenBereinigen([
    { gruppe: 'g2', mitglied: 'b', rolle: 'Mitglied' },
    { gruppe: 'g1', mitglied: 'a', rolle: 'Mitglied' },
    { gruppe: 'g1', mitglied: 'a', rolle: 'Inhaber' },
    { gruppe: 'g1', mitglied: 'a', rolle: 'Manager' }
  ]);
  assert.deepEqual(liste.map((m) => [m.gruppe, m.mitglied, m.rolle]), [['g1', 'a', 'Inhaber'], ['g2', 'b', 'Mitglied']]);
});

test('Nutzer-Tabelle enthält nur vorkommende Personen, ohne Aliasse, gesperrte bleiben', () => {
  const nutzer = daten.nutzer.map(Import.nutzerAusApi);
  const ms = [
    { gruppe: 'g', mitglied: `max@${D}`, typ: 'Person' },
    { gruppe: 'g', mitglied: `erika@${D}`, typ: 'Person' },
    { gruppe: 'g', mitglied: `ida@${D}`, typ: 'Gruppe' }
  ];
  const ergebnis = Import.nutzerFuerAblage(nutzer, ms);
  assert.deepEqual(ergebnis, [
    { email: `erika@${D}`, name: 'Erika Beispiel', gesperrt: true },
    { email: `max@${D}`, name: 'Max Muster', gesperrt: false }
  ]);
});

test('Datenstand: gelöschte Gruppen entfallen samt Mitgliedschaften', () => {
  const zeit = new Date('2026-11-23T12:00:00Z');
  const stand = Import.datenstandBilden(
    [{ email: 'a', aliasse: [] }, { email: 'b', aliasse: [] }],
    [],
    [{ gruppe: 'a', mitglied: 'x', rolle: 'Mitglied' }, { gruppe: 'b', mitglied: 'y', rolle: 'Mitglied' }],
    ['b'],
    zeit);
  assert.deepEqual(stand.gruppen.map((g) => g.email), ['a']);
  assert.equal(stand.gruppen[0].zuletztGeprueft, zeit);
  assert.deepEqual(stand.mitgliedschaften.map((m) => m.gruppe), ['a']);
});
