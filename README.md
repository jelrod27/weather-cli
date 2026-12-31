# weather-cli-16bit

[![npm version](https://badge.fury.io/js/weather-cli-16bit.svg)](https://www.npmjs.com/package/weather-cli-16bit)
[![CI](https://github.com/jelrod27/weather-cli/actions/workflows/ci.yml/badge.svg)](https://github.com/jelrod27/weather-cli/actions/workflows/ci.yml)
![License](https://img.shields.io/badge/license-MIT-blue)
![Node.js](https://img.shields.io/badge/node-22.22.1%2B%20%7C%2024%2B-brightgreen)

Weather for your terminal: current conditions, forecasts, ASCII art, and a compact
status line for your shell prompt or tmux. Powered by
[Open-Meteo](https://open-meteo.com/), with **no API key or account required**.

Type a location naturally: `weather San Ramon CA` works without quotes.

<p align="center">
  <img src="https://raw.githubusercontent.com/jelrod27/weather-cli/main/docs/media/weather-cli-demo.gif" alt="Terminal running weather London --art --art-style retro, showing an ASCII city scene above a current-conditions panel" width="760">
</p>

## Install and get started

Requires **Node.js 22.22.1 or newer on the 22.x line, or Node.js 24+** (Node.js 20 and 23 are not supported) and npm. Supports macOS, Linux, and Windows.

```bash
npm install -g weather-cli-16bit
weather San Ramon CA
weather London
weather 94583
```

The npm package is named `weather-cli-16bit`; the installed command is `weather`.

```bash
weather config                     # choose a default location, interactive units, and cache lifetime
weather                            # interactive mode
weather --help                     # list commands and options
weather --version                  # show the installed version
```

To update an existing installation:

```bash
npm install -g weather-cli-16bit@latest
weather --version
```

Publishing a release does not automatically update an already installed CLI.

## Everyday examples

```bash
weather brief San Ramon CA                  # today at a glance
weather forecast san ramon ca               # next 24 hours, no quotes needed
weather 5day Paris                          # five-day forecast
weather now "San Ramon CA" --fahrenheit     # force Fahrenheit
weather compare "New York" London          # compare two locations
weather coords 37.7749,-122.4194             # latitude and longitude
weather London --art                        # add an ASCII weather scene
weather London --art --animate              # animate the scene in an interactive terminal
weather now London --json                   # request JSON weather data
weather London -f                           # current conditions plus the next 24 hours
```

Location-taking commands accept several words without quotes, including
`weather forecast san ramon ca`. `forecast` is a subcommand: start it with
`weather forecast`. For `weather compare`, quote each multiword city so the two
locations stay separate. Put options after the subcommand:
`weather now London --fahrenheit --json`.

`-f` is the short form of `--forecast`, which appends the next 24 hours to the
current conditions instead of replacing them.

<p align="center">
  <img src="https://raw.githubusercontent.com/jelrod27/weather-cli/main/docs/media/weather-cli-alerts.gif" alt="weather San Ramon CA --art resolving an unquoted multiword location, showing two NWS cold weather advisories above the current-conditions panel in Fahrenheit" width="720">
</p>

Unquoted multiword locations resolve to the right city, active NWS alerts render
above the panel, and US locations report Fahrenheit automatically.

## Commands

| Command                                           | What it does                                                  |
| ------------------------------------------------- | ------------------------------------------------------------- |
| `weather [location...]`                           | Show current conditions; no arguments starts interactive mode |
| `weather now [location...]`                       | Show current conditions explicitly                            |
| `weather brief [location...]`                     | Summarize today and suggest a time outdoors                   |
| `weather forecast [location...]`                  | Show the next 24 hours                                        |
| `weather 5day [location...]`                      | Show the five-day forecast                                    |
| `weather compare <city1> <city2>`                 | Compare weather in two locations                              |
| `weather coords <lat,lon>`                        | Look up weather by coordinates                                |
| `weather radar [location...]`                     | Show precipitation information for the next hour              |
| `weather watch [location...]`                     | Refresh the weather display on an interval                    |
| `weather marine [location...]`                    | Show wave and ocean conditions for a coastal location         |
| `weather history [location...] --date YYYY-MM-DD` | Show historical weather for one date                          |
| `weather status [location...]`                    | Print a compact line for a shell prompt or tmux               |
| `weather config`                                  | Set a default location, units, and cache lifetime             |
| `weather cache`                                   | Show cache statistics                                         |
| `weather cache --clear`                           | Clear the cache (`-c` is the short form)                      |
| `weather cache --clean`                           | Remove expired cache entries                                  |
| `weather interactive` or `weather i`              | Start interactive mode                                        |

For commands with an optional location, set a default with `weather config` to
avoid supplying it each time. Run `weather <command> --help` for the options
supported by that command.

### Daily brief

Run `weather brief San Ramon CA` or use `weather brief` for your default location.
The brief uses the local date and time at the selected place. It shows current
conditions, today's high and low, and the highest hourly chance of precipitation
remaining today. The time range covers the forecast hour. Precipitation can
begin at any point in that hour.

When rain has fallen, the brief shows a rolling 24-hour total, its source
and the local time the period ended. A San Ramon example looks like this.

```text
Rain 24h  1.87 in
Source    Danville Library · Contra Costa County · 2.98 mi away
Observed  9:42 AM PST
```

The default is the **nearest** qualifying U.S. gauge within 10 km (6.2 miles).
Distances are measured from the coordinates returned for the requested place.
For a city, this may be several miles from your home. The brief compares
[USGS precipitation gauges](https://api.waterdata.usgs.gov/docs/ogcapi/)
and [Contra Costa County RainMap](https://www.ccflood.us/rainmap.html)
where available. Reports must be no more than 90 minutes old. USGS readings
must cover the full day at regular intervals. Gauges can include melted snow.

```bash
weather brief --list-gauges         # IDs, distances and 24-hour totals
weather brief --gauge weighted      # average up to three gauges for this run
weather brief --gauge 34            # use Rocky Ridge near San Ramon
weather config --gauge 34           # save a preferred station
weather config --gauge weighted     # save weighted mode instead
weather config --gauge nearest      # restore the default
```

The gauge list aligns station names, distances, 24-hour totals and station
IDs in columns. Like the weighted brief, it shows the shared source and
observation time below the readings.

Use `--gauge` on `brief` to override the saved choice for one run. Use the
exact ID from the list, including the `USGS-` prefix for USGS stations.
The brief uses USGS station names where available and falls back to station
IDs if a name is missing. The list and JSON output retain the IDs. If a
preferred station is unavailable or out of range, the brief tells you and
uses the nearest qualifying gauge. The saved choice stays in place.

Weighted mode uses the closest three reporting stations, or two when only two
qualify. A gauge twice as close gets twice the weight. A station at the exact
location or a lone reporting gauge supplies the reading directly. The brief
shows each gauge's rolling 24-hour total beside its distance. A single footer
shows the shared source and observation time. When sources or times differ,
the brief shows those details beside the corresponding gauges.

If no qualifying gauge is available, including outside the U.S., the brief
labels the total `(estimated)` and shows `Source    Open-Meteo` and a
`Through` time. This estimate sums 96 consecutive 15-minute intervals of
rain and showers from [Open-Meteo](https://open-meteo.com/en/docs).
It excludes snow and can change as the model updates.

Fahrenheit uses inches and miles. Celsius uses millimeters and kilometers. Alerts leave the total
visible. The brief omits these lines for dry days or incomplete data.
In `--json`, `rainfall24h` includes `amount`, `unit`, `end` (Unix seconds),
`estimated` and `source`. Gauge observations also include `station`,
`stationId` and `distanceKm`. Weighted results have `estimated: true`, use
the latest contributing time for `end` and include a `stations` array with
individual readings, times, distances and fractional weights.
`gaugeSelection` records the requested choice and the method used.
A dry period has a zero amount. Missing or invalid data gives `null`.

<p align="center">
  <img src="https://raw.githubusercontent.com/jelrod27/weather-cli/main/docs/media/weather-cli-brief.gif" alt="weather brief Melbourne showing light drizzle, a 78% precipitation chance from 3 PM to 4 PM and an outdoor window from 7 PM to 8 PM" width="542">
</p>

The outdoor suggestion looks for up to four consecutive full hours of daylight
with clear or cloudy skies, 10–28°C (50–82°F), wind below 8 m/s (about 18 mph)
and less than a 30% chance of precipitation. Longer windows win, then drier
ones, then earlier ones. If none qualify, the line is omitted. Active alerts
replace tips and outdoor suggestions. Alerts are currently available only in the US.

`weather brief London --celsius --json` returns the summary, including the
location's time zone and Unix seconds for each interval's `start` and `end`.
Missing intervals are `null`. The command uses the regular forecast cache,
refreshes after local midnight, and needs no additional service or API key.

### Watch, marine, and historical weather

```bash
weather watch London --interval 5
weather marine "San Francisco"
weather history London --date 2025-07-15
```

Watch mode refreshes the display every five minutes by default; `--interval`
accepts 1–60 minutes. Press Ctrl+C to stop it. Reports still use the configured
cache lifetime, so a display refresh does not always make a new API request.

Marine data depends on the location and provider coverage. Historical weather
uses the Open-Meteo Archive API; choose a past date with available data.

## Units and JSON

Weather reports for named locations select units from the location automatically.
Coordinate lookups default to metric. The units saved by `weather config` apply
to interactive mode; other commands use automatic units unless overridden.
On supported weather commands, override the units with:

| Option                              | Value                   |
| ----------------------------------- | ----------------------- |
| `--celsius`                         | Celsius temperatures    |
| `--fahrenheit`                      | Fahrenheit temperatures |
| `-u metric` or `--units metric`     | Metric units            |
| `-u imperial` or `--units imperial` | Imperial units          |

Marine and historical weather currently use metric units.

Current weather, daily briefs, forecasts, coordinates, radar, marine, history, compare, and
status support `--json`. Each successful run writes a single JSON document to
stdout, whether it fetches or uses the cache. `watch --json` streams one JSON
document per line (NDJSON), without clearing the screen or printing banners.

```bash
weather London --celsius
weather forecast Tokyo --json
weather marine "San Francisco" --json
```

## ASCII art and themes

```bash
weather London --art
weather London --art-only
weather London --art-style retro
weather --list-themes
weather --preview-themes
```

`--art-style` accepts a named theme or `random`. Add `--animate` for animation
in an interactive terminal, or `--no-art` to disable art for a command.

`retro`, `cyberpunk`, and `tokyo-night` below are three of the fourteen palettes:

<p align="center">
  <img src="https://raw.githubusercontent.com/jelrod27/weather-cli/main/docs/media/weather-cli-themes.gif" alt="The same London scene rendered in the retro, cyberpunk, and tokyo-night palettes" width="680">
</p>

The `default` palette picks day or night colours from the location's local time,
so the same command looks different depending on where and when you run it:

<p align="center">
  <img src="https://raw.githubusercontent.com/jelrod27/weather-cli/main/docs/media/weather-cli-day.gif" alt="weather Tokyo --art showing the daytime palette with clouds and a sunlit ground" width="720">
</p>

## Shell prompt and tmux

`weather status` reads the local cache by default, without a weather API request
or spinner. It exits with code `1` when the requested report is missing or stale,
allowing your prompt to omit the weather until the cache is refreshed.

Set a default location and fetch its report first:

```bash
weather config
weather status --refresh               # fetch the configured default location if needed
weather status
weather status --format compact
weather status --format minimal
weather status --no-emoji              # omit the weather icon
```

You can also pass a location directly: `weather status London`. Add `--refresh`
to fetch data if the report is missing or stale, and `--no-emoji` to leave out
the weather icon when your prompt already shows one.

For Starship, add this to `~/.config/starship.toml`:

```toml
[custom.weather]
command = "weather status --format compact"
when = "weather status --format compact"
format = "[$output]($style) "
```

For tmux, add this to `~/.tmux.conf`:

```text
set -g status-right '#(weather status --format compact) | %H:%M'
```

## Configuration and caching

`weather config` prompts for a default location, temperature units, and a cache
lifetime between 1 and 1,440 minutes. The default cache lifetime is 30 minutes.
Current-weather and forecast commands reuse a cached report for the same
location and unit preference until it expires.

The default files are:

| File                                | Purpose                |
| ----------------------------------- | ---------------------- |
| `~/.config/weather-cli/config.json` | User preferences       |
| `~/.cache/weather-cli/cache.json`   | Cached weather reports |

`XDG_CONFIG_HOME` and `XDG_CACHE_HOME` override those base directories. Use
`weather cache --clear` to discard cached reports before the next lookup.

Weather lookups retry transient failures, including timed-out GET requests, up to
three times. Each attempt has a five-second timeout. Retry messages go to stderr;
if every attempt fails, the command reports a network error. Persistent timeouts
can still require checking your connection or waiting for the provider to recover.

## Releases and this README

This repository uses **one root `README.md` for both GitHub and npm**. GitHub
shows changes when they reach the repository. npm shows the README included in a
published package; editing GitHub alone does not update the npm page.

After a PR is merged to `main` and its CI checks pass, the release workflow
publishes a new npm patch version and creates a matching GitHub Release, but
only when the merged commits include `feat:`, `fix:`, `perf:`, `revert:`, or a
breaking change. Documentation, test, CI, and dependency-chore merges land on
`main` without a release. Unmerged PRs and feature branches are not published,
and npm can take a few minutes to finish processing a release.

The release version is chosen at publish time from the published registry and
Git tags, so `package.json` here keeps the base version the workflow counts from
and is not bumped for each release. That base version can therefore trail what
is on npm; run `npm view weather-cli-16bit version` to see what is published.

In a clone, `weather --version` runs whichever `weather` is on your `PATH`, which
may still be an earlier global install. Run the clone directly instead:

```bash
npm start -- --version   # run bin/weather.js from this checkout
npm link                 # or point the weather command at this checkout
```

The package contains the CLI, its source, and the README, license, and changelog
listed in `package.json`. It does not contain the entire GitHub repository:
tests, workflow files, issues, and PR discussions do not ship with the package.

See the [release guide](https://github.com/jelrod27/weather-cli/blob/main/docs/releasing.md)
for versioning, trusted publishing, and retries, or browse
[GitHub Releases](https://github.com/jelrod27/weather-cli/releases) for published versions.

## Development

```bash
git clone https://github.com/jelrod27/weather-cli.git
cd weather-cli
npm ci
npm link
```

| Command                 | Purpose                                  |
| ----------------------- | ---------------------------------------- |
| `npm test`              | Run the test suite once                  |
| `npm run test:watch`    | Watch tests while developing             |
| `npm run test:coverage` | Check coverage                           |
| `npm run lint`          | Run ESLint                               |
| `npm run format:check`  | Check formatting                         |
| `npm run format`        | Format files with Prettier               |
| `npm run dev`           | Restart the CLI when source files change |

CI runs lint, formatting, coverage, secret scanning, and tests on Node 22.22.1,
current Node 22, and Node 24. Contribute through a PR to `main`.

## Links and license

- [npm package](https://www.npmjs.com/package/weather-cli-16bit)
- [Source code](https://github.com/jelrod27/weather-cli)
- [Report an issue](https://github.com/jelrod27/weather-cli/issues)
- [Changelog](https://github.com/jelrod27/weather-cli/blob/main/CHANGELOG.md)
- [Open-Meteo](https://open-meteo.com/)
- [16bitweather](https://16bitweather.co/)

MIT — see the [license](https://github.com/jelrod27/weather-cli/blob/main/LICENSE).
