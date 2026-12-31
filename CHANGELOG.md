# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- `weather brief --list-gauges` aligns station names, distances, 24-hour totals and IDs, with a footer for the shared source and observation time.

## [0.6.5] - 2026-12-30

### Changed

- `weather brief` shows USGS station names when available. Station IDs remain available in `--list-gauges` and JSON.

## [0.6.4] - 2026-12-30

### Changed

- In weighted mode, `weather brief` shows each gauge's 24-hour rainfall total beside its distance.

## [0.6.3] - 2026-12-30

### Added

- `weather brief --list-gauges` lists local stations. Use `--gauge` with `nearest`, `weighted` or a station ID and save the choice with `weather config --gauge`.

### Changed

- `weather brief` compares stations across both supported networks by default and shows each contributing gauge's distance.

## [0.6.2] - 2026-12-30

### Changed

- `weather brief` prefers recent nearby U.S. rain gauges, shows the station and local observation time, and labels Open-Meteo estimates when a gauge is unavailable.

## [0.6.1] - 2026-12-30

### Added

- `weather brief` reports estimated rainfall for the previous 24 hours when rain has fallen. JSON distinguishes a dry period from incomplete history.

## [0.6.0] - 2026-12-30

### Added

- `weather brief [location...]` shows current conditions, the local high and low, peak hourly precipitation chance, and an optional outdoor window. Supports default locations, unit overrides and `--json`.
- Added hourly intervals to the shared forecast. Older cache entries refresh on the next weather lookup.

### 🔧 Improved

- Publish from `main` only when the merged commits include a `feat:`, `fix:`, `perf:`, `revert:`, or breaking change, following Conventional Commits. Documentation, test, CI, and dependency-chore merges no longer cut an npm patch or a GitHub Release. A tracked version bumped above every publication still releases.

## [0.5.10] - 2026-12-08

### 💥 Breaking

- Require Node.js 22.22.1+ on the 22.x line or Node.js 24+; drop Node.js 20 and 23 support.

### 📦 Dependencies

- Upgrade `boxen` (`8.0.1` to `9.0.0`), `commander` (`14.0.3` to `15.1.0`), `ora` (`9.3.0` to `10.0.0`), and `lint-staged` (`16.4.0` to `17.7.0`).
- Update `cross-spawn` in `package-lock.json`, leaving `npm audit` clean.

### 🧪 Testing

- Add `tests/unit/interactivePrompts.test.js`, exercising the real Inquirer 14 prompt flow, config persistence, and Boxen 9 rendering.
- Run CI lint and coverage on Node.js 22.22.1, and tests on Node.js 22.22.1, current 22, and 24.

## [0.5.9] - 2026-12-06

### 🧪 Testing

- Replace the smoke test with one that packs the npm tarball, installs it in a temporary directory, and checks the installed binary's `--help`, `--version`, and a fixture-backed San Ramon forecast. The old script passed even when the version check failed.

## [0.5.8] - 2026-12-05

### 📦 Dependencies

- Bump the development npm-minor-patch group with four updates.

## [0.5.7] - 2026-11-28

### 📦 Dependencies

- Bump the npm-minor-patch group with three updates.

## [0.5.6] - 2026-11-28

### 🔧 Improved

- Add `.coderabbit.yaml` so CodeRabbit reviews each new pull request once and skips automatic incremental reviews on later pushes. Manual review requests stay available; CI and human review are unchanged.

## [0.5.5] - 2026-11-26

### 🐛 Fixed

- Honor and validate the `metric`, `imperial`, `celsius`, and `fahrenheit` units aliases instead of silently ignoring them.
- Reject malformed coordinate pairs instead of attempting a lookup.
- Convert marine current velocity to m/s.
- Compare temperatures in a common unit.
- Align radar output with the upcoming intervals.
- Distinguish missing radar data from dry weather.
- Show forecast times in the location's time zone.
- Keep JSON stdout machine-readable.

## [0.5.4] - 2026-11-23

### 📦 Dependencies

- Bump the npm-minor-patch group with four updates.

## [0.5.3] - 2026-11-14

### 🔧 Improved

- Emphasize the Feels Like, Humidity, UV Index, Pressure, and Dew Point labels in bold, ending the emphasis at the colon so readings stay in regular weight and terminal spacing is unchanged.

## [0.5.2] - 2026-11-14

### 🐛 Fixed

