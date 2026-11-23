# Konzept: Gruppen-Doku StuV Mannheim

Stand: 23.11.2026
Status: Planung, Umsetzung mit Claude Code

## 1. Ziel

Eine interne Web-Seite zeigt automatisch alle Google-Gruppen von @stuv-mannheim.de mit ihrer Verschachtelung und ihren Mitgliedern. Wer was sieht, hängt von der Rolle ab. Das Layout entsteht vollständig aus den Daten. Neue oder gelöschte Gruppen und Konten erfordern keine manuelle Anpassung.

## 2. Rollen und Sichtbarkeit

### 2.1 Rollen

| Rolle | Wer | Ermittlung |
|---|---|---|
| Vollzugriff | Mitglieder von `g.vorsitz@stuv-mannheim.de` und `g.it-admin@stuv-mannheim.de` | Mitgliedschaft direkt oder über Untergruppen |
| Referatsleitung | Mitglieder von `g.referatsleitungen@stuv-mannheim.de` | Mitgliedschaft direkt oder über Untergruppen (Annahme, siehe offene Punkte) |
| Standard | alle anderen Konten von @stuv-mannheim.de | |
| Kein Zugriff | Konten außerhalb der Domain | Web App ist nur für die Domain freigegeben |

Gehört jemand zu mehreren Rollen, gilt die höchste (Vollzugriff vor Referatsleitung vor Standard).

Die Rollen werden aus den gespeicherten Daten ermittelt, nicht live. Rechteänderungen wirken daher erst nach dem nächsten Abgleich.

### 2.2 Begriffe

- **Direkte Gruppen:** Gruppen, in denen der Nutzer selbst als Mitglied eingetragen ist.
- **Eigener Stammbaum:** die direkten Gruppen plus alle Gruppen, die diese direkt oder indirekt enthalten, bis zur obersten Ebene.
- **Fremde Untergruppe:** eine Untergruppe einer Stammbaum-Gruppe, in der der Nutzer weder direkt noch indirekt Mitglied ist.

### 2.3 Sichtbarkeitsmatrix

| | Vollzugriff | Referatsleitung | Standard |
|---|---|---|---|
| Gruppen | alle | eigener Stammbaum | eigener Stammbaum |
| Fremde Untergruppen | entfällt | nur Adresse, nicht aufklappbar | nur Adresse, nicht aufklappbar |
| Personen in Gruppen | alle | nur in den direkten Gruppen | keine |
| Rollen der Mitglieder (Inhaber, Manager) | alle | nur in den direkten Gruppen | keine |
| Anzahl der Mitglieder | ja | nur bei den direkten Gruppen | nein (Annahme) |
| Empfängerliste inkl. Untergruppen | ja | nein | nein |
| Suche | Gruppen und Personen | Gruppen und sichtbare Personen | nur Gruppen |
| Eigene direkte Gruppen markiert | ja | ja | ja |
| Pflegehinweise, manueller Abgleich | ja | nein | nein |

Die Empfängerliste würde Personen aus Untergruppen zeigen. Deshalb bleibt sie bei der Referatsleitung ausgeschlossen.

### 2.4 Beispiel

Struktur: `g.vorstand@` enthält `g.finanzen@` und `g.it@`. Max ist direkt in `g.finanzen@`.

- **Max als Standard:** sieht `g.vorstand@` und `g.finanzen@` als Gruppen, `g.it@` nur als Adresse. Er sieht keine Personen.
- **Max als Referatsleitung:** wie oben, zusätzlich die Personen in `g.finanzen@`. Die Personen in `g.vorstand@` sieht er nicht, da er dort nur indirekt Mitglied ist.

## 3. Architektur

Alles läuft über das Konto `it@stuv-mannheim.de`. Es ist Eigentümer von Skriptprojekt, Datenablage und Triggern.

1. **Synchronisation:** einmaliger Erstimport, danach täglicher Abgleich mit regelmäßigem Vollabgleich als Absicherung (siehe Abschnitt 5).
2. **Datenablage:** Google Sheet im Drive von `it@` (siehe Abschnitt 4).
3. **Web App (Apps Script):** wird als `it@` ausgeführt und ist nur für die Domain freigegeben. Sie ermittelt den angemeldeten Nutzer und seine Rolle. Sie liefert nur die erlaubten Daten aus.
4. **Oberfläche:** baut Baum, Listen und Suche vollständig aus den gelieferten Daten auf.

**Sicherheitsprinzip:** Die Filterung erfolgt auf dem Server. Nicht erlaubte Gruppen und Personen werden nicht an den Browser übertragen. Ein Ausblenden nur in der Oberfläche ist unzulässig.

## 4. Datenablage

