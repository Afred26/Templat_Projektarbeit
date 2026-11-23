'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ladeLogik, konfig } = require('./hilfen/laden');
const { fakeVerzeichnis, fakeAblage, fakeZustand, fakeUhr } = require('./hilfen/fakes');
const daten = require('./testdaten');

const { Abgleichlauf, Schema } = ladeLogik();
const D = daten.D;
const START = new Date('2026-11-23T10:00:00Z');

function dienste(ablage, verzeichnisOptionen) {
  return {
    verzeichnis: fakeVerzeichnis(daten, verzeichnisOptionen),
    ablage: ablage || fakeAblage(),
    zustand: fakeZustand()
  };
}

/** Wiederholt Ausführungen wie die Fortsetzungs-Trigger, bis der Lauf fertig ist. */
function bisFertig(d, k, uhr, maxAusfuehrungen) {
  let lauf = Abgleichlauf.neu('erstimport', START);
  d.zustand.speichern(lauf);
  let ausfuehrungen = 0;
  let fehler = 0;
  while (lauf.phase !== 'fertig') {
    if (++ausfuehrungen > (maxAusfuehrungen || 100)) throw new Error('Lauf endet nicht');
    try {
      lauf = Abgleichlauf.ausfuehren(d.zustand.gespeichert, d, k, uhr);
    } catch (e) {
      fehler++;
      lauf = Abgleichlauf.nachFehler(d.zustand.gespeichert, k).lauf;
      d.zustand.speichern(lauf);
    }
  }
  return { lauf, ausfuehrungen, fehler };
}

function ergebnisTabellen(ablage) {
  return {
    gruppen: Schema.ausZeilen('gruppen', ablage.tabellen.gruppen),
    mitgliedschaften: Schema.ausZeilen('mitgliedschaften', ablage.tabellen.mitgliedschaften),
    nutzer: Schema.ausZeilen('nutzer', ablage.tabellen.nutzer)
  };
}

/** Wie ergebnisTabellen, aber ohne Zeitstempel (hängen von der Uhr ab). */
function inhalt(ablage) {
  const t = ergebnisTabellen(ablage);
  t.gruppen = t.gruppen.map((g) => Object.assign({}, g, { zuletztGeprueft: null }));
  return t;
}

test('Erstimport in einem Durchlauf: alle Gruppen, Mitgliedschaften, vorkommende Personen', () => {
  const d = dienste();
  const { lauf, ausfuehrungen } = bisFertig(d, konfig(), fakeUhr(1));
  assert.equal(lauf.phase, 'fertig');
  assert.equal(ausfuehrungen, 1);

  const t = ergebnisTabellen(d.ablage);
  assert.equal(t.gruppen.length, 6);
  assert.ok(t.gruppen.every((g) => g.zuletztGeprueft instanceof Date));
  assert.ok(t.gruppen.some((g) => g.email === `g.zyklus-b@${D}`), 'Gruppenadresse klein geschrieben');

  const m = t.mitgliedschaften.map((x) => [x.gruppe, x.mitglied, x.typ, x.rolle]);
  assert.deepEqual(m, [
    [`g.alle@${D}`, `*@${D}`, 'Alle Nutzer', 'Mitglied'],
    [`g.finanzen@${D}`, `erika@${D}`, 'Person', 'Mitglied'],
    [`g.finanzen@${D}`, 'kassenpruefer@gmail.com', 'Extern', 'Mitglied'],
    [`g.finanzen@${D}`, `max@${D}`, 'Person', 'Inhaber'],
    [`g.it@${D}`, 'extern-gruppe@example.org', 'Gruppe', 'Mitglied'],
    [`g.it@${D}`, `ida@${D}`, 'Person', 'Manager'],
    [`g.vorstand@${D}`, `g.finanzen@${D}`, 'Gruppe', 'Mitglied'],
    [`g.vorstand@${D}`, `g.it@${D}`, 'Gruppe', 'Mitglied'],
    [`g.zyklus-a@${D}`, `g.zyklus-b@${D}`, 'Gruppe', 'Mitglied'],
    [`g.zyklus-b@${D}`, `g.zyklus-a@${D}`, 'Gruppe', 'Mitglied']
  ]);

  // Nur vorkommende Personen; gesperrtes Konto bleibt und ist gekennzeichnet.
  assert.deepEqual(t.nutzer, [
    { email: `erika@${D}`, name: 'Erika Beispiel', gesperrt: true },
    { email: `ida@${D}`, name: 'Ida IT', gesperrt: false },
    { email: `max@${D}`, name: 'Max Muster', gesperrt: false }
  ]);

  // Meta: Protokollauswertung ab Laufbeginn, Abgleichzeit = Commitzeit
  const meta = d.ablage.tabellen.meta;
  assert.equal(meta[Schema.META.LETZTER_PROTOKOLLEINTRAG].toISOString(), START.toISOString());
  assert.ok(meta[Schema.META.LETZTER_ABGLEICH] instanceof Date);
  assert.equal(meta[Schema.META.LETZTER_ABGLEICH].getTime(), meta[Schema.META.LETZTER_VOLLABGLEICH].getTime());

  // Zwischenablage geleert
  assert.equal(d.ablage.tabellen.zwischenGruppen.length, 0);
  assert.equal(d.ablage.tabellen.zwischenMitgliedschaften.length, 0);
});