- Restore unquoted multiword subcommands; `weather forecast san ramon ca` no longer reports excess arguments.
- Restore interactive prompts and `weather config` under Inquirer 14.
- Convert provider dew points to Fahrenheit exactly once instead of twice.
- Retry timed-out GET requests with a fresh deadline per bounded attempt, reporting diagnostics on stderr while leaving canceled requests, timed-out writes, and permanent client errors unretried.

### 🔧 Improved

- Preserve city words such as Imperial, match full provider state and province names, reject unmatched explicit regions, and prefer exact full city names before inferred suffixes. Portland ME stays in Maine, and Sa Pa, Mae On, and Yen My keep their names.
- Refresh the shared GitHub and npm README with a versionless title and live npm badge.

### 📦 Caching

- Bump the cache schema to 5 so previously cached mixed-unit reports are discarded.

## [0.5.1] - 2026-11-14

### ✨ Added

- Publish a new npm patch automatically after successful `main` CI, then create the matching GitHub Release. Build-only version updates avoid commits to `main`; queued runs, source-commit metadata, retry handling, and live ancestry checks prevent duplicate publication and keep older completed builds from replacing `latest`.

### 🔒 Security

- Sanitize provider text before it reaches the terminal or disk, including malformed array values, and strip terminal escape sequences before unsafe punctuation.
- Tighten existing POSIX cache and config directories and files before reads.
- Pin workflow actions, publish with npm provenance, and add secret-scanning rules.

### 🐛 Fixed

- Request the supported `precipitation_probability_max` daily field so weather requests stop failing with HTTP 400, and label the current-conditions rain chance as the daily maximum.
- Route shared flags placed after a subcommand to that subcommand, including the `watch --json` regression.

### 📦 Caching

- Bump the cache schema to 4 so previously cached unsanitized provider text cannot bypass the new provider-to-display boundary.

### 📦 Dependencies

- Consolidate six reviewed dependency updates, including `axios` `1.20.0`, `Vite` `8.3.4`, `Vitest` `4.1.12`, and `follow-redirects` `1.16.2`.
- Bump `inquirer` to `14.2.5`, `chalk` to `6.0.1`, the Vitest major group, and the GitHub Actions group.

### 🧪 Testing

- Add an aggregate CI check named `test` that requires every Node matrix job to succeed. Branch protection already required this context, but only the per-version `test (20)`, `test (22)`, and `test (24)` contexts were emitted.

### 📚 Documentation

- Fix outdated repository links in the README.

## [0.5.0] - 2026-08-01

### 🏗️ Architecture (deep-module refactor)

- **Extracted `src/formatters.js`** — pure formatting functions (temperature, wind, UV, dew point, CAPE, solar radiation, alerts) moved out of `display.js`, which dropped from 824 lines / 22 exports to a deep rendering module with 5 public entry points.
- **Extracted `src/weatherReport.js`** — `normalizeToOwmShape` now lives in a module that owns the canonical `WeatherReport` shape flowing from API to display, so the OWM-compat shape is an internal adapter detail instead of a contract every caller memorizes.
- **Extracted `src/commands/index.js`** — command registration moved out of `index.js` (548 → 15 lines) into a single `registerAll(program)` seam, with a shared `runCurrentCommand` helper eliminating 8× duplicated fetch-display-cache wiring.
- **Extracted `src/units.js`** — temperature conversion/resolution logic was scattered across `weather.js`, `display.js`, and `config.js`; now consolidated in one module.
- **Extracted `src/api/geocode.js`** — location parsing and geocoding result selection merged into one module (previously split across `locationParser.js` and `openmeteo.js`).

### ✨ Added

- **New commands** (from the `feat/four-new-commands` branch): `watch` (auto-refresh loop with countdown), `history` (Open-Meteo Archive API), `marine` (wave height/direction/period/sea surface temp), and consistent `--json` raw output across commands.
- **`CONTEXT.md`** domain glossary (Location, WeatherReport, Forecast, Current, Alert, Scene, Palette, Formatter, Render entry point, Unit system, Display unit, Cache, Config, HTTP client).
- **`docs/adr/0001-deepen-modules.md`** — architecture decision record for the deep-module refactor.
- **`docs/agents/`** — skill-suite scaffold (issue tracker, triage labels, domain docs) wiring up the engineering skills.
- **`.gitleaks.toml`** — project-specific secret-scanning rules plus a historical-commit allowlist.

### 🔧 Improved

