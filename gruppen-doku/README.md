# Gruppen-Doku StuV Mannheim

Google Apps Script Web App, die alle Google-Gruppen von @stuv-mannheim.de mit Mitgliedern und
Verschachtelung dokumentiert. Was jemand sieht, hängt von seiner Rolle ab. Das verbindliche
Konzept steht in [`docs/Konzept-Gruppen-Doku-StuV-Mannheim.md`](docs/Konzept-Gruppen-Doku-StuV-Mannheim.md).

> **Stand: Phase 1** (API-Klärung und Erstimport). Die Abschnitte zu Trigger, Web App und
> Bereitstellung werden in den folgenden Phasen ergänzt.

## Aufbau

```
src/                      wird mit clasp nach Apps Script übertragen
  appsscript.json         Manifest: Advanced Services, Scopes, Web-App-Einstellungen
  Config.js               zentrale Einstellungen inkl. Schalter für die offenen Punkte (Konzept 11)
  logik/                  reine Logik ohne Google-Dienste, lokal in Node testbar
    Schema.js             Tabellenstruktur und Umwandlung Objekt <-> Zeile
    Import.js             API-Daten -> Datensätze (Aliasse, Externe, Alle Nutzer, gesperrte Konten)
    Abgleichlauf.js       fortsetzbarer Lauf in Phasen, ganz oder gar nicht
    Diagnose.js           Auswertung der Protokolle (Konzept 5.5)
    Wiederholung.js       Backoff bei vorübergehenden API-Fehlern
  dienste/                dünne Schicht über den Google-APIs
    Verzeichnis.js        Directory API (lesend)
    Berichte.js           Reports API (lesend)
    Ablage.js             Google Sheet, nur gebündelte Zugriffe
  Synchronisation.js      Sperre, Zustand, Fortsetzungs-Trigger, Fehlerverhalten
  Einstieg.js             Funktionen für Editor und Trigger
test/                     Node-Tests (node:test, ohne Abhängigkeiten)
```

**Warum kein Build-Schritt:** Apps Script lädt alle Dateien in einen gemeinsamen globalen
Bereich. Jede Logik-Datei definiert deshalb genau ein Namensraum-Objekt
(`var Schema = (function () { … })();`) und greift nur zur Laufzeit auf andere zu. Die Tests
laden `Config.js` und `src/logik/*.js` genauso mit `vm.runInThisContext`. So läuft derselbe
Code unverändert in Apps Script und in Node. Ein Test stellt sicher, dass in `src/logik` kein
Google-Dienst vorkommt.

## Lokale Tests

Benötigt Node.js ab Version 18, keine Pakete.

```bash
npm test
```

## Einrichtung

### 1. Admin-Rolle für it@stuv-mannheim.de

In der Admin-Konsole unter *Konto → Administratorrollen → Neue Rolle erstellen* eine eigene
Rolle anlegen, z. B. „Gruppen-Doku (lesend)“. Super-Admin ist nicht nötig.

Berechtigungen der Rolle (Abschnitt *Admin API-Berechtigungen*):

- **Nutzer → Lesen**
- **Gruppen → Lesen**

Für den Abgleich über Protokolle (`KONFIG.ABGLEICH_MODUS = 'protokolle'`) und für die
Diagnose zusätzlich (Abschnitt *Admin-Konsole-Berechtigungen*):

- **Berichte** (Zugriff auf Berichte bzw. Audit- und Prüfprotokolle)

Danach die Rolle `it@stuv-mannheim.de` zuweisen. Es kann einige Minuten dauern, bis sie wirkt.

### 2. Skriptprojekt und clasp

1. Als `it@` anmelden und unter <https://script.google.com/home/usersettings> die
   **Google Apps Script API** einschalten.
2. clasp installieren und anmelden (als `it@`):

   ```bash
   npm install -g @google/clasp
   ```

   ```bash
   clasp login
   ```

3. Neues Skriptprojekt anlegen. Das erzeugt `.clasp.json` mit der Skript-ID:

   ```bash
   clasp create --type standalone --title "Gruppen-Doku StuV" --rootDir src
   ```

   Alternativ ein vorhandenes Projekt verwenden: `.clasp.json.example` nach `.clasp.json`
   kopieren und die Skript-ID eintragen. `clasp create` legt unter Umständen eine eigene
   `src/appsscript.json` an. Diese durch die Version aus dem Repository ersetzen
   (`git checkout src/appsscript.json`).

4. Code übertragen:

   ```bash
   clasp push
   ```

`.clasp.json` und `.clasprc.json` stehen in `.gitignore`.

### 3. Advanced Services

Die Dienste sind im Manifest (`src/appsscript.json`) eingetragen und werden mit `clasp push`
aktiviert:

- Admin SDK Directory API, `directory_v1`, Bezeichner `AdminDirectory`
- Admin SDK Reports API, `reports_v1`, Bezeichner `AdminReports`

Im Editor unter *Dienste* prüfen, dass beide aufgeführt sind. Bei einem
Standard-Cloud-Projekt ist nichts weiter zu tun. Wurde dem Skript ein eigenes
Google-Cloud-Projekt zugeordnet, dort zusätzlich die **Admin SDK API** aktivieren.

Scopes (alle im Manifest festgelegt):

| Scope | Zweck |
|---|---|
| `admin.directory.group.readonly` | Gruppen und Mitglieder lesen |
| `admin.directory.user.readonly` | Namen, Aliasse, Sperrstatus lesen |
| `admin.reports.audit.readonly` | Protokolle lesen (Diagnose, Abgleich) |
| `spreadsheets` | Datenablage schreiben. Einen Nur-Lese-Scope gibt es dafür nicht. |
| `script.scriptapp` | Trigger für Fortsetzung und täglichen Abgleich |
| `userinfo.email` | angemeldeten Nutzer der Web App ermitteln |

