/**
 * Zentrale Einstellungen der Gruppen-Doku.
 *
 * Alle Werte, die sich je nach Betrieb ändern können, stehen hier.
 * Die offenen Punkte aus Konzept Abschnitt 11 sind als Schalter abgebildet.
 * Standardwerte entsprechen den Annahmen bzw. Vorschlägen des Konzepts.
 *
 * Diese Datei enthält nur Daten und keine Aufrufe von Google-Diensten.
 * Sie wird deshalb auch von den lokalen Node-Tests geladen.
 */
var KONFIG = {
  // Primäre Domain. Konten dieser Domain gelten als intern.
  DOMAIN: 'stuv-mannheim.de',

  // Weitere Domains (z. B. Domain-Aliasse), deren Adressen ebenfalls als intern gelten.
  WEITERE_DOMAINS: [],

  // Rollengruppen (Konzept Abschnitt 2.1). Mitgliedschaft direkt oder über Untergruppen.
  ROLLENGRUPPEN: {
    VOLLZUGRIFF: ['g.vorsitz@stuv-mannheim.de', 'g.it-admin@stuv-mannheim.de'],
    REFERATSLEITUNG: ['g.referatsleitungen@stuv-mannheim.de']
  },

  // ID des Google Sheets (Datenablage, Konzept Abschnitt 4).
  // Leer lassen und einrichtenDatenablage() ausführen, um ein neues Sheet anzulegen.
  SHEET_ID: '',

  // ---- Offene Punkte (Konzept Abschnitt 11) ----

  // Offener Punkt 1: Button „manueller Abgleich“ für Vollzugriff.
  MANUELLER_ABGLEICH_ERLAUBT: true,

  // Offener Punkt 2: Zählt Mitgliedschaft über Untergruppen von g.referatsleitungen@?
  REFERATSLEITUNG_VERSCHACHTELT: true,

  // Offener Punkt 3: Mitgliederzahl für Standard-Nutzer anzeigen?
  MITGLIEDERZAHL_FUER_STANDARD: false,

  // Offener Punkt 4: Intervall des Vollabgleichs in Tagen.
  VOLLABGLEICH_INTERVALL_TAGE: 7,

  // Offener Punkt 5: 'protokolle' = täglicher Abgleich über die Reports API,
  //                  'voll'       = täglicher Vollabgleich ohne Reports API.
  ABGLEICH_MODUS: 'protokolle',

  // ---- Technische Grenzen der Läufe ----

  // Arbeitszeit pro Ausführung. Apps Script bricht nach 6 Minuten ab.
  LAUFZEIT_BUDGET_MS: 4.5 * 60 * 1000,

  // Mindestens so viel Restzeit muss vorhanden sein, bevor das Schreiben
  // der Ergebnisse (Commit) beginnt.
  COMMIT_RESERVE_MS: 90 * 1000,

  // Abstand bis zur automatischen Fortsetzung eines unterbrochenen Laufs.
  FORTSETZUNG_NACH_MS: 60 * 1000,

  // Nach so vielen Fehlern in Folge wird ein Lauf verworfen (Datenstand bleibt unverändert).
  MAX_FEHLVERSUCHE: 5,

  // Ein Lauf, der nach dieser Zeit noch nicht fertig ist, wird verworfen und neu begonnen.
  LAUF_MAX_ALTER_STUNDEN: 24,

  // ---- Diagnose der Protokolle (Konzept Abschnitt 5.5) ----
  DIAGNOSE: {
    // Zeitraum in Tagen.
    TAGE: 7,
    // Ausgewertete Anwendungen der Reports API.
    ANWENDUNGEN: ['admin', 'groups', 'groups_enterprise'],
    // Suchbegriffe für die Teständerung (z. B. Adresse der Testgruppe und des Testmitglieds).
    // Treffer werden einzeln mit allen Parametern ausgegeben.
    TESTBEGRIFFE: [],
    // Beispiele pro Ereignis in der Übersicht.
    BEISPIELE_PRO_EREIGNIS: 3
  }
};