- Hardened `geocode` — non-array results now throw `UPSTREAM_DATA_ERROR` (502); an explicit-but-unmatched country constraint throws `LOCATION_NOT_FOUND` instead of silently falling back.
- Removed 3 dead exports (`DEFAULT_FRAME_DELAY`, `FAHRENHEIT_COUNTRIES`, `getRegionalTempUnit`) and an unused `chalk` import in `marine.js`.
- Synced `AGENTS.md` with the `## Agent skills` block from `CLAUDE.md`.

## [0.4.0] - 2026-04-26

### 💥 Breaking

- **Full data-source cutover from OpenWeatherMap to [Open-Meteo](https://open-meteo.com).** No API key, no signup, no `WEATHER_API_KEY` env var, no OS keychain.
- Removed the `weather auth` subcommand (`auth set`, `auth test`) — there's no longer anything to authenticate.
- Removed dependencies: `@napi-rs/keyring`, `dotenv`. `.env.example` deleted.
- Error codes `API_KEY_MISSING` and `API_KEY_INVALID` removed (exit code 2 retired).
- Cache schema bumped to v2; pre-0.4 entries from `.weather-cache.json` are silently discarded on first read.

### ✨ Added

- `src/api/openmeteo.js` — geocoding + forecast + air-quality client that normalizes Open-Meteo responses into the existing display shape.
- `src/api/wmoToOwm.js` — WMO weather-code → OWM-condition-code table (preserves the ascii `SCENE_MAP`) and US-AQI → 1–5 normalization.

### 🔧 Improved

- Eliminated the "fetch twice for units" round-trip — country auto-detect now uses the geocoding result directly, dropping one HTTP call per request.
- `locationParser` `IN`/`DE` collisions (Indiana vs India, Delaware vs Germany) are no longer load-bearing for unit detection — geocoding handles disambiguation.
- Replaced deprecated `String.prototype.substr` in HTTP client.

## [0.3.2] - 2025-08-26

### 🐛 **Fixed**

- **State Code Support**: Fixed US state code (CA) to country code (US) conversion for OpenWeatherMap API
- **Data Structure Error**: Fixed "Cannot read properties of undefined" error in weather display
- **CLI Crashes**: Removed duplicate command definitions that were causing application crashes

### 🔧 **Improved**

- **Location Flexibility**: Now accepts locations with or without comma separators
- **State Mapping**: Added automatic state-to-country code mapping for all 50 US states
- **Error Messages**: Enhanced error messages with helpful examples like "San Ramon, US"
- **Data Validation**: Added proper data structure validation in display module

### 🧪 **Tested**

- Works with `weather "San Ramon, CA"` - automatically converts to US
- Case insensitive: `weather "san ramon, ca"` works correctly
- Flexible input: `weather "san ramon"` works without state/country code
- Invalid locations show helpful error messages

## [0.3.1] - 2025-08-25

### 📦 **NPM Package Release**

- **Global Installation**: Now available as `weather-cli-16bit` on npm
- **Unique Package Name**: Uses scoped name to avoid npm conflicts
- **Proper Bin Structure**: Added `bin/weather.js` executable with cross-platform compatibility
- **NPM Ready**: Complete package configuration with proper files, engines, and metadata

### 🔧 **Package Configuration**

- **Semantic Versioning**: Updated to v0.3.1 following semver standards
- **Node.js Requirements**: Requires Node.js v14.0.0 or higher
- **Cross-Platform Support**: Works on macOS, Windows, and Linux
- **NPM Ignore**: Proper `.npmignore` file excluding development files

### 📚 **Documentation Updates**

- **Installation Guide**: Updated README with npm installation instructions
- **Package Information**: Added NPM package details and update commands
- **Usage Examples**: Enhanced examples for global installation
- **Version Alignment**: All version references updated to v0.3.1

## [0.3.2-pre] - 2025-08-25

### 🔍 **Added**

- **Smart location parsing** that automatically tries multiple search formats
- **Flexible location input** - works with just city names, no state/country required
- **Automatic fallback searches** - tries variations like "US" and "USA"
- **Better error messages** showing all attempted searches
- **Support for multiple formats**: "City", "City, State", "City, Country", zip codes

### 🐛 **Fixed**

- Resolved merge conflicts from v0.3.0 integration
- Fixed duplicate code sections in index.js
- Corrected auth command structure
- Fixed command parsing for various input formats

### 📝 **Changed**

- Enhanced location search algorithm for better results
- Improved error messages with helpful suggestions
- Updated documentation with new examples

## [0.3.0] - 2025-01-08

### 🔒 **Security**

- **OS Keychain Integration** - API keys stored securely using keytar
- **Zero Exposure** - API keys never appear in logs or error messages
- **Input Sanitization** - Comprehensive protection against injection attacks
- **Auth Commands** - New `weather auth set` and `weather auth test` commands

### ⚡ **Reliability**

- **No More Crashes** - Eliminated all process.exit() calls from libraries
- **Smart Retry Logic** - Automatic retry with exponential backoff
- **Structured Errors** - Specific error codes with recovery suggestions
- **Timeout Protection** - 5-second timeout prevents hanging requests

### 📦 **Caching**

- **Size Limits** - Maximum 100 entries prevent unlimited growth
- **Age Limits** - 7-day maximum age for cache entries
- **LRU Eviction** - Intelligent removal of least-used entries
- **Cache Safety** - Failures don't affect weather lookups

## [0.0.24] - 2025-01-07

### 🎨 **Added**

- **Horizontal layout** with responsive design that adapts to terminal width
- **City, State format requirement** for better location accuracy
- **Enhanced location display** with city name in cyan and state/country in yellow
- **Modular architecture** split from 920-line file into 4 focused modules
- **Enhanced caching system** with 30-minute expiration and cleanup tools
- **Responsive design** with three layout modes (compact, medium, full)
- **Visual improvements** with emojis and better color coding
- **Cache management commands** with statistics and cleanup options
- **Security enhancements** with proper .env management and API key protection
- **Better error handling** with informative messages and validation

### 🏗️ **Architecture Changes**

- **Split monolithic file** into modular structure:
  - `src/weather.js` - API calls and weather logic
  - `src/cache.js` - Caching with expiration
  - `src/display.js` - UI formatting and output
  - `src/config.js` - Configuration management
- **Enhanced caching** with automatic expiration and cleanup
- **Improved error handling** with secure error messages
- **Better validation** for location format requirements

### 🔒 **Security**

- **Fixed .env file tracking** - Removed from git to prevent API key exposure
- **Updated dependencies** - Fixed security vulnerabilities in inquirer
- **Secure error messages** - No API key exposure in error output
- **Proper .gitignore** - Ensures sensitive files stay local
- **Clean documentation** - Removed API keys from documentation

### 🎯 **Breaking Changes**

- **Required format change**: Now requires `"City, State"` or `"City, Country"` format
- **Old format no longer works**: `weather "London"` now requires `weather "London, UK"`
- **Enhanced validation**: Clear error messages when format is incorrect

### 📊 **Performance**

- **Reduced API calls** through intelligent caching
- **Better cache management** with automatic expiration
- **Improved response times** with cache hit optimization
- **Memory optimization** with proper cleanup of expired entries

### 🧪 **Testing**

- **Added test files** for modules, basic functionality, and responsive design
- **Performance testing** with benchmarks and metrics
- **Security testing** with API key validation checks
- **Module testing** for all new modular components

### 📚 **Documentation**

- **Updated README** with new features and requirements
- **Added comprehensive examples** for all new features
- **Security documentation** with best practices
- **Installation guides** for different use cases

## [0.0.23] - 2025-01-06

### 🔒 **Security**

- Updated vulnerable dependencies
- Enhanced API key validation
- Improved error handling

## [0.0.22] - 2025-01-05

### ✨ **Added**

- Initial beta release
- Basic weather functionality
- Interactive mode
- Forecast support
- Cache system

### 🐛 **Fixed**

- Various bug fixes and improvements

---

## Version History

- **v0.0.24** (Current) - Major release with horizontal layout and modular architecture
- **v0.0.23** - Security improvements and dependency updates
- **v0.0.22** - Initial beta release with basic functionality

## Migration Guide

### From v0.0.22 to v0.0.24

**Breaking Changes:**

1. **Location Format**: Now requires `"City, State"` format

   ```bash
   # Old (no longer works)
   weather "London"

   # New (required)
   weather "London, UK"
   ```

2. **Installation**: Updated dependencies require reinstall

   ```bash
   npm install -g weather-cli
   ```

3. **Configuration**: Enhanced .env management
   ```bash
   cp .env.example .env
   # Edit with your API key
   ```

**New Features:**

- Horizontal layout with responsive design
- Enhanced caching with expiration
- Better error messages and validation
- Modular architecture for better maintainability

## Contributing

For information on contributing to this project, see [CONTRIBUTING.md](CONTRIBUTING.md).

---

**Maintained by 16bitweather** | Part of the 16bitweather suite of weather tools