### 4. Datenablage anlegen und freigeben

1. Im Apps-Script-Editor `einrichtenDatenablage` ausführen und die Berechtigungen bestätigen.
   Die Funktion legt im Drive von `it@` das Sheet „Gruppen-Doku StuV – Datenablage“ mit den
   Blättern *Gruppen, Mitgliedschaften, Nutzer, Änderungsverlauf, Meta* an und gibt dessen ID aus.
2. Die ID in `src/Config.js` bei `SHEET_ID` eintragen und `clasp push` ausführen.
3. Das Sheet in Drive freigeben, **nur als Betrachter**, für:
   - `g.vorsitz@stuv-mannheim.de`
   - `g.it-admin@stuv-mannheim.de`

   Keine weiteren Freigaben, keine Link-Freigabe. Geschrieben wird nur durch das Skript.

Ausgeblendete Blätter `_Zwischenablage_*` werden beim Abgleich angelegt. Sie dienen der
Fortsetzung langer Läufe und sind nach jedem abgeschlossenen Lauf leer.

### 5. Diagnose der Protokolle (Phase 1, Konzept 5.5)

Ziel: herausfinden, welche Protokolleinträge Änderungen an Gruppen und Mitgliedschaften
vollständig erfassen. Das gilt auch für Änderungen, die Gruppeninhaber selbst in Google
Groups vornehmen. Außerdem wird die Verzögerung der Einträge sichtbar.

1. Testweise eine Mitgliedschaft ändern, und zwar **als Gruppeninhaber in Google Groups**
   (groups.google.com), nicht in der Admin-Konsole. Zum Vergleich kann eine zweite Änderung
   in der Admin-Konsole helfen. Uhrzeiten notieren.
2. In `src/Config.js` bei `DIAGNOSE.TESTBEGRIFFE` die Adressen der Testgruppe und des
   Testmitglieds eintragen, z. B. `['g.test@stuv-mannheim.de', 'max@stuv-mannheim.de']`.
   Danach `clasp push` ausführen.
3. Im Editor `diagnoseProtokolle` ausführen. Die Ausgabe steht im Ausführungsprotokoll:
   - je Anwendung (`admin`, `groups`, `groups_enterprise`) die Ereignisse mit Gruppenbezug,
     gruppiert nach Typ und Ereignisname, mit Anzahl, Zeitraum, Parameternamen, Akteuren und Beispielen
   - der jüngste Eintrag je Anwendung mit Alter in Minuten
   - alle Einträge, die einen Testbegriff enthalten, mit vollständigen Parametern
4. Erscheint die Teständerung noch nicht, die Funktion nach einigen Stunden erneut ausführen.
   Der Abstand zwischen Änderung und erstem Erscheinen ist die Verzögerung.

Das Ergebnis entscheidet, welche Ereignisse der tägliche Abgleich auswertet, und legt das
Intervall des Vollabgleichs fest (offene Punkte 4 und 5).

### 6. Erstimport

1. Im Editor `erstimportStarten` ausführen.
2. Der Import liest Gruppen, Nutzer und die Mitglieder jeder Gruppe in die Zwischenablage.
   Reicht eine Ausführung (Budget 4,5 Minuten) nicht aus, plant er sich selbst per Trigger
   neu und setzt nach etwa einer Minute fort.
3. Fortschritt mit `syncStatus` prüfen. Fertig ist der Import, wenn *Kein Lauf aktiv* erscheint
   und in Meta die Zeitpunkte gesetzt sind.

Fehlerverhalten (Konzept 5.4):

- Die Haupttabellen werden erst ganz am Ende in einem Schritt ersetzt, Meta zuletzt.
  Bricht der Lauf vorher ab, bleibt der alte Stand vollständig erhalten.
- Nach einem Fehler setzt der nächste Trigger an der letzten gesicherten Stelle fort.
  Nach `MAX_FEHLVERSUCHE` Fehlern in Folge oder nach `LAUF_MAX_ALTER_STUNDEN` wird der Lauf
  verworfen.
- Ist das Schreiben der Ergebnisse bereits begonnen, wird es so lange wiederholt, bis es
  vollständig ist. Es wird nie verworfen.
- Fehlgeschlagene Trigger-Ausführungen meldet Google per E-Mail an `it@`.
- `syncAbbrechen` verwirft einen Lauf von Hand, solange das Schreiben noch nicht begonnen hat.

### 7. Trigger für den täglichen Abgleich

*Folgt in Phase 2 und 6.*

### 8. Bereitstellung der Web App

*Folgt in Phase 6.* Das Manifest ist bereits so gesetzt: ausführen als Bereitsteller (`it@`),
Zugriff nur für Nutzer der Domain.

### 9. Freigabe des Skriptprojekts

Das Skriptprojekt in Drive **nur für `g.it-admin@stuv-mannheim.de`** freigeben (Bearbeiter),
sonst niemandem. Wer den Code bearbeiten kann, kann über das Ausführungskonto alle Daten
auslesen.

## Sicherheitshinweise

- Jede globale Funktion ohne `_` am Ende kann aus der Web App per `google.script.run`
  aufgerufen werden und läuft dann als `it@`. Betriebsfunktionen in `Einstieg.js` prüfen daher
  mit `pruefeBetreiber_()`, dass sie im Editor von `it@` selbst gestartet wurden. Ein Test
  stellt das sicher. Neue globale Funktionen müssen dieselbe Regel einhalten.
- Die Diagnose gibt ihre Ergebnisse nur ins Ausführungsprotokoll aus und nie zurück.
