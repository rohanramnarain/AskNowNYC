# AskNowNYC · B36.2 browser measurements

Build /assets/home-CGep_aOh.js in headless Chrome 159.0.8154.113. 30 registered capabilities, 50 examples, 400 individual page visits. Desktop used 1440 × 960 and mobile used 390 × 844 with touch emulation. See [the audit method](../plan.md#b36--performance-privacy-and-spark-capacity).

All sizes are decimal MB. Cold includes the page and the selected lookup. Repeat opens the same lookup in another tab in that profile. Download columns count local response bodies after compression. External files were mirrored locally and counted separately. A zero can still involve cache validation requests. Memory includes the page and workers after the result settles. Worker memory is a subset of that total. Each cell shows desktop / mobile, or one value when they round to the same size.

## Chrome with a disk cache

| Lookup | Site cold | Site repeat | External cold | External repeat | Repeat 304s | Memory cold | Memory repeat | Workers cold |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Homepage | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 6.99 / 7.01 | 7.02 / 7.06 | 0.00 |
| Address suggestions | 7.74 | 0.00 | 0.00 | 0.00 | 2 | 39.80 / 39.92 | 39.80 / 39.85 | 30.56 |
| Bus timepoints | 19.06 | 0.00 | 0.00 | 0.00 | 1 | 31.71 / 31.75 | 31.68 / 31.72 | 20.14 |
| Law summary with semantic ranking | 7.44 | 0.00 | 23.17 | 0.00 | 2 | 120.46 / 120.43 | 120.94 / 120.46 | 110.12 |
| Outdoor heat | 8.37 | 0.00 | 0.02 | 0.00 | 2 | 46.01 / 45.99 | 45.97 / 45.93 | 30.56 |
| Summer temperature by neighborhood | 1.04 | 0.00 | 0.09 | 0.00 | 1 | 15.58 / 15.62 | 15.58 / 15.57 | 0.00 |
| Permit history | 16.41 | 0.00 | 0.00 | 0.00 | 4 | 109.25 / 109.38 | 109.17 / 109.31 | 93.15 / 93.22 |
| Law summary with Data Saver | 1.35 | 0.00 | 0.00 | 0.00 | 2 | 31.29 / 31.34 | 31.32 / 31.16 | 20.48 |
| Exact Charter citation | 1.70 | 0.00 | 0.00 | 0.00 | 2 | 21.98 / 21.97 | 21.92 / 21.99 | 13.24 |
| Building watchlist | 16.41 | 0.00 | 0.00 | 0.00 | 4 | 109.68 / 109.67 | 109.67 / 109.70 | 93.17 / 93.16 |
| HPD violations | 12.33 | 0.00 | 0.00 | 0.00 | 4 | 91.83 / 91.30 | 91.29 / 91.27 | 75.00 |
| Rent stabilization | 9.40 | 0.00 | 0.00 | 0.00 | 4 | 57.88 / 57.80 | 57.85 | 41.53 |
| Contract timeline | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 9.01 / 9.04 | 9.02 / 9.05 | 0.00 |
| Licenses and SLAM | 9.28 | 0.00 | 0.00 | 0.00 | 3 | 58.13 / 58.20 | 58.13 / 58.26 | 41.14 / 41.09 |
| District maps | 7.86 | 0.00 | 0.00 | 0.00 | 2 | 47.31 / 47.83 | 47.28 / 47.35 | 33.74 |
| After-hours permits | 8.82 | 0.00 | 0.00 | 0.00 | 4 | 51.38 / 51.62 | 51.56 | 30.56 |
| Stormwater flooding | 15.17 | 0.00 | 0.00 | 0.00 | 4 | 70.26 / 70.19 | 70.07 / 70.27 | 53.31 |
| Step-free stations | 8.59 | 0.00 | 0.00 | 0.00 | 4 | 47.36 / 47.34 | 47.19 / 47.35 | 30.56 |
| BikeStat | 8.94 | 0.00 | 0.00 | 0.00 | 3 | 50.41 / 49.88 | 49.82 / 49.86 | 30.56 |
| Pantries and SNAP | 8.61 | 0.00 | 0.00 | 0.00 | 4 | 47.75 / 47.76 | 47.77 / 47.71 | 30.56 |
| Pantries and SNAP in Spanish | 8.61 | 0.00 | 0.00 | 0.00 | 4 | 47.78 / 47.84 | 47.75 / 47.70 | 30.56 |
| Street trees | 15.29 | 0.00 | 0.00 | 0.00 | 3 | 79.48 / 79.52 | 79.41 / 79.42 | 69.01 |
| Playgrounds | 8.62 | 0.00 | 0.00 | 0.00 | 4 | 47.97 / 48.04 | 48.02 / 48.05 | 30.56 |
| BoardStat | 0.42 | 0.00 | 0.00 | 0.00 | 1 | 9.32 / 9.40 | 9.37 / 9.39 | 0.00 |
| Community board budget | 0.42 | 0.00 | 0.00 | 0.00 | 1 | 9.14 / 9.22 | 9.17 / 9.18 | 0.00 |
| Public seating | 8.74 | 0.00 | 0.00 | 0.00 | 4 | 48.52 / 48.63 | 48.55 / 48.57 | 30.56 |
| Alternate-side parking | 3.18 | 0.00 | 0.00 | 0.00 | 3 | 38.67 / 38.75 | 38.71 / 38.69 | 21.48 |
| Council funding | 8.12 | 0.00 | 0.00 | 0.00 | 2 | 43.76 / 43.87 | 43.86 | 30.56 |
| Public hearings | 8.58 | 0.00 | 0.00 | 0.00 | 3 | 46.89 / 46.99 | 46.88 / 46.94 | 30.56 |
| Trash and recycling | 9.53 | 0.00 | 0.00 | 0.00 | 3 | 50.89 / 50.91 | 50.88 / 50.90 | 30.56 |
| Park projects | 8.71 | 0.00 | 0.00 | 0.00 | 4 | 47.52 / 47.56 | 47.59 / 47.64 | 30.56 |
| Public computers | 8.61 | 0.00 | 0.00 | 0.00 | 4 | 47.81 | 47.78 / 47.80 | 30.56 |
| Rain gardens | 8.66 | 0.00 | 0.00 | 0.00 | 4 | 47.67 / 47.73 | 47.67 / 47.69 | 30.56 |
| Free Wi-Fi | 8.63 | 0.00 | 0.00 | 0.00 | 4 | 47.43 / 47.49 | 47.52 / 47.47 | 30.56 |
| Restaurant grades | 10.21 | 0.00 | 0.00 | 0.00 | 4 | 67.06 / 67.14 | 67.00 / 67.10 | 50.46 |
| Open Streets | 8.60 | 0.00 | 0.00 | 0.00 | 4 | 47.29 / 47.31 | 47.26 / 47.27 | 30.56 |
| Traffic crashes | 9.06 | 0.00 | 0.00 | 0.00 | 4 | 49.50 / 49.51 | 49.42 / 49.36 | 30.56 |
| Public restrooms | 8.62 | 0.00 | 0.00 | 0.00 | 4 | 48.00 / 47.80 | 48.00 / 48.03 | 30.56 |
| Poverty Atlas rate | 0.52 | 0.00 | 0.00 | 0.00 | 1 | 11.38 | 11.33 / 11.41 | 0.00 |
| Poverty rate by address | 7.85 | 0.00 | 0.00 | 0.00 | 2 | 41.99 / 42.03 | 42.01 / 41.97 | 30.56 |
| Poverty threshold | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 10.04 / 10.06 | 10.09 / 10.10 | 0.00 |
| Workforce1 | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 8.82 / 8.90 | 8.83 / 8.90 | 0.00 |
| EquityNYC broadband | 8.49 | 0.00 | 0.00 | 0.00 | 2 | 46.13 / 46.05 | 46.13 / 46.12 | 30.56 |
| Workforce placements | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 8.88 / 9.02 | 8.98 / 9.02 | 0.00 |
| School funding | 0.57 | 0.00 | 0.00 | 0.00 | 1 | 11.63 / 11.64 | 11.61 / 11.69 | 0.00 |
| School funding by address | 7.90 | 0.00 | 0.00 | 0.00 | 2 | 42.82 / 42.87 | 42.79 / 42.80 | 30.56 |
| Neighborhood Internet | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 8.78 / 8.84 | 8.82 / 8.85 | 0.00 |
| Monthly bus speeds | 0.95 | 0.00 | 0.00 | 0.00 | 1 | 12.72 / 12.69 | 12.76 / 12.81 | 0.00 |
| B41 public handoff | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 8.89 / 8.92 | 8.86 / 8.91 | 0.00 |
| Search Performance | 0.10 | 0.00 | 0.00 | 0.00 | 1 | 1.22 / 1.34 | 1.13 / 1.24 | 0.00 |

0 of 100 repeat visits transferred a response body. Revalidations returning HTTP 304 totaled 258.

## Chrome with a temporary in-memory cache

| Lookup | Site cold | Site repeat | External cold | External repeat | Repeat 304s | Memory cold | Memory repeat | Workers cold |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Homepage | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 7.05 | 7.01 / 7.07 | 0.00 |
| Address suggestions | 7.74 | 0.00 | 0.00 | 0.00 | 2 | 39.88 / 39.87 | 39.86 / 39.87 | 30.56 |
| Bus timepoints | 19.06 | 0.00 | 0.00 | 0.00 | 1 | 31.71 / 31.76 | 31.69 / 31.71 | 20.14 |
| Law summary with semantic ranking | 7.44 | 0.00 | 23.17 | 0.00 | 2 | 120.40 / 120.43 | 120.46 / 120.42 | 110.12 |
| Outdoor heat | 8.37 | 0.00 | 0.02 | 0.00 | 2 | 46.53 / 46.00 | 45.88 / 45.98 | 30.56 |
| Summer temperature by neighborhood | 1.04 | 0.00 | 0.09 | 0.00 | 1 | 15.62 / 15.59 | 15.58 / 15.57 | 0.00 |
| Permit history | 16.41 | 0.00 | 0.00 | 0.00 | 4 | 109.33 / 109.29 | 109.12 / 109.28 | 93.21 / 93.16 |
| Law summary with Data Saver | 1.35 | 0.00 | 0.00 | 0.00 | 2 | 31.28 / 31.33 | 30.73 / 31.20 | 20.48 |
| Exact Charter citation | 1.70 | 0.00 | 0.00 | 0.00 | 2 | 21.98 / 21.96 | 22.00 / 21.95 | 13.24 |
| Building watchlist | 16.41 | 0.00 | 0.00 | 0.00 | 4 | 109.66 / 110.27 | 109.50 / 109.71 | 93.20 / 93.12 |
| HPD violations | 12.33 | 0.00 | 0.00 | 0.00 | 4 | 91.31 / 91.34 | 91.29 / 91.28 | 75.00 |
| Rent stabilization | 9.40 | 0.00 | 0.00 | 0.00 | 4 | 57.86 / 57.75 | 57.93 / 58.42 | 41.53 |
| Contract timeline | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 9.07 / 9.04 | 9.02 / 9.00 | 0.00 |
| Licenses and SLAM | 9.28 | 0.00 | 0.00 | 0.00 | 3 | 58.27 / 58.28 | 58.26 / 58.27 | 41.13 |
| District maps | 7.86 | 0.00 | 0.00 | 0.00 | 2 | 47.19 / 47.34 | 47.33 / 47.35 | 33.74 |
| After-hours permits | 8.82 | 0.00 | 0.00 | 0.00 | 4 | 51.58 / 51.63 | 51.56 / 51.63 | 30.56 |
| Stormwater flooding | 15.17 | 0.00 | 0.00 | 0.00 | 4 | 70.25 / 70.83 | 70.25 / 70.26 | 53.31 |
| Step-free stations | 8.59 | 0.00 | 0.00 | 0.00 | 4 | 47.39 / 47.34 | 47.36 | 30.56 |
| BikeStat | 8.94 | 0.00 | 0.00 | 0.00 | 3 | 49.89 / 49.83 | 49.87 / 49.88 | 30.56 |
| Pantries and SNAP | 8.61 | 0.00 | 0.00 | 0.00 | 4 | 47.72 / 47.74 | 47.74 / 47.79 | 30.56 |
| Pantries and SNAP in Spanish | 8.61 | 0.00 | 0.00 | 0.00 | 4 | 48.37 / 47.85 | 47.75 / 47.74 | 30.56 |
| Street trees | 15.29 | 0.00 | 0.00 | 0.00 | 3 | 79.49 / 79.42 | 79.47 / 79.49 | 69.01 |
| Playgrounds | 8.62 | 0.00 | 0.00 | 0.00 | 4 | 48.05 / 48.07 | 48.02 / 48.05 | 30.56 |
| BoardStat | 0.42 | 0.00 | 0.00 | 0.00 | 1 | 9.30 / 9.37 | 9.33 / 9.40 | 0.00 |
| Community board budget | 0.42 | 0.00 | 0.00 | 0.00 | 1 | 9.12 / 9.22 | 9.19 / 9.22 | 0.00 |
| Public seating | 8.74 | 0.00 | 0.00 | 0.00 | 4 | 48.49 / 48.62 | 48.55 | 30.56 |
| Alternate-side parking | 3.18 | 0.00 | 0.00 | 0.00 | 3 | 38.62 / 38.72 | 38.67 / 38.64 | 21.48 |
| Council funding | 8.12 | 0.00 | 0.00 | 0.00 | 2 | 43.85 / 43.87 | 43.85 / 43.92 | 30.56 |
| Public hearings | 8.58 | 0.00 | 0.00 | 0.00 | 3 | 46.93 / 46.91 | 46.89 / 46.92 | 30.56 |
| Trash and recycling | 9.53 | 0.00 | 0.00 | 0.00 | 3 | 50.86 / 50.85 | 50.84 / 50.85 | 30.56 |
| Park projects | 8.71 | 0.00 | 0.00 | 0.00 | 4 | 47.62 / 47.55 | 47.61 / 47.65 | 30.56 |
| Public computers | 8.61 | 0.00 | 0.00 | 0.00 | 4 | 47.77 / 47.86 | 47.72 / 47.84 | 30.56 |
| Rain gardens | 8.66 | 0.00 | 0.00 | 0.00 | 4 | 47.72 / 47.74 | 47.69 / 47.72 | 30.56 |
| Free Wi-Fi | 8.63 | 0.00 | 0.00 | 0.00 | 4 | 47.51 / 47.57 | 47.52 / 47.51 | 30.56 |
| Restaurant grades | 10.21 | 0.00 | 0.00 | 0.00 | 4 | 67.00 / 67.13 | 66.98 / 67.07 | 50.46 |
| Open Streets | 8.60 | 0.00 | 0.00 | 0.00 | 4 | 47.27 / 47.33 | 47.12 / 47.27 | 30.56 |
| Traffic crashes | 9.06 | 0.00 | 0.00 | 0.00 | 4 | 49.39 / 49.49 | 49.45 / 49.48 | 30.56 |
| Public restrooms | 8.62 | 0.00 | 0.00 | 0.00 | 4 | 48.02 | 47.92 / 47.97 | 30.56 |
| Poverty Atlas rate | 0.52 | 0.00 | 0.00 | 0.00 | 1 | 11.41 | 11.31 / 11.43 | 0.00 |
| Poverty rate by address | 7.85 | 0.00 | 0.00 | 0.00 | 2 | 41.99 / 42.06 | 41.94 / 42.04 | 30.56 |
| Poverty threshold | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 10.08 / 10.10 | 10.08 / 10.12 | 0.00 |
| Workforce1 | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 8.87 / 8.89 | 8.87 / 8.91 | 0.00 |
| EquityNYC broadband | 8.49 | 0.00 | 0.00 | 0.00 | 2 | 46.11 / 46.18 | 46.08 / 46.10 | 30.56 |
| Workforce placements | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 8.99 / 9.02 | 8.98 / 9.02 | 0.00 |
| School funding | 0.57 | 0.00 | 0.00 | 0.00 | 1 | 11.62 / 11.64 | 11.61 / 11.69 | 0.00 |
| School funding by address | 7.90 | 0.00 | 0.00 | 0.00 | 2 | 42.83 / 42.86 | 42.79 / 42.83 | 30.56 |
| Neighborhood Internet | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 8.82 / 8.83 | 8.74 / 8.80 | 0.00 |
| Monthly bus speeds | 0.95 | 0.00 | 0.00 | 0.00 | 1 | 12.68 / 12.80 | 12.75 / 12.81 | 0.00 |
| B41 public handoff | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 8.83 / 8.92 | 8.88 | 0.00 |
| Search Performance | 0.10 | 0.00 | 0.00 | 0.00 | 1 | 1.23 / 1.33 | 1.13 / 1.22 | 0.00 |

0 of 100 repeat visits transferred a response body. Revalidations returning HTTP 304 totaled 258.

## Several questions in one tab

Each download is the additional transfer for that step. Memory is the current total after each step. The last row measures the cleared page immediately after choosing New question.

| Step | Site | External | Memory | Worker memory | Workers | HTTP 304s |
|---|---:|---:|---:|---:|---:|---:|
| Homepage | 0.41 | 0.00 | 6.99 / 7.01 | 0.00 | 0 | 0 |
| Public restrooms | 8.22 | 0.00 | 47.81 / 47.84 | 30.56 | 1 | 0 |
| Public seating | 0.16 | 0.00 | 49.54 / 49.50 | 30.55 | 1 | 2 |
| Step-free stations | 0.02 | 0.00 | 48.80 / 48.83 | 30.55 | 1 | 2 |
| Street trees | 7.55 | 0.00 | 82.95 / 82.92 | 69.00 | 2 | 1 |
| HPD violations | 3.76 | 0.00 | 93.23 / 93.12 | 75.00 | 2 | 2 |
| Permit history | 7.82 | 0.00 | 111.61 / 111.55 | 93.21 / 93.11 | 2 | 2 |
| Bus timepoints | 18.54 | 0.00 | 34.00 / 34.12 | 20.13 / 20.14 | 1 | 0 |
| Law summary with semantic ranking | 7.04 | 23.17 | 124.61 / 124.63 | 110.12 | 1 | 0 |
| Public restrooms | 0.00 | 0.00 | 50.28 / 50.30 | 30.55 | 1 | 3 |
| After New question | 0.00 | 0.00 | 14.25 / 14.30 | 0.00 | 0 | 0 |

Compare with the [original measurements](b36-tool-audit.md). The nine questions use a disk profile. The separate 50-case matrix uses both profile types.

## Reproduce locally

Use Node 20.19+, Playwright and Chrome. Set `ASKNOWNYC_PLAYWRIGHT` to the Playwright module path and `ASKNOWNYC_CHROME` to the Chrome executable if not using the defaults. The [runner](../scripts/audit-tool-downloads.mjs) requires the two pinned heat CSVs and the pinned tokenizer, configuration and quantized ONNX files in the local caches specified at the top. It stops when fixtures are missing. No login or Firebase connection is needed for these browser measurements.

```sh
npm run build
node scripts/audit-tool-downloads.mjs
node scripts/audit-tool-downloads.mjs --private
node scripts/audit-tool-downloads.mjs --journey
node scripts/audit-tool-downloads.mjs --cache-check
node scripts/audit-tool-downloads.mjs --cache-check --private
node scripts/report-tool-audit.mjs --check-reuse
```
