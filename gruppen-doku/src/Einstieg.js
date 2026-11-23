/**
 * Einstiegspunkte für den Betrieb im Apps-Script-Editor (als it@) und für Trigger.
 *
 * WICHTIG zur Sicherheit: Jede globale Funktion ohne „_“ am Ende kann aus der
 * Web App per google.script.run von jedem angemeldeten Domain-Nutzer aufgerufen
 * werden, und sie läuft dann als it@. Deshalb prüfen alle Betriebsfunktionen
 * mit pruefeBetreiber_(), dass sie wirklich von it@ selbst gestartet wurden.
 * Ausnahme ist syncFortsetzen(): Der Trigger hat keinen aktiven Nutzer, und
 * die Funktion setzt nur einen bereits laufenden Abgleich fort.
 */

function pruefeBetreiber_() {
  var aktiv = String(Session.getActiveUser().getEmail() || '').toLowerCase();
  var effektiv = String(Session.getEffectiveUser().getEmail() || '').toLowerCase();
  if (!aktiv || aktiv !== effektiv) {
    throw new Error('Diese Funktion darf nur im Skripteditor vom Ausführungskonto gestartet werden.');
  }
}

/**
 * Legt die Datenablage an (falls KONFIG.SHEET_ID leer ist) bzw. ergänzt fehlende Tabellenblätter.
 */
function einrichtenDatenablage() {
  pruefeBetreiber_();
  if (!KONFIG.SHEET_ID) {
    var ss = SpreadsheetApp.create('Gruppen-Doku StuV – Datenablage');
    var url = Ablage.einrichten(ss);
    console.log('Neues Sheet angelegt.\nBitte diese ID in KONFIG.SHEET_ID (Config.js) eintragen:\n' +
      ss.getId() + '\n' + url);
    return;
  }
  console.log('Tabellenblätter geprüft bzw. angelegt: ' + Ablage.einrichten());
}

/**
 * Diagnose für Konzept Abschnitt 5.5: gibt die Protokolleinträge der letzten
 * KONFIG.DIAGNOSE.TAGE Tage zu Gruppen und Mitgliedschaften aus, gruppiert
 * nach Anwendung und Ereignisname. Ausgabe im Ausführungsprotokoll.
 * Gibt bewusst nichts zurück, damit keine Protokolldaten an einen Browser gelangen.
 */
function diagnoseProtokolle() {
  pruefeBetreiber_();
  var k = KONFIG.DIAGNOSE;
  var ende = new Date();
  var start = new Date(ende.getTime() - k.TAGE * 24 * 3600 * 1000);
  var daten = k.ANWENDUNGEN.map(function (anwendung) {
    try {
      return { anwendung: anwendung, aktivitaeten: Berichte.aktivitaeten(anwendung, start, ende) };
    } catch (e) {
      return { anwendung: anwendung, fehler: String(e.message || e) };
    }
  });
  var zusammenfassung = Diagnose.zusammenfassen(daten, {
    testbegriffe: k.TESTBEGRIFFE,
    beispiele: k.BEISPIELE_PRO_EREIGNIS
  });
  Diagnose.alsText(zusammenfassung, { jetzt: new Date(), start: start, ende: ende })
    .forEach(function (block) { console.log(block); });
}

/** Startet den Erstimport (Konzept 5.1). Setzt sich bei Bedarf selbst per Trigger fort. */
function erstimportStarten() {
  pruefeBetreiber_();
  console.log(Synchronisation.erstimportStarten());
}

/** Handler des Fortsetzungs-Triggers. Kann auch manuell ausgeführt werden. */
function syncFortsetzen() {
  var ergebnis = Synchronisation.fortsetzen();
  if (ergebnis) console.log(ergebnis);
}

/** Zeigt den Zustand des laufenden Abgleichs und den Datenstand. */
function syncStatus() {
  pruefeBetreiber_();
  console.log('Lauf: ' + Abgleichlauf.beschreiben(Synchronisation.laufLaden()));
  var meta = Ablage.metaLesen();
  Object.keys(meta).forEach(function (k) { console.log(k + ': ' + meta[k]); });
}

/** Verwirft einen laufenden Abgleich vor dem Commit. Der Datenstand bleibt unverändert. */
function syncAbbrechen() {
  pruefeBetreiber_();
  console.log(Synchronisation.abbrechen());
}
