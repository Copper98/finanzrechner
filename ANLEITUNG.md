# Finanzrechner 1.0 – Anleitung

Dein persönliches Finanztool für Windows und iPhone. Alle Daten bleiben **verschlüsselt auf deinen eigenen Geräten**. Es gibt keinen Server, keine Cloud und kein Konto bei einem Anbieter.

## Was die App kann

- **Übersicht:** Einnahmen, Ausgaben, Saldo, Ø Ausgaben pro Tag, Fixkosten pro Monat und pro Tag, Verlauf der letzten 12 Monate, Ausgaben nach Kategorie.
- **Buchungen:** manuell erfassen oder Kontoauszug als **CSV** importieren (Sparkasse, Volksbank, ING, DKB, comdirect, N26 u. a.). Doppelte Buchungen werden erkannt, Kategorien werden über Regeln automatisch vorgeschlagen.
- **Fixkosten & Verträge:** Miete, Versicherungen, Abos mit Rhythmus, nächster Fälligkeit und Kündigungsfrist. Wiederkehrende Zahlungen werden aus deinen Buchungen erkannt.
- **Dokumente:** Belege mit der iPhone-Kamera fotografieren oder PDFs hochladen, in Ordnern und mit Schlagworten ablegen, mit Buchungen verknüpfen. **Texterkennung** läuft direkt auf dem Gerät und schlägt Betrag und Datum für eine neue Buchung vor.
- **Aktien:** Watchlist mit Kurs, 52-Wochen-Spanne, Analystenmeinungen, KGV, Nachrichten, Kursalarmen und optionalem Bestand. Die Einschätzung ist eine Zusammenfassung von Informationen, **keine Anlageberatung**.
- **Tresor:** AES-256-Verschlüsselung, Masterpasswort plus **Passkey** (Face ID bzw. Windows Hello), automatische Sperre.
- **Abgleich** zwischen PC und iPhone über eine verschlüsselte Datei im Heimnetz, plus Sicherungsdatei.

## 1. App bereitstellen (einmalig)

Die App ist eine Web-App. Damit iPhone und PC sie installieren können, müssen die **Programmdateien** auf einer https-Adresse liegen. Dort liegt nur der Programmcode, **niemals deine Daten**: die bleiben im Speicher deines Geräts.

Möglichkeiten (beide kostenlos):

- **GitHub Pages:** Claude kann das für dich einrichten, sobald dein GitHub-Konto verbunden ist.
- **Netlify Drop:** auf app.netlify.com/drop den entpackten Ordner `finanzrechner` in das Browserfenster ziehen und die Seite mit einem kostenlosen Netlify-Konto dauerhaft behalten. Du bekommst eine Adresse wie `https://name.netlify.app`.

Wichtig: Bleib danach bei **einer** Adresse. Die Daten und der Passkey hängen an der Adresse.

## 2. Auf dem Windows-PC installieren

1. Adresse in **Microsoft Edge** oder **Google Chrome** öffnen.
2. In der Adressleiste auf das Symbol „App installieren“ klicken (oder Menü ⋯ → Apps → „Diese Website als App installieren“).
3. Die App startet in einem eigenen Fenster und hat ein Symbol im Startmenü.
4. **Masterpasswort festlegen** (mind. 10 Zeichen) und aufschreiben. Ohne dieses Passwort sind die Daten nicht wiederherstellbar.
5. Auf Nachfrage **Passkey einrichten** → Windows Hello (PIN, Gesicht oder Fingerabdruck).

## 3. Abgleich-Ordner auf dem PC freigeben (einmalig)

1. Ordner anlegen, z. B. `C:\Finanzrechner`.
2. Rechtsklick → Eigenschaften → Freigabe → **Erweiterte Freigabe** → „Diesen Ordner freigeben“ → Berechtigungen: deinem Windows-Benutzer „Vollzugriff“ geben.
3. IP-Adresse des PCs herausfinden: Einstellungen → Netzwerk und Internet → WLAN/Ethernet → Eigenschaften → „IPv4-Adresse“ (z. B. `192.168.178.20`).
4. In der App auf dem PC: **Abgleich → „Neue Tresor-Datei anlegen“** und im Ordner `C:\Finanzrechner` speichern.

Tipp: Wenn du dich am PC mit einem Microsoft-Konto anmeldest, nutzt du am iPhone dessen E-Mail-Adresse und Passwort (nicht die Windows-Hello-PIN).

## 4. Auf dem iPhone installieren