Google Sheet im Drive von `it@`. Freigabe nur als Betrachter für `g.vorsitz@` und `g.it-admin@`, keine weiteren Freigaben. Damit ist das Sheet für genau den Personenkreis lesbar, der ohnehin Vollzugriff hat. Geschrieben wird ausschließlich durch die Synchronisation.

| Tabellenblatt | Inhalt |
|---|---|
| Gruppen | E-Mail, Name, Beschreibung, Aliasse, Anzahl direkter Mitglieder, zuletzt geprüft |
| Mitgliedschaften | Gruppe, Mitglied, Typ (Person, Gruppe, Extern, Alle Nutzer), Rolle (Inhaber, Manager, Mitglied), Status |
| Nutzer | E-Mail, Name, gesperrt |
| Änderungsverlauf | Zeitpunkt, Art (Gruppe neu, Gruppe gelöscht, Mitglied hinzugefügt, Mitglied entfernt, Rolle geändert), Gruppe, Mitglied |
| Meta | letzter Abgleich, letzter Vollabgleich, Zeitpunkt des zuletzt ausgewerteten Protokolleintrags |

Der Änderungsverlauf fällt beim Abgleich ohnehin an und dient zugleich der Dokumentation.

## 5. Synchronisation

Ziel ist ein schlanker Betrieb. Nur beim ersten Mal werden alle Daten geholt, danach wird nur abgeglichen.

### 5.1 Erstimport

Alle Gruppen, alle Mitgliedschaften, Namen aller vorkommenden Personen.

### 5.2 Täglicher Abgleich

1. **Gruppenliste lesen** (wenige Aufrufe für alle Gruppen). Daraus ergeben sich neue Gruppen, gelöschte Gruppen, geänderte Namen oder Beschreibungen sowie eine geänderte Anzahl direkter Mitglieder.
2. **Protokolle der Admin-Konsole auswerten** (Reports API, seit dem zuletzt ausgewerteten Eintrag). Daraus ergeben sich Gruppen mit geänderten Mitgliedschaften oder Rollen.
3. **Nur die so markierten Gruppen neu lesen.** Die Mitgliederliste wird mit dem Bestand verglichen. Nur die Unterschiede werden geschrieben und in den Änderungsverlauf übernommen.
4. **Namen nur für neu aufgetauchte Personen nachladen.**

Die Protokolle werden nur als Hinweis genutzt, welche Gruppen neu zu lesen sind. Die Daten selbst stammen immer aus der Gruppe. So führt ein unvollständig gelesener Protokolleintrag nicht zu falschen Daten.

### 5.3 Vollabgleich als Absicherung

Regelmäßig (Vorschlag: wöchentlich) werden alle Gruppen vollständig gelesen und mit dem Bestand verglichen. Das fängt ab, was die Protokolle verspätet oder gar nicht liefern. Beispiel: Ein Mitglied wird ausgetauscht, die Anzahl bleibt gleich und der Protokolleintrag fehlt. Der Vollabgleich aktualisiert auch Namen und Sperrstatus aller Personen.

### 5.4 Fehlerverhalten

Ein Abgleich ist entweder vollständig oder gar nicht wirksam. Bei einem Fehler bleibt der alte Stand erhalten. Der Zeitpunkt in Meta wird dann nicht fortgeschrieben, damit der nächste Lauf die Lücke abdeckt.

### 5.5 In Phase 1 zu klären

- Welche Protokolleinträge erfassen Änderungen an Mitgliedschaften vollständig? Das gilt auch für Änderungen, die Gruppeninhaber selbst in Google Groups vornehmen. Diese laufen möglicherweise über ein anderes Protokoll als die Admin-Konsole.
- Mit welcher Verzögerung erscheinen die Einträge?
- Ergebnis entscheidet über das Vollabgleich-Intervall.

## 6. Rechteermittlung

- Grundlage sind die gespeicherten Mitgliedschaften, keine Live-Abfrage.
- Rolle: verschachtelte Mitgliedschaft in den Rollengruppen aus Abschnitt 2.1.
- Eigener Stammbaum: von den direkten Gruppen aus schrittweise alle übergeordneten Gruppen sammeln.
- Folge: Wer aus einer Rollengruppe entfernt wird, behält die Rechte bis zum nächsten Abgleich. Ist das nicht hinnehmbar, kann eine Person mit Vollzugriff manuell abgleichen (offener Punkt 1).

### Sonderfälle

