/**
 * Zugriff auf die Directory API (Advanced Service AdminDirectory). Nur lesend.
 * Liefert Rohdaten. Die Umwandlung erfolgt in logik/Import.js.
 */
var Verzeichnis = (function () {
  'use strict';

  var WARTEN = { warte: function (ms) { Utilities.sleep(ms); } };

  function optionen_(basis, token) {
    var o = {};
    Object.keys(basis).forEach(function (k) { o[k] = basis[k]; });
    if (token) o.pageToken = token;
    return o;
  }

  /** Eine Seite der Gruppenliste aller Domains des Kontos. */
  function gruppenSeite(token) {
    var antwort = Wiederholung.ausfuehren(function () {
      return AdminDirectory.Groups.list(optionen_({
        customer: 'my_customer',
        maxResults: 200,
        fields: 'nextPageToken,groups(email,name,description,aliases,nonEditableAliases,directMembersCount)'
      }, token));
    }, WARTEN);
    return { eintraege: antwort.groups || [], naechsteSeite: antwort.nextPageToken || null };
  }

  /** Eine Seite der Nutzerliste (Name, Aliasse, Sperrstatus). */
  function nutzerSeite(token) {
    var antwort = Wiederholung.ausfuehren(function () {
      return AdminDirectory.Users.list(optionen_({
        customer: 'my_customer',
        maxResults: 500,
        projection: 'basic',
        viewType: 'admin_view',
        fields: 'nextPageToken,users(primaryEmail,name/fullName,suspended,aliases,nonEditableAliases)'
      }, token));
    }, WARTEN);
    return { eintraege: antwort.users || [], naechsteSeite: antwort.nextPageToken || null };
  }

  /**
   * Alle direkten Mitglieder einer Gruppe.
   * @return {Array|null} null, wenn die Gruppe nicht (mehr) existiert
   */
  function mitglieder(gruppenEmail) {
    var alle = [];
    var token = null;
    try {
      do {
        var antwort = Wiederholung.ausfuehren(function () {
          return AdminDirectory.Members.list(gruppenEmail, optionen_({
            maxResults: 200,
            fields: 'nextPageToken,members(email,id,role,type,status)'
          }, token));
        }, WARTEN);
        alle = alle.concat(antwort.members || []);
        token = antwort.nextPageToken || null;
      } while (token);
    } catch (e) {
      if (Wiederholung.istNichtGefunden(e)) return null;
      throw e;
    }
    return alle;
  }

  return {
    gruppenSeite: gruppenSeite,
    nutzerSeite: nutzerSeite,
    mitglieder: mitglieder
  };
})();
