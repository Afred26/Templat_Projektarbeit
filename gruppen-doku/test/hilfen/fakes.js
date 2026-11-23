/**
 * Nachbildungen der Google-Dienste für die Tests der reinen Logik.
 */
'use strict';

/**
 * Directory API mit festen Daten.
 * @param {{gruppen:Array, nutzer:Array, mitglieder:Object<string,Array>}} daten
 */
function fakeVerzeichnis(daten, optionen) {
  const opt = Object.assign({ seitengroesse: 2 }, optionen);
  const aufrufe = [];
  function seite(liste, token) {
    const start = token ? Number(token) : 0;
    const ende = start + opt.seitengroesse;
    return { eintraege: liste.slice(start, ende), naechsteSeite: ende < liste.length ? String(ende) : null };
  }
  return {
    aufrufe,
    gruppenSeite(token) { aufrufe.push(['gruppenSeite', token]); return seite(daten.gruppen, token); },
    nutzerSeite(token) { aufrufe.push(['nutzerSeite', token]); return seite(daten.nutzer, token); },
    mitglieder(email) {
      aufrufe.push(['mitglieder', email]);
      if (opt.geloescht && opt.geloescht.includes(email)) return null;
      return (daten.mitglieder[email] || []).slice();
    }
  };
}

/**
 * Sheet im Speicher. `stoerung(name, zaehler)` kann einen Fehler werfen, um Abbrüche
 * an beliebiger Stelle nachzubilden. Bei 'nachAnhaengen' sind die Zeilen bereits
 * geschrieben, der Zustand aber noch nicht gespeichert.
 */
function fakeAblage(stoerung) {
  const tabellen = {};
  const protokoll = [];
  let zaehler = 0;
  function pruefe(name) {
    zaehler++;
    if (stoerung) stoerung(name, zaehler);
  }
  function t(k) { return tabellen[k] || (tabellen[k] = []); }
  return {
    tabellen,
    protokoll,
    zwischenablageAnhaengen(k, zeilen) {
      pruefe('vorAnhaengen');
      t(k).push(...zeilen.map((z) => z.slice()));
      protokoll.push(['anhaengen', k, zeilen.length]);
      pruefe('nachAnhaengen');
    },
    zwischenablageLesen(k) { return t(k).map((z) => z.slice()); },
    zwischenablageKuerzen(stand) {
      for (const k of Object.keys(stand)) t(k).length = Math.min(t(k).length, stand[k]);
    },
    zwischenablageLeeren() {
      for (const k of ['zwischenGruppen', 'zwischenNutzer', 'zwischenMitgliedschaften']) tabellen[k] = [];
      protokoll.push(['leeren']);
    },
    tabellenErsetzen(neu) {
      for (const k of Object.keys(neu)) {
        pruefe('vorErsetzen:' + k);
        tabellen[k] = neu[k].map((z) => z.slice());
        protokoll.push(['ersetzen', k]);
      }
    },
    metaSchreiben(meta) {
      pruefe('vorMeta');
      tabellen.meta = meta;
      protokoll.push(['meta']);
    }
  };
}

function fakeZustand() {
  const z = { gespeichert: null, anzahl: 0 };
  z.speichern = (lauf) => { z.gespeichert = JSON.parse(JSON.stringify(lauf)); z.anzahl++; };
  return z;
}

/** Uhr, die bei jedem Ablesen um `schritt` ms weiterläuft. */
function fakeUhr(schritt, start) {
  let jetzt = start || Date.parse('2026-11-23T10:00:00Z');
  return () => { const t = jetzt; jetzt += schritt; return t; };
}

module.exports = { fakeVerzeichnis, fakeAblage, fakeZustand, fakeUhr };