test('Ganz oder gar nicht: Meta wird zuletzt geschrieben, Haupttabellen erst im Commit', () => {
  const d = dienste();
  bisFertig(d, konfig(), fakeUhr(1));
  const p = d.ablage.protokoll.map((e) => e.slice(0, 2).join(':'));
  const ersterErsatz = p.findIndex((e) => e.startsWith('ersetzen'));
  const letztesAnhaengen = p.map((e) => e.startsWith('anhaengen')).lastIndexOf(true);
  assert.ok(letztesAnhaengen < ersterErsatz, 'Haupttabellen erst nach dem Lesen aller Daten');
  assert.ok(p.indexOf('meta') > p.lastIndexOf('ersetzen:nutzer'), 'Meta nach den Daten');
});

test('Fortsetzbar: knappes Zeitbudget ergibt mehrere Ausführungen mit identischem Ergebnis', () => {
  const referenz = dienste();
  bisFertig(referenz, konfig(), fakeUhr(1));

  const d = dienste();
  // Jedes Ablesen der Uhr kostet 1 s, Budget 3 s -> nur wenige Schritte pro Ausführung.
  const k = konfig({ LAUFZEIT_BUDGET_MS: 3000, COMMIT_RESERVE_MS: 1000 });
  const { ausfuehrungen } = bisFertig(d, k, fakeUhr(1000));
  assert.ok(ausfuehrungen > 3, 'mehrere Ausführungen: ' + ausfuehrungen);
  assert.deepEqual(inhalt(d.ablage), inhalt(referenz.ablage));
});

test('Commit beginnt nicht ohne ausreichende Restzeit', () => {
  const d = dienste();
  const k = konfig({ LAUFZEIT_BUDGET_MS: 10000, COMMIT_RESERVE_MS: 9500 });
  let lauf = Abgleichlauf.neu('erstimport', START);
  // Uhr läuft 1 s je Ablesen: Spätestens nach dem ersten Schritt ist die Reserve unterschritten.
  for (let i = 0; i < 50 && lauf.phase !== 'commit'; i++) lauf = Abgleichlauf.ausfuehren(lauf, d, k, fakeUhr(1000));
  assert.equal(lauf.phase, 'commit');
  lauf = Abgleichlauf.ausfuehren(lauf, d, k, fakeUhr(1000));
  assert.equal(lauf.phase, 'commit');
  assert.equal(lauf.commitBegonnen, false);
  assert.equal(d.ablage.tabellen.gruppen, undefined, 'Haupttabellen unberührt');
});

test('Abbruch nach dem Anhängen, vor dem Speichern: keine doppelten Zeilen nach Fortsetzung', () => {
  const referenz = dienste();
  bisFertig(referenz, konfig(), fakeUhr(1));

  // Bei jedem 4. Anhängen bricht die Ausführung ab, nachdem die Zeilen geschrieben wurden.
  let anhaengen = 0;
  const ablage = fakeAblage((name) => {
    if (name === 'nachAnhaengen' && ++anhaengen % 4 === 0) throw new Error('Simulierter Abbruch');
  });
  const d = dienste(ablage);
  const { fehler } = bisFertig(d, konfig({ MAX_FEHLVERSUCHE: 99 }), fakeUhr(1));
  assert.ok(fehler > 0);
  assert.deepEqual(inhalt(d.ablage), inhalt(referenz.ablage));
});