- **Aliasse:** Mitglieder mit Alias-Adresse werden auf die primäre Adresse abgebildet.
- **„Alle Nutzer der Domain“ als Mitglied:** zählt für jedes Domain-Konto als direkte Mitgliedschaft.
- **Externe Mitglieder:** Vollzugriff sieht sie gekennzeichnet als extern. Für die Referatsleitung gilt dasselbe in den direkten Gruppen.
- **Gruppen außerhalb der Domain:** nicht auslesbar. Steckt eine StuV-Gruppe in einer fremden Gruppe, ist das nicht erkennbar.
- **Zyklische Verschachtelung:** muss abgefangen werden.
- **Gesperrte Konten:** bleiben sichtbar, werden gekennzeichnet.
- **Nutzer ohne Gruppe:** sieht einen Hinweis statt eines leeren Baums.

## 7. Oberfläche

- **Kopfzeile:** angemeldet als, Rolle, Datenstand
- **Stammbaum:** Gruppen zum Aufklappen, direkte Gruppen markiert, fremde Untergruppen ausgegraut
- **Gruppendetails:** Name, Adresse, Beschreibung, übergeordnete Gruppen, Untergruppen. Je nach Rolle auch Personen mit Rolle.
- **Suche:** nach Gruppen. Je nach Rolle auch nach Personen, mit Anzeige „direkt in“ und „über Untergruppen in“.
- **Nur Vollzugriff:** Empfängerliste inkl. Untergruppen, Button für manuellen Abgleich, Pflegehinweise (Gruppen ohne Mitglieder, Gruppen ohne Inhaber, gesperrte Konten in Gruppen)

## 8. Voraussetzungen

- `it@` braucht in der Admin-Konsole Leserechte auf Gruppen und Nutzer. Für den Abgleich über Protokolle kommt Leserecht auf die Berichte hinzu. Empfohlen ist eine eigene Admin-Rolle mit genau diesen Rechten statt Super-Admin.
- Admin SDK in Apps Script aktiviert (Directory API, Reports API).
- Bereitstellung der Web App: ausführen als `it@`, Zugriff nur für die Domain.
- Das Skriptprojekt wird nur für `g.it-admin@` freigegeben. Wer den Code bearbeiten kann, kann alle Daten auslesen.
- Mitgliederlisten sind personenbezogene Daten. Vor dem Start klären, ob die StuV die Verarbeitung dokumentieren oder ankündigen muss.

## 9. Testfälle

1. Standard-Nutzer in verschachtelter Gruppe: sieht alle übergeordneten Gruppen, keine Personen, fremde Untergruppen nur als Adresse.
2. Referatsleitung: sieht Personen nur in direkten Gruppen, nicht in übergeordneten Gruppen.
3. Vollzugriff nur über eine Untergruppe von `g.it-admin@`: wird erkannt.
4. Konto außerhalb der Domain: kein Zugriff.
5. Nutzer ohne Gruppe: Hinweis statt Fehler.
6. Gruppe zwischen zwei Abgleichen angelegt oder gelöscht: wird erkannt.
7. Mitglied ausgetauscht bei gleicher Anzahl: wird über Protokoll oder spätestens beim Vollabgleich erkannt.
8. Prüfung der Server-Antwort: Bei Standard-Nutzern enthält sie keine Personenadressen außer der eigenen.

## 10. Umsetzungsphasen

1. API-Klärung (Abschnitt 5.5) und Erstimport ins Sheet
2. Täglicher Abgleich, Vollabgleich, Änderungsverlauf
3. Rechtelogik mit Tests auf Ebene der Server-Antwort
4. Web App: Stammbaum und Gruppendetails
5. Suche, Empfängerliste, Pflegehinweise
6. Trigger, Bereitstellung unter `it@`, Übergabedokumentation

## 11. Offene Punkte

1. **Manueller Abgleich:** Button für Vollzugriff ja oder nein? Vorschlag: ja, auch um Rechteentzug sofort wirksam zu machen.
2. **Referatsleitung verschachtelt:** Zählt auch eine Mitgliedschaft über eine Untergruppe von `g.referatsleitungen@`? Annahme: ja, wie bei Vollzugriff.
3. **Mitgliederzahl für Standard:** Annahme ist, dass sie nicht angezeigt wird.
4. **Intervall Vollabgleich:** Vorschlag wöchentlich, endgültig nach Phase 1.
5. **Abgleich über Protokolle oder täglicher Vollabgleich:** Bei einer Domain mit etwa 100 Gruppen braucht ein Vollabgleich rund 100 Lesezugriffe am Tag. Das liegt weit unter allen Kontingenten. Der Abgleich über Protokolle spart Lesezugriffe, ist aber deutlich komplexer und braucht zusätzlich Leserecht auf die Berichte. Alternative: täglicher Vollabgleich, der nur die Unterschiede ins Sheet schreibt. Die Datenablage bleibt dabei ebenso schlank.
