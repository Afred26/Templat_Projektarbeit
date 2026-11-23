/**
 * Wiederholung bei vorübergehenden API-Fehlern (Kontingent, Serverfehler)
 * mit exponentiellem Backoff.
 *
 * Reine Logik: die Wartefunktion wird übergeben (in Apps Script Utilities.sleep).
 */
var Wiederholung = (function () {
  'use strict';

  var VORUEBERGEHEND = /rate ?limit|quota|backend ?error|internal ?error|service ?unavailable|timed? ?out|try again|\b(429|500|502|503|504)\b/i;
  var NICHT_GEFUNDEN = /not ?found|\b404\b/i;

  function text(fehler) {
    return String((fehler && fehler.message) || fehler);
  }

  function istVoruebergehend(fehler) {
    return VORUEBERGEHEND.test(text(fehler));
  }

  function istNichtGefunden(fehler) {
    return NICHT_GEFUNDEN.test(text(fehler));
  }

  /**
   * @param {function():*} fn
   * @param {{warte:function(number), versuche?:number, zufall?:function():number}} optionen
   */
  function ausfuehren(fn, optionen) {
    var versuche = optionen.versuche || 5;
    var zufall = optionen.zufall || Math.random;
    for (var i = 0; ; i++) {
      try {
        return fn();
      } catch (e) {
        if (!istVoruebergehend(e) || i >= versuche - 1) throw e;
        optionen.warte(Math.min(32000, 1000 * Math.pow(2, i)) + Math.floor(zufall() * 1000));
      }
    }
  }

  return {
    istVoruebergehend: istVoruebergehend,
    istNichtGefunden: istNichtGefunden,
    ausfuehren: ausfuehren
  };
})();
