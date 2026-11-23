/**
 * Zugriff auf die Reports API (Advanced Service AdminReports). Nur lesend.
 */
var Berichte = (function () {
  'use strict';

  var WARTEN = { warte: function (ms) { Utilities.sleep(ms); } };

  /**
   * Alle Aktivitäten einer Anwendung im Zeitraum, über alle Nutzer.
   * @param {string} anwendung z. B. 'admin', 'groups', 'groups_enterprise'
   * @param {Date} start
   * @param {Date} ende
   */
  function aktivitaeten(anwendung, start, ende) {
    var alle = [];
    var token = null;
    do {
      var optionen = {
        startTime: start.toISOString(),
        endTime: ende.toISOString(),
        maxResults: 1000
      };
      if (token) optionen.pageToken = token;
      var antwort = Wiederholung.ausfuehren(function () {
        return AdminReports.Activities.list('all', anwendung, optionen);
      }, WARTEN);
      alle = alle.concat(antwort.items || []);
      token = antwort.nextPageToken || null;
    } while (token);
    return alle;
  }

  return { aktivitaeten: aktivitaeten };
})();