1. Adresse in **Safari** öffnen.
2. Teilen-Symbol → **„Zum Home-Bildschirm“**.
3. **PC als Server in der Dateien-App hinzufügen (einmalig):** Öffne die App **Dateien** (nicht den Finanzrechner) → unten **Durchsuchen** → oben rechts **⋯** → **„Mit Server verbinden“** → `smb://192.168.178.20` (deine PC-Adresse) → **Verbinden** → „Registrierter Benutzer“ mit Windows-Benutzername und Passwort. Der PC erscheint danach unter **„Freigegeben“**.
4. App vom Home-Bildschirm starten (wichtig: immer von dort, nicht aus Safari).
5. **„Tresor von meinem anderen Gerät übernehmen“** antippen → im Dateifenster **Durchsuchen** → unter „Freigegeben“ deinen PC → Ordner `Finanzrechner` → Datei `finanzrechner.finanztresor`.
6. Masterpasswort eingeben. Danach **Passkey einrichten** → Face ID.

### Falls es hakt

- **Datei nicht zu finden:** Im Auswahlfenster des Finanzrechners oben links mit **‹** ganz zurück zu „Durchsuchen“ gehen und nach unten scrollen bis **„Freigegeben“**. Dort steht dein PC (z. B. `10.233.71.226`). „Auf meinem iPhone“ ist der falsche Ort.
- **„Nur Lesen“:** Auf der obersten Ebene des Servers (Liste der freigegebenen Ordner) ist das normal. Steht es auch **im Ordner** `Finanzrechner`, kann das iPhone später nichts zurückschreiben. Dann am PC: Rechtsklick auf den Ordner → Eigenschaften → Freigabe → Erweiterte Freigabe → **Berechtigungen** → deinem Benutzer „Vollzugriff“ bzw. „Ändern“ erlauben. Zusätzlich im Reiter **Sicherheit** prüfen, dass dein Benutzer „Ändern“ darf.
- **Server nicht erreichbar:** iPhone muss im selben WLAN sein (nicht 5G/LTE) und der PC eingeschaltet.
- **Alternative ohne Freigabe:** die kostenlose App **LocalSend** (Windows und iPhone) schickt die Datei direkt über das WLAN.

## 5. Abgleichen im Alltag

- **PC:** Abgleich → „Jetzt abgleichen“. Liest die Datei, führt zusammen und schreibt den neuen Stand zurück.
- **iPhone (im Heim-WLAN):**
  1. „Tresor-Datei vom PC öffnen und zusammenführen“ → Datei auf dem PC-Server wählen.
  2. „Aktuellen Stand zurück auf den PC speichern“ → „In Dateien sichern“ → PC-Ordner → vorhandene Datei ersetzen.

Pro Eintrag gewinnt immer die neuere Änderung. Löschungen werden mit übertragen.

## 6. Kontoauszug importieren

1. Im Online-Banking unter „Umsätze“ den Zeitraum wählen und als **CSV** exportieren.
2. In der App: Buchungen → „CSV importieren“ → Datei wählen.
3. Spaltenzuordnung prüfen (ist vorausgefüllt), Kategorien in der Vorschau anpassen, importieren.

## 7. Aktienkurse einrichten

1. Auf **finnhub.io** kostenlos registrieren („Get free API key“).
2. Schlüssel in der App unter Einstellungen → Aktienkurse eintragen.
3. Im kostenlosen Plan sind vor allem US-Börsen verfügbar. Viele große deutsche Firmen sind auch dort gelistet (z. B. SAP).

Datenschutz: Bei der Kursabfrage wird nur das Aktienkürzel an Finnhub geschickt. Bestände, Kaufkurse und alle anderen Daten bleiben auf dem Gerät.

## 8. Sicherheit und Sicherung

- Die App sperrt sich nach 5 Minuten Inaktivität (einstellbar).
- Lade regelmäßig unter Abgleich → **„Sicherung herunterladen“** eine Sicherung herunter, z. B. auf einen USB-Stick. Sie ist verschlüsselt.
- Wird das iPhone zurückgesetzt oder die App vom Home-Bildschirm gelöscht, sind die Daten auf dem iPhone weg. Sie lassen sich aus der Tresor-Datei auf dem PC wiederherstellen.
- **Masterpasswort vergessen = Daten verloren.** Das ist der Preis dafür, dass niemand außer dir sie lesen kann.

## Technik (für später)

- Reine Web-App (HTML, CSS, JavaScript), ohne Server und ohne Fremdbibliotheken außer Tesseract.js (Texterkennung, Apache-2.0-Lizenz, liegt lokal im Ordner `vendor`).
- Verschlüsselung: zufälliger AES-256-GCM-Datenschlüssel, geschützt durch PBKDF2-SHA-256 (600.000 Runden) aus dem Masterpasswort bzw. WebAuthn-PRF aus dem Passkey.
- Content-Security-Policy erlaubt Netzwerkzugriffe nur auf die eigene Adresse und auf finnhub.io.
- Daten liegen in IndexedDB des Browsers, Dokumente als einzeln verschlüsselte Dateien.
