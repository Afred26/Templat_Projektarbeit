/**
 * Auswertung der Protokolleinträge für die API-Klärung (Konzept Abschnitt 5.5).
 *
 * Fasst die Aktivitäten der Reports API nach Anwendung, Ereignistyp und
 * Ereignisname zusammen. Einträge, die einen der Testbegriffe enthalten
 * (z. B. Adresse der Testgruppe), werden zusätzlich einzeln aufgeführt.
 *
 * Reine Logik: keine Aufrufe von Google-Diensten.
 */
var Diagnose = (function () {
  'use strict';

  var MAX_AKTEURE = 10;

  function parameterWert(p) {
    if (!p) return '';
    if (p.value !== undefined && p.value !== null) return String(p.value);
    if (p.intValue !== undefined && p.intValue !== null) return String(p.intValue);
    if (p.boolValue !== undefined && p.boolValue !== null) return String(p.boolValue);
    if (p.multiValue) return p.multiValue.join('|');
    if (p.multiIntValue) return p.multiIntValue.join('|');
    if (p.messageValue) return JSON.stringify(p.messageValue);
    if (p.multiMessageValue) return JSON.stringify(p.multiMessageValue);
    return '';
  }

  function parameterText(parameter) {
    return (parameter || []).map(function (p) { return p.name + '=' + parameterWert(p); }).join(', ');
  }

  /**
   * Die Anwendung 'admin' protokolliert alle Admin-Aktionen. Dort werden nur
   * Ereignisse mit Gruppenbezug betrachtet. Alle anderen Anwendungen
   * (groups, groups_enterprise) betreffen ohnehin Gruppen.
   */
  function istGruppenbezogen(anwendung, ereignis) {
    if (anwendung !== 'admin') return true;
    if (/GROUP/i.test(ereignis.type || '') || /GROUP/i.test(ereignis.name || '')) return true;
    return (ereignis.parameters || []).some(function (p) { return /GROUP/i.test(p.name || ''); });
  }

  function frueher(a, b) {
    if (!a) return b;
    if (!b) return a;
    return Date.parse(a) <= Date.parse(b) ? a : b;
  }

  function spaeter(a, b) {
    if (!a) return b;
    if (!b) return a;
    return Date.parse(a) >= Date.parse(b) ? a : b;
  }

  function hinzufuegenEindeutig(liste, wert, max) {
    if (liste.indexOf(wert) < 0 && (!max || liste.length < max)) liste.push(wert);
  }

  function akteurVon(aktivitaet) {
    var a = aktivitaet.actor || {};
    return a.email || a.profileId || a.callerType || '?';
  }

  /**
   * @param {Array<{anwendung:string, aktivitaeten?:Array, fehler?:string}>} daten
   * @param {{testbegriffe?:string[], beispiele?:number}} optionen
   */
  function zusammenfassen(daten, optionen) {
    var opt = optionen || {};
    var begriffe = (opt.testbegriffe || [])
      .map(function (b) { return String(b).trim().toLowerCase(); }).filter(Boolean);
    var maxBeispiele = opt.beispiele || 3;
    var ergebnis = { anwendungen: [], testbegriffe: begriffe, testtreffer: [] };

    daten.forEach(function (d) {
      var a = {
        anwendung: d.anwendung,
        fehler: d.fehler || null,
        aktivitaeten: 0,
        ereignisse: 0,
        aeltester: null,
        juengster: null,
        gruppen: []
      };
      var index = {};

      (d.aktivitaeten || []).forEach(function (akt) {
        var zeit = (akt.id && akt.id.time) || '';
        var akteur = akteurVon(akt);
        var gezaehlt = false;

        (akt.events || []).forEach(function (ev) {
          if (!istGruppenbezogen(d.anwendung, ev)) return;
          if (!gezaehlt) {
            a.aktivitaeten++;
            a.aeltester = frueher(a.aeltester, zeit);
            a.juengster = spaeter(a.juengster, zeit);
            gezaehlt = true;
          }
          a.ereignisse++;

          var schluessel = (ev.type || '') + '\u0000' + (ev.name || '');
          var e = index[schluessel];
          if (!e) {
            e = index[schluessel] = {
              typ: ev.type || '', name: ev.name || '', anzahl: 0, erster: null, letzter: null,
              parameterNamen: [], akteure: [], beispiele: []
            };
          }
          e.anzahl++;
          e.erster = frueher(e.erster, zeit);
          e.letzter = spaeter(e.letzter, zeit);
          (ev.parameters || []).forEach(function (p) { hinzufuegenEindeutig(e.parameterNamen, p.name); });
          hinzufuegenEindeutig(e.akteure, akteur, MAX_AKTEURE);
          var parameter = parameterText(ev.parameters);
          if (e.beispiele.length < maxBeispiele) {
            e.beispiele.push({ zeit: zeit, akteur: akteur, parameter: parameter });
          }

          if (begriffe.length) {
            var heuhaufen = (parameter + ' ' + akteur).toLowerCase();
            var treffer = begriffe.filter(function (b) { return heuhaufen.indexOf(b) >= 0; });
            if (treffer.length) {
              ergebnis.testtreffer.push({
                anwendung: d.anwendung, zeit: zeit, akteur: akteur, typ: ev.type || '',
                name: ev.name || '', parameter: parameter, begriffe: treffer
              });
            }
          }
        });
      });

      a.gruppen = Object.keys(index).map(function (k) { return index[k]; }).sort(function (x, y) {
        return x.typ < y.typ ? -1 : x.typ > y.typ ? 1 : (x.name < y.name ? -1 : x.name > y.name ? 1 : 0);
      });
      ergebnis.anwendungen.push(a);
    });

    ergebnis.testtreffer.sort(function (x, y) { return Date.parse(x.zeit) - Date.parse(y.zeit); });
    return ergebnis;
  }

  function minutenSeit(iso, jetzt) {
    if (!iso) return null;
    return Math.round((jetzt.getTime() - Date.parse(iso)) / 60000);
  }

  /**
   * Erzeugt lesbare Textblöcke für das Ausführungsprotokoll (ein Block je Abschnitt).
   * @param {Object} z Ergebnis von zusammenfassen()
   * @param {{jetzt:Date, start:Date, ende:Date}} optionen
   * @return {string[]}
   */
  function alsText(z, optionen) {
    var bloecke = [];
    bloecke.push([
      '=== Diagnose Protokolle (Konzept 5.5) ===',
      'Zeitraum: ' + optionen.start.toISOString() + ' bis ' + optionen.ende.toISOString(),
      'Anwendungen: ' + z.anwendungen.map(function (a) { return a.anwendung; }).join(', '),
      'Testbegriffe: ' + (z.testbegriffe.length ? z.testbegriffe.join(', ') : '(keine, KONFIG.DIAGNOSE.TESTBEGRIFFE)')
    ].join('\n'));

    z.anwendungen.forEach(function (a) {
      var zeilen = ['--- Anwendung: ' + a.anwendung + ' ---'];
      if (a.fehler) {
        zeilen.push('FEHLER beim Abruf: ' + a.fehler);
        bloecke.push(zeilen.join('\n'));
        return;
      }
      zeilen.push('Aktivitäten mit Gruppenbezug: ' + a.aktivitaeten + ', Ereignisse: ' + a.ereignisse);
      if (a.juengster) {
        zeilen.push('Ältester Eintrag: ' + a.aeltester);
        zeilen.push('Jüngster Eintrag: ' + a.juengster + ' (vor ' + minutenSeit(a.juengster, optionen.jetzt) + ' Minuten)');
      }
      a.gruppen.forEach(function (e) {
        zeilen.push('');
        zeilen.push('* ' + (e.typ || '(ohne Typ)') + ' / ' + e.name + ': ' + e.anzahl + 'x, ' + e.erster + ' bis ' + e.letzter);
        zeilen.push('  Parameter: ' + (e.parameterNamen.join(', ') || '-'));
        zeilen.push('  Akteure: ' + e.akteure.join(', '));
        e.beispiele.forEach(function (b) {
          zeilen.push('  Beispiel ' + b.zeit + ' von ' + b.akteur + ': ' + b.parameter);
        });
      });
      bloecke.push(zeilen.join('\n'));
    });

    var test = ['--- Treffer zu den Testbegriffen ---'];
    if (!z.testbegriffe.length) {
      test.push('Keine Testbegriffe gesetzt.');
    } else if (!z.testtreffer.length) {
      test.push('KEINE Treffer. Entweder ist die Teständerung (noch) nicht protokolliert oder sie erscheint unter anderen Parametern (z. B. IDs statt Adressen).');
    } else {
      z.testtreffer.forEach(function (t) {
        test.push(t.zeit + ' | ' + t.anwendung + ' | ' + (t.typ || '-') + ' / ' + t.name +
          ' | Akteur: ' + t.akteur + ' (vor ' + minutenSeit(t.zeit, optionen.jetzt) + ' Min.)' +
          '\n    ' + t.parameter);
      });
    }
    bloecke.push(test.join('\n'));
    return bloecke;
  }

  return {
    parameterWert: parameterWert,
    istGruppenbezogen: istGruppenbezogen,
    zusammenfassen: zusammenfassen,
    alsText: alsText
  };
})();
