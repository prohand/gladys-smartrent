# SmartRent

Control the SmartRent devices of your apartment from Gladys: door locks, thermostats, switches, dimmers, water leak and motion sensors. SmartRent equips rental apartments in the United States and Canada; the integration uses the same account as the SmartRent resident app.

## How it works

SmartRent hubs have no local access: the integration goes through the SmartRent cloud, like the resident app does. Changes (a door unlocked, a new temperature, a leak) arrive in real time; a full refresh at the interval of your choice also brings the online status and the battery levels.

## Installation

1. In Gladys, open **Integrations**, then the external integrations store.
2. Search for **SmartRent** and click **Install**.
3. Wait for the container to start: the integration shows up in the list.

## Configuration

Open the **Configuration** tab of the integration:

- **E-mail** and **Password**: those of your SmartRent resident account.
- **Two-factor code**: leave it empty, unless your account uses two-factor authentication. In that case, save once: SmartRent sends you a code (text message or e-mail) and the status asks for it. Enter the code in this field and save again. The session is then kept, no new code is needed when the integration restarts.
- **Refresh interval (s)**: how often everything is re-read from SmartRent (300 s by default, 60 s minimum).

Save: the status shows **Connected**. The **Test the connection** button reconnects and tells how many devices were found; with two-factor authentication, it also asks SmartRent for a new code when the previous one expired.

## Devices

Open the **Discovery** tab and add the devices you want:

| SmartRent device | In Gladys                                                                             |
| ---------------- | ------------------------------------------------------------------------------------- |
| Door lock        | Lock (lock/unlock), last lock event ("Unlocked by keypad"...), battery                |
| Thermostat       | Temperature, humidity, heating and cooling setpoints, mode, fan mode, operating state |
| Switch           | On/off                                                                                |
| Dimmer           | Level (0-100 %)                                                                       |
| Leak sensor      | Water leak, battery                                                                   |
| Motion sensor    | Motion, battery                                                                       |

Temperatures are in degrees **Fahrenheit**, the unit SmartRent uses. A device offline shows the **unreachable** badge.

## Scenes and dashboards

**Scene triggers**:

- **Door locked or unlocked**: filter by lock and new state; variables: state, lock name, lock event (who or what unlocked it).
- **Water leak detected**: filter by sensor; variable: sensor name.
- **Device offline or back online**: filter by device and status; variables: status, device name.
- **Battery low**: the battery of a device drops below 20 %; variables: battery level, device name.

**Scene actions**:

- **Lock or unlock a door**: output "lock requested".
- **Lock all doors**: locks every door not locked yet; output: number of doors being locked.
- **Set a thermostat**: mode, fan mode, heating and cooling setpoints (°F); empty fields are left as they are.
- **Refresh SmartRent devices**: outputs the number of devices and of devices offline.

**Dashboard widget** — **SmartRent apartment**: locked doors, live temperature of the thermostats, state of each lock and leak sensor, devices offline, with the **Lock all** (asks for a confirmation) and **Refresh** buttons.

## Help

A question or a problem? Ask on the [Gladys community forum](https://community.gladysassistant.com) or open an issue on the [GitHub repository](https://github.com/prohand/gladys-smartrent/issues).
