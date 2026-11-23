/**
 * Tabellenstruktur der Datenablage (Konzept Abschnitt 4) und Umwandlung
 * zwischen Objekten und Tabellenzeilen.
 *
 * Reine Logik: keine Aufrufe von Google-Diensten.
 */
var Schema = (function () {
  'use strict';

  var TYP = { PERSON: 'Person', GRUPPE: 'Gruppe', EXTERN: 'Extern', ALLE_NUTZER: 'Alle Nutzer' };
  var ROLLE = { INHABER: 'Inhaber', MANAGER: 'Manager', MITGLIED: 'Mitglied' };
  var AENDERUNG = {
    GRUPPE_NEU: 'Gruppe neu',
    GRUPPE_GELOESCHT: 'Gruppe gelöscht',
    MITGLIED_HINZUGEFUEGT: 'Mitglied hinzugefügt',
    MITGLIED_ENTFERNT: 'Mitglied entfernt',
    ROLLE_GEAENDERT: 'Rolle geändert'
  };
  var META = {
    LETZTER_ABGLEICH: 'Letzter Abgleich',
    LETZTER_VOLLABGLEICH: 'Letzter Vollabgleich',
    LETZTER_PROTOKOLLEINTRAG: 'Zuletzt ausgewerteter Protokolleintrag'
  };

  // Spaltentypen: text, liste (kommagetrennt), zahl, datum, janein
  var GRUPPEN_SPALTEN = [
    ['email', 'E-Mail', 'text'],
    ['name', 'Name', 'text'],
    ['beschreibung', 'Beschreibung', 'text'],
    ['aliasse', 'Aliasse', 'liste'],
    ['anzahl', 'Anzahl direkter Mitglieder', 'zahl'],
    ['zuletztGeprueft', 'Zuletzt geprüft', 'datum']
  ];
  var MITGLIEDSCHAFTEN_SPALTEN = [
    ['gruppe', 'Gruppe', 'text'],
    ['mitglied', 'Mitglied', 'text'],
    ['typ', 'Typ', 'text'],
    ['rolle', 'Rolle', 'text'],
    ['status', 'Status', 'text']
  ];
  var NUTZER_SPALTEN = [
    ['email', 'E-Mail', 'text'],
    ['name', 'Name', 'text'],
    ['gesperrt', 'Gesperrt', 'janein']
  ];

  var TABELLEN = {
    gruppen: { blatt: 'Gruppen', spalten: GRUPPEN_SPALTEN },
    mitgliedschaften: { blatt: 'Mitgliedschaften', spalten: MITGLIEDSCHAFTEN_SPALTEN },
    nutzer: { blatt: 'Nutzer', spalten: NUTZER_SPALTEN },
    aenderungsverlauf: {
      blatt: 'Änderungsverlauf',
      spalten: [
        ['zeitpunkt', 'Zeitpunkt', 'datum'],
        ['art', 'Art', 'text'],
        ['gruppe', 'Gruppe', 'text'],
        ['mitglied', 'Mitglied', 'text']
      ]
    },
    meta: { blatt: 'Meta', spalten: [['schluessel', 'Schlüssel', 'text'], ['wert', 'Wert', 'datum']] },

    // Zwischenablage für fortsetzbare Läufe. Ausgeblendet, wird nach dem Commit geleert.
    zwischenGruppen: { blatt: '_Zwischenablage_Gruppen', spalten: GRUPPEN_SPALTEN, zwischenablage: true },
    zwischenNutzer: {
      blatt: '_Zwischenablage_Nutzer',
      spalten: NUTZER_SPALTEN.concat([['aliasse', 'Aliasse', 'liste']]),
      zwischenablage: true
    },
    zwischenMitgliedschaften: {
      blatt: '_Zwischenablage_Mitgliedschaften',
      spalten: MITGLIEDSCHAFTEN_SPALTEN,
      zwischenablage: true
    }
  };

  var HAUPTTABELLEN = ['gruppen', 'mitgliedschaften', 'nutzer', 'aenderungsverlauf', 'meta'];
  var ZWISCHENTABELLEN = ['zwischenGruppen', 'zwischenNutzer', 'zwischenMitgliedschaften'];

  var ZAHLENFORMATE = {
    text: '@',
    liste: '@',
    janein: '@',
    zahl: '0',
    datum: 'yyyy-mm-dd hh:mm:ss'
  };

  function istDatum(wert) {
    return Object.prototype.toString.call(wert) === '[object Date]';
  }

  function tabelle(schluessel) {
    var t = TABELLEN[schluessel];
    if (!t) throw new Error('Unbekannte Tabelle: ' + schluessel);
    return t;
  }

  function kopfzeile(schluessel) {
    return tabelle(schluessel).spalten.map(function (s) { return s[1]; });
  }

  function zahlenformate(schluessel) {
    return tabelle(schluessel).spalten.map(function (s) { return ZAHLENFORMATE[s[2]]; });
  }

  function wertZuZelle(wert, typ) {
    switch (typ) {
      case 'liste': return (wert || []).join(', ');
      case 'zahl': return (wert === null || wert === undefined || wert === '') ? '' : Number(wert);
      case 'datum':
        if (wert === null || wert === undefined || wert === '') return '';
        return istDatum(wert) ? wert : new Date(wert);
      case 'janein': return wert ? 'ja' : 'nein';
      default: return (wert === null || wert === undefined) ? '' : String(wert);
    }
  }

  function zelleZuWert(zelle, typ) {
    var leer = zelle === null || zelle === undefined || zelle === '';
    switch (typ) {
      case 'liste':
        return leer ? [] : String(zelle).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      case 'zahl': return leer ? null : Number(zelle);
      case 'datum':
        if (leer) return null;
        return istDatum(zelle) ? zelle : new Date(zelle);
      case 'janein': return zelle === true || String(zelle).toLowerCase() === 'ja';
      default: return leer ? '' : String(zelle);
    }
  }

  function zuZeile(schluessel, objekt) {
    return tabelle(schluessel).spalten.map(function (s) { return wertZuZelle(objekt[s[0]], s[2]); });
  }

  function ausZeile(schluessel, zeile) {
    var objekt = {};
    tabelle(schluessel).spalten.forEach(function (s, i) { objekt[s[0]] = zelleZuWert(zeile[i], s[2]); });
    return objekt;
  }

  function zuZeilen(schluessel, objekte) {
    return objekte.map(function (o) { return zuZeile(schluessel, o); });
  }

  function ausZeilen(schluessel, zeilen) {
    return zeilen.map(function (z) { return ausZeile(schluessel, z); });
  }

  // Meta ist eine Schlüssel-Wert-Tabelle. Reihenfolge der Schlüssel ist fest.
  function metaZuZeilen(meta) {
    return Object.keys(META).map(function (k) {
      var name = META[k];
      return zuZeile('meta', { schluessel: name, wert: meta[name] });
    });
  }

  function metaAusZeilen(zeilen) {
    var meta = {};
    ausZeilen('meta', zeilen).forEach(function (z) {
      if (z.schluessel) meta[z.schluessel] = z.wert;
    });
    return meta;
  }

  return {
    TYP: TYP,
    ROLLE: ROLLE,
    AENDERUNG: AENDERUNG,
    META: META,
    HAUPTTABELLEN: HAUPTTABELLEN,
    ZWISCHENTABELLEN: ZWISCHENTABELLEN,
    tabelle: tabelle,
    kopfzeile: kopfzeile,
    zahlenformate: zahlenformate,
    zuZeile: zuZeile,
    ausZeile: ausZeile,
    zuZeilen: zuZeilen,
    ausZeilen: ausZeilen,
    metaZuZeilen: metaZuZeilen,
    metaAusZeilen: metaAusZeilen
  };
})();
