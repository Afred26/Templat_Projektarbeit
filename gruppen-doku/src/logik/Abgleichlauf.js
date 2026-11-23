/**
 * Fortsetzbarer Abgleichlauf (Konzept Abschnitte 5.1 und 5.4).
 *
 * Ein Lauf arbeitet in Phasen. Nach jedem Schritt wird sein Zustand gespeichert,
 * damit er nach Ablauf der Laufzeit (6 Minuten) in einer neuen Ausführung
 * fortgesetzt werden kann:
 *
 *   gruppen     Gruppenliste seitenweise in die Zwischenablage
 *   nutzer      Nutzerliste seitenweise in die Zwischenablage (für Namen, Aliasse, Sperrstatus)
 *   mitglieder  Mitglieder je Gruppe in die Zwischenablage
 *   commit      neuen Datenstand bilden und in die Haupttabellen schreiben, Meta zuletzt
 *   fertig
 *
 * Ganz oder gar nicht (5.4): Die Haupttabellen werden erst im Commit berührt.
 * Bricht ein Lauf vorher ab, bleibt der alte Stand vollständig erhalten.
 * Bricht der Commit selbst ab, liegt der neue Stand noch vollständig in der
 * Zwischenablage. Der Commit wird dann wiederholt, bis er durchgelaufen ist
 * (er ist idempotent). Ein begonnener Commit wird nie verworfen.
 *
 * Phase 1 umfasst die Laufart 'erstimport'. Phase 2 ergänzt Vollabgleich
 * (mit Änderungsverlauf) und täglichen Abgleich.
 *
 * Reine Logik: Google-Dienste werden als Objekt `dienste` übergeben:
 *   dienste.verzeichnis.gruppenSeite(token) -> {eintraege, naechsteSeite}
 *   dienste.verzeichnis.nutzerSeite(token)  -> {eintraege, naechsteSeite}
 *   dienste.verzeichnis.mitglieder(email)   -> Array | null (Gruppe existiert nicht mehr)
 *   dienste.ablage.zwischenablageAnhaengen(schluessel, zeilen)
 *   dienste.ablage.zwischenablageLesen(schluessel) -> zeilen
 *   dienste.ablage.zwischenablageKuerzen(stand)
 *   dienste.ablage.zwischenablageLeeren()
 *   dienste.ablage.tabellenErsetzen({gruppen, mitgliedschaften, nutzer})  (Zeilen)
 *   dienste.ablage.metaSchreiben(meta)
 *   dienste.zustand.speichern(lauf)
 */
