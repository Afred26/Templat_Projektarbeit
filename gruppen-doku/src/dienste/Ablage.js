/**
 * Zugriff auf die Datenablage (Google Sheet, Konzept Abschnitt 4).
 *
 * Alle Lese- und Schreibzugriffe erfolgen gebündelt über getValues/setValues
 * auf ganze Bereiche, nie zellenweise.
 * Texte werden als Nur-Text formatiert, damit Inhalte wie „=…“ oder „+…“ in
 * Beschreibungen nicht als Formel ausgewertet werden.
 */
var Ablage = (function () {
  'use strict';

  var sheetCache_ = null;

  function sheet_() {
    if (sheetCache_) return sheetCache_;
    if (!KONFIG.SHEET_ID) {
      throw new Error('KONFIG.SHEET_ID ist leer. Bitte zuerst einrichtenDatenablage() ausführen und die ID eintragen.');
    }
    sheetCache_ = SpreadsheetApp.openById(KONFIG.SHEET_ID);
    return sheetCache_;
  }

  function blatt_(schluessel, anlegen) {
    var def = Schema.tabelle(schluessel);
    var ss = sheet_();
    var sh = ss.getSheetByName(def.blatt);
    if (!sh && anlegen) {
      sh = ss.insertSheet(def.blatt);
      kopfSchreiben_(sh, schluessel);
      if (def.zwischenablage) sh.hideSheet();
    }
    return sh;
  }

  function kopfSchreiben_(sh, schluessel) {
    var kopf = Schema.kopfzeile(schluessel);
    sh.getRange(1, 1, 1, kopf.length).setValues([kopf]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }

  function zeilenSicherstellen_(sh, letzteZeile) {
    var vorhanden = sh.getMaxRows();
    if (vorhanden < letzteZeile) sh.insertRowsAfter(vorhanden, letzteZeile - vorhanden);
  }

  function schreiben_(sh, schluessel, ersteZeile, zeilen) {
    if (!zeilen.length) return;
    var spalten = Schema.kopfzeile(schluessel).length;
    zeilenSicherstellen_(sh, ersteZeile + zeilen.length - 1);
    var formate = Schema.zahlenformate(schluessel);
    var bereich = sh.getRange(ersteZeile, 1, zeilen.length, spalten);
    bereich.setNumberFormats(zeilen.map(function () { return formate; }));
    bereich.setValues(zeilen);
  }

  function datenLesen_(schluessel) {
    var sh = blatt_(schluessel, false);
    if (!sh) return [];
    var letzte = sh.getLastRow();
    if (letzte < 2) return [];
    return sh.getRange(2, 1, letzte - 1, Schema.kopfzeile(schluessel).length).getValues();
  }

  function datenErsetzen_(schluessel, zeilen) {
    var sh = blatt_(schluessel, true);
    var spalten = Schema.kopfzeile(schluessel).length;
    var letzte = sh.getLastRow();
    if (letzte > 1) sh.getRange(2, 1, letzte - 1, spalten).clearContent();
    schreiben_(sh, schluessel, 2, zeilen);
  }

  /**
   * Legt alle Tabellenblätter mit Kopfzeile an, sofern sie fehlen.
   * @param {Spreadsheet=} ss optional ein gerade neu angelegtes Sheet
   */
  function einrichten(ss) {
    if (ss) sheetCache_ = ss;
    var s = sheet_();
    s.setSpreadsheetTimeZone('Europe/Berlin');
    Schema.HAUPTTABELLEN.forEach(function (k) { blatt_(k, true); });
    // Leeres Standardblatt eines neuen Sheets entfernen.
    s.getSheets().forEach(function (sh) {
      var istEigenes = Schema.HAUPTTABELLEN.concat(Schema.ZWISCHENTABELLEN).some(function (k) {
        return Schema.tabelle(k).blatt === sh.getName();
      });
      if (!istEigenes && sh.getLastRow() === 0 && s.getSheets().length > 1) s.deleteSheet(sh);
    });
    return s.getUrl();
  }

  function zwischenablageVorbereiten() {
    Schema.ZWISCHENTABELLEN.forEach(function (k) { datenErsetzen_(k, []); });
  }

  function zwischenablageAnhaengen(schluessel, zeilen) {
    var sh = blatt_(schluessel, true);
    schreiben_(sh, schluessel, sh.getLastRow() + 1, zeilen);
  }

  function zwischenablageLesen(schluessel) {
    return datenLesen_(schluessel);
  }

  /** Entfernt Zeilen jenseits des bestätigten Stands (Reste eines abgebrochenen Schritts). */
  function zwischenablageKuerzen(stand) {
    Object.keys(stand).forEach(function (schluessel) {
      var sh = blatt_(schluessel, true);
      var bestaetigt = stand[schluessel];
      var letzte = sh.getLastRow();
      var ueberzaehlig = letzte - 1 - bestaetigt;
      if (ueberzaehlig > 0) {
        sh.getRange(bestaetigt + 2, 1, ueberzaehlig, Schema.kopfzeile(schluessel).length).clearContent();
      }
    });
  }

  function zwischenablageLeeren() {
    Schema.ZWISCHENTABELLEN.forEach(function (k) {
      if (blatt_(k, false)) datenErsetzen_(k, []);
    });
  }

  /** Ersetzt die Haupttabellen vollständig. Meta wird separat und zuletzt geschrieben. */
  function tabellenErsetzen(tabellen) {
    Object.keys(tabellen).forEach(function (k) { datenErsetzen_(k, tabellen[k]); });
    SpreadsheetApp.flush();
  }

  function metaLesen() {
    if (!KONFIG.SHEET_ID) return {};
    return Schema.metaAusZeilen(datenLesen_('meta'));
  }

  function metaSchreiben(meta) {
    datenErsetzen_('meta', Schema.metaZuZeilen(meta));
    SpreadsheetApp.flush();
  }

  return {
    einrichten: einrichten,
    zwischenablageVorbereiten: zwischenablageVorbereiten,
    zwischenablageAnhaengen: zwischenablageAnhaengen,
    zwischenablageLesen: zwischenablageLesen,
    zwischenablageKuerzen: zwischenablageKuerzen,
    zwischenablageLeeren: zwischenablageLeeren,
    tabellenErsetzen: tabellenErsetzen,
    metaLesen: metaLesen,
    metaSchreiben: metaSchreiben
  };
})();
