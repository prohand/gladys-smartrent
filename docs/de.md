# SmartRent

Steuern Sie die SmartRent-Geräte Ihrer Wohnung aus Gladys: Türschlösser, Thermostate, Schalter, Dimmer, Wasser- und Bewegungsmelder. SmartRent stattet Mietwohnungen in den USA und Kanada aus; die Integration nutzt dasselbe Konto wie die SmartRent-Bewohner-App.

## Funktionsweise

SmartRent-Hubs bieten keinen lokalen Zugriff: Die Integration nutzt die SmartRent-Cloud, wie die Bewohner-App. Änderungen (Tür entriegelt, neue Temperatur, Leck) kommen in Echtzeit an; eine vollständige Aktualisierung im gewählten Intervall liefert zusätzlich Online-Status und Batteriestand.

## Installation

1. Öffnen Sie in Gladys **Integrationen** und dann den Store der externen Integrationen.
2. Suchen Sie **SmartRent** und klicken Sie auf **Installieren**.
3. Warten Sie, bis der Container gestartet ist: Die Integration erscheint in der Liste.

## Konfiguration

Öffnen Sie den Reiter **Konfiguration** der Integration:

- **E-Mail** und **Passwort**: die Ihres SmartRent-Bewohnerkontos.
- **Zwei-Faktor-Code**: leer lassen, außer Ihr Konto nutzt die Zwei-Faktor-Authentifizierung. Speichern Sie dann einmal: SmartRent sendet Ihnen einen Code (SMS oder E-Mail), und der Status fragt danach. Geben Sie den Code in dieses Feld ein und speichern Sie erneut. Die Sitzung bleibt danach erhalten: Beim Neustart der Integration ist kein neuer Code nötig.
- **Aktualisierungsintervall (s)**: wie oft alles von SmartRent neu gelesen wird (standardmäßig 300 s, mindestens 60 s).

Speichern: Der Status zeigt **Verbunden**. Die Schaltfläche **Verbindung testen** verbindet sich neu und zeigt die Anzahl der gefundenen Geräte; mit Zwei-Faktor-Authentifizierung fordert sie auch einen neuen Code an, wenn der vorherige abgelaufen ist.

## Geräte

Öffnen Sie den Reiter **Erkennung** und fügen Sie die gewünschten Geräte hinzu:

| SmartRent-Gerät | In Gladys                                                                                 |
| --------------- | ----------------------------------------------------------------------------------------- |
| Türschloss      | Schloss (ver-/entriegeln), letztes Schlossereignis („Unlocked by keypad“...), Batterie    |
| Thermostat      | Temperatur, Luftfeuchtigkeit, Heiz- und Kühlsollwert, Modus, Lüftermodus, Betriebszustand |
| Schalter        | Ein/Aus                                                                                   |
| Dimmer          | Helligkeit (0-100 %)                                                                      |
| Wassermelder    | Wasserleck, Batterie                                                                      |
| Bewegungsmelder | Bewegung, Batterie                                                                        |

Temperaturen sind in Grad **Fahrenheit**, der Einheit von SmartRent. Ein Gerät offline zeigt das Abzeichen **nicht erreichbar**.

## Szenen und Dashboards

**Szenen-Auslöser**:

- **Tür ver- oder entriegelt**: Filter nach Schloss und neuem Zustand; Variablen: Zustand, Name des Schlosses, Schlossereignis (wer oder was es entriegelt hat).
- **Wasserleck erkannt**: Filter nach Melder; Variable: Name des Melders.
- **Gerät offline oder wieder online**: Filter nach Gerät und Status; Variablen: Status, Gerätename.
- **Batterie schwach**: Die Batterie eines Geräts fällt unter 20 %; Variablen: Batteriestand, Gerätename.

**Szenen-Aktionen**:

- **Tür ver- oder entriegeln**: Ausgabe „Verriegelung angefordert“.
- **Alle Türen verriegeln**: verriegelt jede noch offene Tür; Ausgabe: Anzahl der Türen, die verriegelt werden.
- **Thermostat einstellen**: Modus, Lüftermodus, Heiz- und Kühlsollwert (°F); leere Felder bleiben unverändert.
- **SmartRent-Geräte aktualisieren**: Ausgaben Anzahl der Geräte und der Geräte offline.

**Dashboard-Widget** — **SmartRent-Wohnung**: verriegelte Türen, Live-Temperatur der Thermostate, Zustand jedes Schlosses und Wassermelders, Geräte offline, mit den Schaltflächen **Alle verriegeln** (mit Bestätigung) und **Aktualisieren**.

## Hilfe

Eine Frage oder ein Problem? Fragen Sie im [Gladys-Community-Forum](https://community.gladysassistant.com) oder eröffnen Sie ein Issue im [GitHub-Repository](https://github.com/prohand/gladys-smartrent/issues).