var Abgleichlauf = (function () {
  'use strict';

  var PHASE = {
    GRUPPEN: 'gruppen',
    NUTZER: 'nutzer',
    MITGLIEDER: 'mitglieder',
    COMMIT: 'commit',
    FERTIG: 'fertig'
  };

  function kopie(lauf) {
    return JSON.parse(JSON.stringify(lauf));
  }

  function neu(art, jetzt) {
    return {
      art: art,
      gestartet: jetzt.toISOString(),
      phase: PHASE.GRUPPEN,
      seitenToken: null,
      index: 0,
      // Anzahl bestätigter Zeilen je Zwischentabelle. Alles darüber hinaus
      // stammt aus einem abgebrochenen Schritt und wird beim Fortsetzen entfernt.
      zwischenablage: { zwischenGruppen: 0, zwischenNutzer: 0, zwischenMitgliedschaften: 0 },
      verschwundeneGruppen: [],
      fehlversuche: 0,
      commitBegonnen: false,
      commitZeit: null
    };
  }

  function istZuAlt(lauf, jetzt, konfig) {
    if (lauf.commitBegonnen) return false;
    return jetzt.getTime() - Date.parse(lauf.gestartet) > konfig.LAUF_MAX_ALTER_STUNDEN * 3600 * 1000;
  }

  /** Zählt einen Fehlversuch. Ein begonnener Commit wird nie abgebrochen. */
  function nachFehler(lauf, konfig) {
    var l = kopie(lauf);
    l.fehlversuche = (l.fehlversuche || 0) + 1;
    return { lauf: l, abbrechen: !l.commitBegonnen && l.fehlversuche >= konfig.MAX_FEHLVERSUCHE };
  }

  function anhaengen(l, dienste, schluessel, objekte) {
    if (!objekte.length) return;
    dienste.ablage.zwischenablageAnhaengen(schluessel, Schema.zuZeilen(schluessel, objekte));
    l.zwischenablage[schluessel] += objekte.length;
  }

  function kontextLaden(dienste, konfig) {
    var gruppen = Schema.ausZeilen('zwischenGruppen', dienste.ablage.zwischenablageLesen('zwischenGruppen'));
    var nutzer = Schema.ausZeilen('zwischenNutzer', dienste.ablage.zwischenablageLesen('zwischenNutzer'));
    return {
      gruppen: gruppen,
      aliasIndex: Import.aliasIndex(gruppen, nutzer),
      konfig: konfig
    };
  }

  /** Führt genau einen Arbeitsschritt aus und gibt den neuen Zustand zurück. */
  function schritt(lauf, dienste, konfig, cache) {
    var l = kopie(lauf);
    var seite;
    switch (l.phase) {
      case PHASE.GRUPPEN:
        seite = dienste.verzeichnis.gruppenSeite(l.seitenToken);
        anhaengen(l, dienste, 'zwischenGruppen', seite.eintraege.map(Import.gruppeAusApi));
        l.seitenToken = seite.naechsteSeite || null;
        if (!l.seitenToken) l.phase = PHASE.NUTZER;
        return l;

      case PHASE.NUTZER:
        seite = dienste.verzeichnis.nutzerSeite(l.seitenToken);
        anhaengen(l, dienste, 'zwischenNutzer', seite.eintraege.map(Import.nutzerAusApi));
        l.seitenToken = seite.naechsteSeite || null;
        if (!l.seitenToken) {
          l.phase = PHASE.MITGLIEDER;
          l.index = 0;
        }
        return l;

      case PHASE.MITGLIEDER: {
        if (!cache.kontext) cache.kontext = kontextLaden(dienste, konfig);
        var gruppen = cache.kontext.gruppen;
        if (l.index >= gruppen.length) {
          l.phase = PHASE.COMMIT;
          return l;
        }
        var gruppe = gruppen[l.index];
        var mitglieder = dienste.verzeichnis.mitglieder(gruppe.email);
        if (mitglieder === null) {
          // Gruppe wurde während des Laufs gelöscht.
          l.verschwundeneGruppen.push(gruppe.email);
        } else {
          anhaengen(l, dienste, 'zwischenMitgliedschaften', mitglieder.map(function (m) {
            return Import.mitgliedAusApi(gruppe.email, m, cache.kontext);
          }));
        }
        l.index += 1;
        return l;
      }

      case PHASE.COMMIT: {
        var zeitpunkt = new Date(l.commitZeit);
        var stand = Import.datenstandBilden(
          Schema.ausZeilen('zwischenGruppen', dienste.ablage.zwischenablageLesen('zwischenGruppen')),
          Schema.ausZeilen('zwischenNutzer', dienste.ablage.zwischenablageLesen('zwischenNutzer')),
          Schema.ausZeilen('zwischenMitgliedschaften', dienste.ablage.zwischenablageLesen('zwischenMitgliedschaften')),
          l.verschwundeneGruppen,
          zeitpunkt);
        dienste.ablage.tabellenErsetzen({
          gruppen: Schema.zuZeilen('gruppen', stand.gruppen),
          mitgliedschaften: Schema.zuZeilen('mitgliedschaften', stand.mitgliedschaften),
          nutzer: Schema.zuZeilen('nutzer', stand.nutzer)
        });
        // Meta zuletzt: erst damit gilt der neue Stand als abgeschlossen.
        var meta = {};
        meta[Schema.META.LETZTER_ABGLEICH] = zeitpunkt;
        meta[Schema.META.LETZTER_VOLLABGLEICH] = zeitpunkt;
        // Protokolle ab Laufbeginn auswerten: Änderungen während des Imports gehen nicht verloren.
        meta[Schema.META.LETZTER_PROTOKOLLEINTRAG] = new Date(l.gestartet);
        dienste.ablage.metaSchreiben(meta);
        dienste.ablage.zwischenablageLeeren();
        l.phase = PHASE.FERTIG;
        return l;
      }

      default:
        throw new Error('Unbekannte Phase: ' + l.phase);
    }
  }

  /**
   * Arbeitet einen Lauf ab, bis er fertig ist oder das Zeitbudget erschöpft ist.
   * @param {Object} lauf gespeicherter Zustand
   * @param {Object} dienste siehe Dateikopf
   * @param {Object} konfig KONFIG
   * @param {function():number} uhr liefert die aktuelle Zeit in ms
   * @return {Object} neuer Zustand (bereits gespeichert)
   */
  function ausfuehren(lauf, dienste, konfig, uhr) {
    var start = uhr();
    var cache = {};
    var l = lauf;

    // Reste eines abgebrochenen Schritts entfernen.
    dienste.ablage.zwischenablageKuerzen(l.zwischenablage);

    while (l.phase !== PHASE.FERTIG) {
      var verbraucht = uhr() - start;
      if (verbraucht >= konfig.LAUFZEIT_BUDGET_MS) break;
      if (l.phase === PHASE.COMMIT) {
        if (konfig.LAUFZEIT_BUDGET_MS - verbraucht < konfig.COMMIT_RESERVE_MS) break;
        if (!l.commitBegonnen) {
          l = kopie(l);
          l.commitBegonnen = true;
          l.commitZeit = new Date(uhr()).toISOString();
          dienste.zustand.speichern(l);
        }
      }
      l = schritt(l, dienste, konfig, cache);
      l.fehlversuche = 0;
      dienste.zustand.speichern(l);
    }
    return l;
  }

  function beschreiben(lauf) {
    if (!lauf) return 'Kein Lauf aktiv.';
    var teile = [
      'Art: ' + lauf.art,
      'gestartet: ' + lauf.gestartet,
      'Phase: ' + lauf.phase,
      'Gruppen: ' + lauf.zwischenablage.zwischenGruppen,
      'Nutzer: ' + lauf.zwischenablage.zwischenNutzer,
      'Mitgliedschaften: ' + lauf.zwischenablage.zwischenMitgliedschaften
    ];
    if (lauf.phase === PHASE.MITGLIEDER) teile.push('nächste Gruppe Nr. ' + (lauf.index + 1));
    if (lauf.verschwundeneGruppen.length) teile.push('während des Laufs gelöscht: ' + lauf.verschwundeneGruppen.join(', '));
    if (lauf.fehlversuche) teile.push('Fehlversuche in Folge: ' + lauf.fehlversuche);
    if (lauf.commitBegonnen) teile.push('Commit begonnen: ' + lauf.commitZeit);
    return teile.join(' | ');
  }

  return {
    PHASE: PHASE,
    neu: neu,
    istZuAlt: istZuAlt,
    nachFehler: nachFehler,
    schritt: schritt,
    ausfuehren: ausfuehren,
    beschreiben: beschreiben
  };
})();
