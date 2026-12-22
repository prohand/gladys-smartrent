# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.1.1] - 2026-12-22

### Fixed

- A SmartRent server that never answers no longer blocks the reads for up to five
  minutes: every request now gives up after 15 seconds.
- An error of Gladys while the connection status is reported (restart, too many
  requests) no longer stops the integration, nor the connection retries.

## [1.1.0] - 2026-12-18

### Added

- First version of the SmartRent integration, created from the Gladys JavaScript template.
- SmartRent account login through the SmartRent cloud (e-mail and password, two-factor code), with the session kept across restarts.
- Devices: door locks (lock/unlock, last lock event), thermostats (temperature, humidity, heating and cooling setpoints in °F, mode, fan mode, operating state), switches, dimmers, water leak and motion sensors, battery levels.
- Real-time updates and commands through the SmartRent socket, plus a full refresh at a configurable interval; offline devices show the "unreachable" badge.
- Scene triggers: door locked or unlocked, water leak detected, device offline or back online, battery low.
- Scene actions: lock or unlock a door, lock all doors, set a thermostat, refresh the devices.
- "SmartRent apartment" dashboard widget, with the "Lock all" and "Refresh" buttons.
- "Test the connection" action in the Configuration screen.
- Manifest, messages and documentation in English, French, German and Spanish.

### Changed

- `@gladysassistant/integration-sdk` checked at its latest version (0.16.1).

### Removed

- The example devices, weather provider and demo widget of the template.

[Unreleased]: https://github.com/prohand/gladys-smartrent/compare/v1.1.1...HEAD
[1.1.1]: https://github.com/prohand/gladys-smartrent/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/prohand/gladys-smartrent/releases/tag/v1.1.0
