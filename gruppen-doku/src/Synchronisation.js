/**
 * Steuerung der Abgleichläufe in Apps Script: Sperre, Zustand, Fortsetzungs-Trigger,
 * Fehlerverhalten. Die eigentliche Ablauflogik steckt in logik/Abgleichlauf.js.
 */
var Synchronisation = (function () {
  'use strict';

  var LAUF_SCHLUESSEL = 'ABGLEICH_LAUF';
  var FORTSETZUNG_HANDLER = 'syncFortsetzen';
  var SPERRE_WARTEN_MS = 30 * 1000;

  function eigenschaften_() {
    return PropertiesService.getScriptProperties();
  }

  function laufLaden() {
    var text = eigenschaften_().getProperty(LAUF_SCHLUESSEL);
    return text ? JSON.parse(text) : null;
  }

  function laufSpeichern_(lauf) {
    eigenschaften_().setProperty(LAUF_SCHLUESSEL, JSON.stringify(lauf));
  }

  function laufLoeschen_() {
    eigenschaften_().deleteProperty(LAUF_SCHLUESSEL);
  }

  function fortsetzungLoeschen_() {
    ScriptApp.getProjectTriggers().forEach(function (t) {
      if (t.getHandlerFunction() === FORTSETZUNG_HANDLER) ScriptApp.deleteTrigger(t);
    });
  }

  function fortsetzungPlanen_() {
    fortsetzungLoeschen_();
    ScriptApp.newTrigger(FORTSETZUNG_HANDLER).timeBased().after(KONFIG.FORTSETZUNG_NACH_MS).create();
  }

  /** Führt fn unter der Skriptsperre aus. Verhindert parallele Läufe. */
  function mitSperre_(fn) {
    var sperre = LockService.getScriptLock();
    if (!sperre.tryLock(SPERRE_WARTEN_MS)) return { gesperrt: true };
    try {
      return { gesperrt: false, ergebnis: fn() };
    } finally {
      sperre.releaseLock();
    }
  }

  function dienste_() {
    return {
      verzeichnis: Verzeichnis,
      ablage: Ablage,
      zustand: { speichern: laufSpeichern_ }
    };
  }

  /** Verwirft einen Lauf. Der Datenstand in den Haupttabellen bleibt unverändert. */
  function verwerfen_() {
    laufLoeschen_();
    fortsetzungLoeschen_();
    try {
      Ablage.zwischenablageLeeren();
    } catch (e) {
      console.warn('Zwischenablage konnte nicht geleert werden: ' + e.message);
    }
  }

  function weiterfuehren_(lauf) {
    if (Abgleichlauf.istZuAlt(lauf, new Date(), KONFIG)) {
      verwerfen_();
      throw new Error('Lauf vom ' + lauf.gestartet + ' war älter als ' + KONFIG.LAUF_MAX_ALTER_STUNDEN +
        ' Stunden und wurde verworfen. Der Datenstand ist unverändert.');
    }
    try {
      var l = Abgleichlauf.ausfuehren(lauf, dienste_(), KONFIG, function () { return Date.now(); });
      if (l.phase === Abgleichlauf.PHASE.FERTIG) {
        laufLoeschen_();
        fortsetzungLoeschen_();
        console.log('Lauf abgeschlossen. ' + Abgleichlauf.beschreiben(l));
      } else {
        fortsetzungPlanen_();
        console.log('Zeitbudget erreicht, Fortsetzung geplant. ' + Abgleichlauf.beschreiben(l));
      }
      return Abgleichlauf.beschreiben(l);
    } catch (e) {
      // Maßgeblich ist der zuletzt gespeicherte Zustand, nicht der im Speicher.
      var f = Abgleichlauf.nachFehler(laufLaden() || lauf, KONFIG);
      if (f.abbrechen) {
        verwerfen_();
        throw new Error('Lauf nach ' + f.lauf.fehlversuche + ' Fehlversuchen verworfen. ' +
          'Der Datenstand ist unverändert. Letzter Fehler: ' + e.message);
      }
      laufSpeichern_(f.lauf);
      fortsetzungPlanen_();
      // Erneut werfen, damit Apps Script den Fehler meldet (E-Mail an den Trigger-Inhaber).
      throw e;
    }
  }

  function erstimportStarten() {
    var r = mitSperre_(function () {
      if (laufLaden()) {
        throw new Error('Es ist bereits ein Lauf aktiv. Status mit syncStatus() prüfen.');
      }
      var meta = Ablage.metaLesen();
      if (meta[Schema.META.LETZTER_ABGLEICH]) {
        throw new Error('Der Erstimport wurde bereits durchgeführt (' + meta[Schema.META.LETZTER_ABGLEICH] +
          '). Weitere Abgleiche folgen ab Phase 2.');
      }
      Ablage.einrichten();
      Ablage.zwischenablageVorbereiten();
      var lauf = Abgleichlauf.neu('erstimport', new Date());
      laufSpeichern_(lauf);
      return weiterfuehren_(lauf);
    });
    if (r.gesperrt) throw new Error('Ein anderer Lauf ist gerade aktiv. Bitte später erneut versuchen.');
    return r.ergebnis;
  }

  function fortsetzen() {
    var r = mitSperre_(function () {
      var lauf = laufLaden();
      if (!lauf) {
        fortsetzungLoeschen_();
        return 'Kein Lauf aktiv.';
      }
      return weiterfuehren_(lauf);
    });
    if (r.gesperrt) {
      console.log('Fortsetzung übersprungen: Ein anderer Lauf hält die Sperre.');
      return null;
    }
    return r.ergebnis;
  }

  function abbrechen() {
    var r = mitSperre_(function () {
      var lauf = laufLaden();
      if (!lauf) return 'Kein Lauf aktiv.';
      if (lauf.commitBegonnen) {
        throw new Error('Der Commit hat begonnen. Ein Abbruch würde einen halben Datenstand hinterlassen. ' +
          'Bitte syncFortsetzen() ausführen.');
      }
      verwerfen_();
      return 'Lauf verworfen. Der Datenstand ist unverändert.';
    });
    if (r.gesperrt) throw new Error('Ein Lauf ist gerade aktiv. Bitte später erneut versuchen.');
    return r.ergebnis;
  }

  return {
    laufLaden: laufLaden,
    erstimportStarten: erstimportStarten,
    fortsetzen: fortsetzen,
    abbrechen: abbrechen
  };
})();
