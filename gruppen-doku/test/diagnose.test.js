'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ladeLogik } = require('./hilfen/laden');

const { Diagnose } = ladeLogik();

function akt(zeit, akteur, events) {
  return { id: { time: zeit }, actor: { email: akteur }, events };
}

const DATEN = [
  {
    anwendung: 'admin',
    aktivitaeten: [
      akt('2026-11-20T10:00:00.000Z', 'admin@stuv-mannheim.de', [{
        type: 'GROUP_SETTINGS', name: 'ADD_GROUP_MEMBER',
        parameters: [{ name: 'USER_EMAIL', value: 'max@stuv-mannheim.de' }, { name: 'GROUP_EMAIL', value: 'g.test@stuv-mannheim.de' }]
      }]),
      akt('2026-11-21T10:00:00.000Z', 'admin@stuv-mannheim.de', [{
        type: 'GROUP_SETTINGS', name: 'ADD_GROUP_MEMBER',
        parameters: [{ name: 'USER_EMAIL', value: 'ida@stuv-mannheim.de' }, { name: 'GROUP_EMAIL', value: 'g.it@stuv-mannheim.de' }]
      }]),
      // Ohne Gruppenbezug: wird ignoriert
      akt('2026-11-21T11:00:00.000Z', 'admin@stuv-mannheim.de', [{
        type: 'USER_SETTINGS', name: 'CHANGE_PASSWORD', parameters: [{ name: 'USER_EMAIL', value: 'x@stuv-mannheim.de' }]
      }])
    ]
  },
  {
    anwendung: 'groups_enterprise',
    aktivitaeten: [
      akt('2026-11-22T09:00:00.000Z', 'inhaber@stuv-mannheim.de', [{
        type: 'moderator_action', name: 'remove_member',
        parameters: [{ name: 'group_id', value: 'G.Test@stuv-mannheim.de' }, { name: 'member_id', value: 'max@stuv-mannheim.de' },
          { name: 'member_role', multiValue: ['MEMBER'] }]
      }])
    ]
  },
  { anwendung: 'groups', fehler: 'Invalid application' }
];

test('Gruppierung nach Anwendung, Typ und Ereignisname; admin nur mit Gruppenbezug', () => {
  const z = Diagnose.zusammenfassen(DATEN, { beispiele: 1 });
  const admin = z.anwendungen.find((a) => a.anwendung === 'admin');
  assert.equal(admin.aktivitaeten, 2);
  assert.equal(admin.gruppen.length, 1);
  const e = admin.gruppen[0];
  assert.equal(e.name, 'ADD_GROUP_MEMBER');
  assert.equal(e.anzahl, 2);
  assert.equal(e.erster, '2026-11-20T10:00:00.000Z');
  assert.equal(e.letzter, '2026-11-21T10:00:00.000Z');
  assert.deepEqual(e.parameterNamen, ['USER_EMAIL', 'GROUP_EMAIL']);
  assert.equal(e.beispiele.length, 1);
  assert.equal(admin.juengster, '2026-11-21T10:00:00.000Z');
});

test('Testbegriffe finden Änderungen in allen Anwendungen, unabhängig von Groß-/Kleinschreibung', () => {
  const z = Diagnose.zusammenfassen(DATEN, { testbegriffe: ['g.test@stuv-mannheim.de'] });
  assert.deepEqual(z.testtreffer.map((t) => [t.anwendung, t.name, t.akteur]), [
    ['admin', 'ADD_GROUP_MEMBER', 'admin@stuv-mannheim.de'],
    ['groups_enterprise', 'remove_member', 'inhaber@stuv-mannheim.de']
  ]);
});

test('Fehler einer Anwendung wird ausgewiesen, Text enthält alle Abschnitte', () => {
  const z = Diagnose.zusammenfassen(DATEN, { testbegriffe: ['nichtvorhanden@x'] });
  const text = Diagnose.alsText(z, {
    jetzt: new Date('2026-11-23T10:00:00Z'),
    start: new Date('2026-11-16T10:00:00Z'),
    ende: new Date('2026-11-23T10:00:00Z')
  }).join('\n');
  assert.match(text, /Anwendung: groups ---\nFEHLER beim Abruf: Invalid application/);
  assert.match(text, /\* moderator_action \/ remove_member: 1x/);
  assert.match(text, /member_role=MEMBER/);
  assert.match(text, /KEINE Treffer/);
  assert.match(text, /vor 1500 Minuten/);
});

test('Parameterwerte aller Arten', () => {
  assert.equal(Diagnose.parameterWert({ intValue: '5' }), '5');
  assert.equal(Diagnose.parameterWert({ boolValue: false }), 'false');
  assert.equal(Diagnose.parameterWert({ multiValue: ['a', 'b'] }), 'a|b');
});