test('Abbruch mitten im Commit: Commit wird wiederholt, Ergebnis vollständig', () => {
  const referenz = dienste();
  bisFertig(referenz, konfig(), fakeUhr(1));

  let einmal = true;
  const ablage = fakeAblage((name) => {
    if (name === 'vorErsetzen:nutzer' && einmal) { einmal = false; throw new Error('Simulierter Abbruch im Commit'); }
  });
  const d = dienste(ablage);
  const { fehler } = bisFertig(d, konfig(), fakeUhr(1));
  assert.equal(fehler, 1);
  assert.deepEqual(inhalt(d.ablage), inhalt(referenz.ablage));
  assert.ok(d.ablage.tabellen.meta);
});

test('Fehler vor dem Commit: alter Datenstand bleibt erhalten', () => {
  const ablage = fakeAblage();
  ablage.tabellen.gruppen = [['alt@x', 'Alt', '', '', 1, '']];
  const d = dienste(ablage);
  d.verzeichnis.mitglieder = () => { throw new Error('API nicht erreichbar'); };
  const lauf = Abgleichlauf.neu('erstimport', START);
  assert.throws(() => Abgleichlauf.ausfuehren(lauf, d, konfig(), fakeUhr(1)), /API nicht erreichbar/);
  assert.deepEqual(ablage.tabellen.gruppen, [['alt@x', 'Alt', '', '', 1, '']]);
  assert.equal(ablage.tabellen.meta, undefined);
  assert.equal(d.zustand.gespeichert.phase, 'mitglieder', 'Fortschritt bis zum Fehler bleibt gespeichert');
});

test('Gruppe während des Laufs gelöscht: entfällt aus dem Ergebnis', () => {
  const d = dienste(null, { geloescht: [`g.it@${D}`] });
  bisFertig(d, konfig(), fakeUhr(1));
  const t = ergebnisTabellen(d.ablage);
  assert.ok(!t.gruppen.some((g) => g.email === `g.it@${D}`));
  assert.ok(!t.mitgliedschaften.some((m) => m.gruppe === `g.it@${D}`));
  assert.ok(!t.nutzer.some((n) => n.email === `ida@${D}`), 'Ida kommt nur in g.it@ vor');
});

test('Fehlversuche: Abbruch nach Maximum, aber nie nach begonnenem Commit', () => {
  const k = konfig({ MAX_FEHLVERSUCHE: 3 });
  let l = Abgleichlauf.neu('erstimport', START);
  l = Abgleichlauf.nachFehler(l, k).lauf;
  l = Abgleichlauf.nachFehler(l, k).lauf;
  assert.equal(Abgleichlauf.nachFehler(l, k).abbrechen, true);
  l.commitBegonnen = true;
  assert.equal(Abgleichlauf.nachFehler(l, k).abbrechen, false);
});

test('Zu alter Lauf wird verworfen, außer der Commit hat begonnen', () => {
  const k = konfig({ LAUF_MAX_ALTER_STUNDEN: 24 });
  const l = Abgleichlauf.neu('erstimport', START);
  assert.equal(Abgleichlauf.istZuAlt(l, new Date('2026-11-24T09:00:00Z'), k), false);
  assert.equal(Abgleichlauf.istZuAlt(l, new Date('2026-11-24T11:00:00Z'), k), true);
  l.commitBegonnen = true;
  assert.equal(Abgleichlauf.istZuAlt(l, new Date('2026-11-30T11:00:00Z'), k), false);
});

test('Erfolgreicher Schritt setzt Fehlversuche zurück', () => {
  const d = dienste();
  const l = Abgleichlauf.neu('erstimport', START);
  l.fehlversuche = 2;
  const k = konfig({ LAUFZEIT_BUDGET_MS: 1500, COMMIT_RESERVE_MS: 0 });
  const neu = Abgleichlauf.ausfuehren(l, d, k, fakeUhr(1000));
  assert.equal(neu.fehlversuche, 0);
});
