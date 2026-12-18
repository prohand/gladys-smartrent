# SmartRent

Control the SmartRent devices of your apartment from [Gladys Assistant](https://gladysassistant.com): door locks, thermostats, switches, dimmers, water leak and motion sensors, through the SmartRent cloud (the hubs have no local access). Real-time updates, scene triggers (lock changed, leak, offline device, battery low), scene actions (lock, lock all, thermostat, refresh) and a dashboard widget.

_Pilotez depuis Gladys les serrures, thermostats, interrupteurs et détecteurs de fuite SmartRent de votre logement._

An external integration for [Gladys Assistant](https://gladysassistant.com), built with the official SDK [`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js) (`^0.16.1`), from the [official JavaScript template](https://github.com/GladysAssistant/integration-template-js).

> Status: in development. Follow the progress in the [issues](https://github.com/prohand/gladys-smartrent/issues).

Not affiliated with SmartRent. The SmartRent protocol (REST API and Phoenix socket of control.smartrent.com) follows the one used by the Home Assistant integration ([smartrent-py](https://github.com/ZacheryThomas/smartrent.py)).

## Install

From Gladys: **Integrations** → external integrations store → **SmartRent** → **Install**.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

## Develop

```bash
npm install
npm test
npm run lint
npm run format:check
```

Edit in the browser: https://github.dev/prohand/gladys-smartrent · Open in a codespace: https://codespaces.new/prohand/gladys-smartrent

The Docker image is published by the **Release** workflow as `ghcr.io/prohand/gladys-smartrent:1.0.0`. SDK reference: [SDK README](https://github.com/GladysAssistant/integration-sdk-js#readme). Manifest and release process: [template README](https://github.com/GladysAssistant/integration-template-js#readme).

## License

[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)
