/**
 * Umwandlung der Antworten der Directory API in die Datensätze der Ablage.
 * Behandelt die Sonderfälle aus Konzept Abschnitt 6, soweit sie beim Import
 * entstehen: Aliasse, „Alle Nutzer der Domain“, externe Mitglieder, gesperrte Konten.
 *
 * Reine Logik: keine Aufrufe von Google-Diensten.
 */
var Import = (function () {
  'use strict';

  var ROLLEN_API = { OWNER: 'Inhaber', MANAGER: 'Manager', MEMBER: 'Mitglied' };
  var ROLLEN_RANG = { Inhaber: 3, Manager: 2, Mitglied: 1 };

  function email(wert) {
    return String(wert || '').trim().toLowerCase();
  }

  function domainVon(adresse) {
    var i = adresse.lastIndexOf('@');
    return i < 0 ? '' : adresse.slice(i + 1);
  }

  function interneDomains(konfig) {
    return [konfig.DOMAIN].concat(konfig.WEITERE_DOMAINS || []).map(email);
  }

  function istIntern(adresse, konfig) {
    return interneDomains(konfig).indexOf(domainVon(email(adresse))) >= 0;
  }

  // Kennung für das Mitglied „Alle Nutzer der Domain“ (API-Typ CUSTOMER).
  function alleNutzerKennung(konfig) {
    return '*@' + email(konfig.DOMAIN);
  }

  function eindeutig(liste) {
    var gesehen = {};
    return liste.filter(function (x) {
      if (gesehen[x]) return false;
      gesehen[x] = true;
      return true;
    });
  }

  function alleAliasse(objekt) {
    return eindeutig([].concat(objekt.aliases || [], objekt.nonEditableAliases || [])
      .map(email).filter(Boolean));
  }

  function gruppeAusApi(g) {
    var anzahl = g.directMembersCount;
    return {
      email: email(g.email),
      name: g.name || '',
      beschreibung: g.description || '',
      aliasse: alleAliasse(g),
      anzahl: (anzahl === undefined || anzahl === null || anzahl === '') ? null : Number(anzahl),
      zuletztGeprueft: null
    };
  }

  function nutzerAusApi(u) {
    return {
      email: email(u.primaryEmail),
      name: (u.name && u.name.fullName) || '',
      gesperrt: !!u.suspended,
      aliasse: alleAliasse(u)
    };
  }

  /**
   * Bildet jede bekannte Adresse (primär und Alias) auf die primäre Adresse ab.
   * @param {Array<{email:string, aliasse:string[]}>} gruppen
   * @param {Array<{email:string, aliasse:string[]}>} nutzer
   */
  function aliasIndex(gruppen, nutzer) {
    var index = {};
    gruppen.concat(nutzer).forEach(function (o) {
      index[o.email] = o.email;
    });
    // Aliasse überschreiben keine primäre Adresse.
    gruppen.concat(nutzer).forEach(function (o) {
      (o.aliasse || []).forEach(function (a) {
        if (!Object.prototype.hasOwnProperty.call(index, a)) index[a] = o.email;
      });
    });
    return index;
  }

  function primaereAdresse(adresse, index) {
    var a = email(adresse);
    return Object.prototype.hasOwnProperty.call(index, a) ? index[a] : a;
  }

  /**
   * Wandelt ein Mitglied aus members.list in einen Datensatz der Tabelle Mitgliedschaften.
   * @param {string} gruppenEmail primäre Adresse der Gruppe
   * @param {Object} m Mitglied aus der Directory API
   * @param {{aliasIndex:Object, konfig:Object}} kontext
   */
  function mitgliedAusApi(gruppenEmail, m, kontext) {
    var typApi = String(m.type || '').toUpperCase();
    var rolle = ROLLEN_API[String(m.role || 'MEMBER').toUpperCase()] || Schema.ROLLE.MITGLIED;
    var basis = { gruppe: email(gruppenEmail), rolle: rolle, status: m.status || '' };

    if (typApi === 'CUSTOMER') {
      basis.mitglied = alleNutzerKennung(kontext.konfig);
      basis.typ = Schema.TYP.ALLE_NUTZER;
      return basis;
    }

    var adresse = primaereAdresse(m.email || m.id, kontext.aliasIndex);
    basis.mitglied = adresse;
    if (typApi === 'GROUP') {
      basis.typ = Schema.TYP.GRUPPE;
    } else if (typApi === 'EXTERNAL' || !istIntern(adresse, kontext.konfig)) {
      basis.typ = Schema.TYP.EXTERN;
    } else {
      basis.typ = Schema.TYP.PERSON;
    }
    return basis;
  }

  /**
   * Entfernt doppelte Einträge (z. B. Mitglied über primäre Adresse und Alias eingetragen).
   * Bei Doppelung bleibt die höchste Rolle erhalten. Ergebnis ist sortiert.
   */
  function mitgliedschaftenBereinigen(liste) {
    var index = {};
    liste.forEach(function (m) {
      var schluessel = m.gruppe + '\n' + m.mitglied;
      var vorhanden = index[schluessel];
      if (!vorhanden || (ROLLEN_RANG[m.rolle] || 0) > (ROLLEN_RANG[vorhanden.rolle] || 0)) {
        index[schluessel] = m;
      }
    });
    return Object.keys(index).map(function (k) { return index[k]; }).sort(function (a, b) {
      return vergleiche(a.gruppe, b.gruppe) || vergleiche(a.mitglied, b.mitglied);
    });
  }

  function vergleiche(a, b) {
    return a < b ? -1 : (a > b ? 1 : 0);
  }

  /**
   * Nur Personen, die in mindestens einer Gruppe vorkommen, werden gespeichert
   * (Konzept 5.1: „Namen aller vorkommenden Personen“). Aliasse werden nicht abgelegt.
   */
  function nutzerFuerAblage(nutzer, mitgliedschaften) {
    var vorkommend = {};
    mitgliedschaften.forEach(function (m) {
      if (m.typ === Schema.TYP.PERSON) vorkommend[m.mitglied] = true;
    });
    return nutzer
      .filter(function (n) { return vorkommend[n.email]; })
      .map(function (n) { return { email: n.email, name: n.name, gesperrt: n.gesperrt }; })
      .sort(function (a, b) { return vergleiche(a.email, b.email); });
  }

  /**
   * Erzeugt den vollständigen neuen Datenstand aus den Rohdaten eines Laufs.
   */
  function datenstandBilden(gruppen, nutzer, mitgliedschaften, verschwundeneGruppen, zeitpunkt) {
    var weg = {};
    (verschwundeneGruppen || []).forEach(function (g) { weg[g] = true; });
    var gruppenNeu = gruppen
      .filter(function (g) { return !weg[g.email]; })
      .map(function (g) {
        return {
          email: g.email, name: g.name, beschreibung: g.beschreibung, aliasse: g.aliasse,
          anzahl: g.anzahl, zuletztGeprueft: zeitpunkt
        };
      })
      .sort(function (a, b) { return vergleiche(a.email, b.email); });
    var mitgliedschaftenNeu = mitgliedschaftenBereinigen(
      mitgliedschaften.filter(function (m) { return !weg[m.gruppe]; }));
    return {
      gruppen: gruppenNeu,
      mitgliedschaften: mitgliedschaftenNeu,
      nutzer: nutzerFuerAblage(nutzer, mitgliedschaftenNeu)
    };
  }

  return {
    email: email,
    istIntern: istIntern,
    alleNutzerKennung: alleNutzerKennung,
    gruppeAusApi: gruppeAusApi,
    nutzerAusApi: nutzerAusApi,
    aliasIndex: aliasIndex,
    mitgliedAusApi: mitgliedAusApi,
    mitgliedschaftenBereinigen: mitgliedschaftenBereinigen,
    nutzerFuerAblage: nutzerFuerAblage,
    datenstandBilden: datenstandBilden
  };
})();
