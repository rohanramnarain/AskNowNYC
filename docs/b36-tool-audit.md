# AskNowNYC · B36.1 browser measurements

Build /assets/home-CmsfDj4O.js in headless Chrome 159.0.8154.113. 30 registered capabilities, 50 examples, 400 individual page visits. Desktop used 1440 × 960 and mobile used 390 × 844 with touch emulation. See [the audit method](../plan.md#b36--performance-privacy-and-spark-capacity).

The final measurements include corrected browser replays for School funding by address.

All sizes are decimal MB. Cold includes the page and the selected lookup. Repeat opens the same lookup in another tab in that profile. Download columns count local response bodies after compression. External files were mirrored locally and counted separately. A zero can still involve cache validation requests. Memory includes the page and workers after the result settles. Worker memory is a subset of that total. Each cell shows desktop / mobile, or one value when they round to the same size.

## Chrome with a disk cache

| Lookup | Site cold | Site repeat | External cold | External repeat | Repeat 304s | Memory cold | Memory repeat | Workers cold |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Homepage | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 7.00 / 7.05 | 7.03 / 7.07 | 0.00 |
| Address suggestions | 7.74 | 0.00 | 0.00 | 0.00 | 2 | 39.79 / 39.84 | 39.82 / 39.83 | 30.52 |
| Bus timepoints | 19.06 | 0.00 | 0.00 | 0.00 | 1 | 31.67 / 31.66 | 31.65 | 20.09 |
| Law summary with semantic ranking | 7.44 | 0.00 | 23.17 | 0.00 | 2 | 120.47 / 121.02 | 120.85 / 120.99 | 110.12 |
| Outdoor heat | 8.37 | 0.00 | 0.02 | 0.00 | 2 | 46.42 / 45.91 | 45.94 / 45.92 | 30.52 |
| Summer temperature by neighborhood | 1.04 | 0.00 | 0.09 | 0.00 | 1 | 15.58 / 15.61 | 15.54 / 15.61 | 0.00 |
| Permit history | 16.41 | 0.00 | 0.00 | 0.00 | 4 | 109.20 / 109.16 | 109.16 / 109.20 | 93.16 / 93.10 |
| Law summary with Data Saver | 1.35 | 0.00 | 0.00 | 0.00 | 2 | 30.73 / 30.79 | 30.68 / 31.31 | 20.48 |
| Exact Charter citation | 1.70 | 0.00 | 0.00 | 0.00 | 2 | 21.94 / 21.99 | 21.96 / 21.94 | 13.24 |
| Building watchlist | 16.41 | 0.00 | 0.00 | 0.00 | 4 | 109.56 / 109.54 | 109.58 / 109.49 | 93.14 / 93.09 |
| HPD violations | 12.33 | 0.00 | 0.00 | 0.00 | 4 | 91.18 / 91.73 | 91.12 / 91.22 | 74.94 / 74.93 |
| Rent stabilization | 9.40 | 0.00 | 0.00 | 0.00 | 4 | 57.77 / 57.63 | 57.73 / 57.77 | 41.45 |
| Contract timeline | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 8.99 / 9.02 | 8.97 / 8.99 | 0.00 |
| Licenses and SLAM | 9.28 | 0.00 | 0.00 | 0.00 | 3 | 58.17 / 58.06 | 58.10 / 58.19 | 41.09 |
| District maps | 7.86 | 0.00 | 0.00 | 0.00 | 2 | 47.25 / 47.30 | 47.22 / 47.26 | 33.70 |
| After-hours permits | 8.82 | 0.00 | 0.00 | 0.00 | 4 | 51.48 / 51.50 | 51.52 | 30.52 |
| Stormwater flooding | 15.17 | 0.00 | 0.00 | 0.00 | 4 | 69.97 / 70.16 | 69.98 / 70.15 | 53.23 |
| Step-free stations | 8.59 | 0.00 | 0.00 | 0.00 | 4 | 47.29 / 47.28 | 47.26 / 47.30 | 30.52 |
| BikeStat | 8.94 | 0.00 | 0.00 | 0.00 | 3 | 49.57 / 49.58 | 49.52 / 49.50 | 30.52 |
| Pantries and SNAP | 8.61 | 0.00 | 0.00 | 0.00 | 4 | 47.65 / 47.69 | 47.66 / 47.72 | 30.52 |
| Pantries and SNAP in Spanish | 8.61 | 0.00 | 0.00 | 0.00 | 4 | 47.69 / 47.72 | 47.69 / 47.75 | 30.52 |
| Street trees | 15.29 | 0.00 | 0.00 | 0.00 | 3 | 79.27 / 79.39 | 79.36 / 79.31 | 68.93 |
| Playgrounds | 8.62 | 0.00 | 0.00 | 0.00 | 4 | 47.90 / 47.99 | 48.00 / 47.99 | 30.52 |
| BoardStat | 0.42 | 0.00 | 0.00 | 0.00 | 1 | 9.31 / 9.37 | 9.34 / 9.37 | 0.00 |
| Community board budget | 0.42 | 0.00 | 0.00 | 0.00 | 1 | 9.19 / 9.14 | 9.17 / 9.20 | 0.00 |
| Public seating | 8.74 | 0.00 | 0.00 | 0.00 | 4 | 48.51 / 48.47 | 48.48 / 48.42 | 30.52 |
| Alternate-side parking | 3.18 | 0.00 | 0.00 | 0.00 | 3 | 38.57 / 38.66 | 38.54 / 38.64 | 21.45 |
| Council funding | 8.12 | 0.00 | 0.00 | 0.00 | 2 | 43.79 / 43.85 | 43.67 / 43.81 | 30.52 |
| Public hearings | 8.58 | 0.00 | 0.00 | 0.00 | 3 | 46.84 / 46.91 | 46.78 / 46.80 | 30.52 |
| Trash and recycling | 9.53 | 0.00 | 0.00 | 0.00 | 3 | 50.76 / 50.78 | 50.67 / 50.75 | 30.52 |
| Park projects | 8.71 | 0.00 | 0.00 | 0.00 | 4 | 47.54 / 47.59 | 47.59 / 47.57 | 30.52 |
| Public computers | 8.61 | 0.00 | 0.00 | 0.00 | 4 | 47.70 / 47.71 | 47.68 / 47.71 | 30.52 |
| Rain gardens | 8.66 | 0.00 | 0.00 | 0.00 | 4 | 47.60 / 47.69 | 47.60 / 47.62 | 30.52 |
| Free Wi-Fi | 8.63 | 0.00 | 0.00 | 0.00 | 4 | 47.38 / 47.44 | 47.40 / 47.45 | 30.52 |
| Restaurant grades | 10.21 | 0.00 | 0.00 | 0.00 | 4 | 66.86 / 66.99 | 66.92 / 67.00 | 50.38 |
| Open Streets | 8.60 | 0.00 | 0.00 | 0.00 | 4 | 47.16 / 47.22 | 47.15 / 47.16 | 30.52 |
| Traffic crashes | 9.06 | 0.00 | 0.00 | 0.00 | 4 | 49.39 / 49.37 | 49.38 | 30.52 |
| Public restrooms | 8.62 | 0.00 | 0.00 | 0.00 | 4 | 47.82 / 47.89 | 47.94 / 47.91 | 30.52 |
| Poverty Atlas rate | 0.52 | 0.00 | 0.00 | 0.00 | 1 | 11.35 / 11.36 | 11.36 / 11.38 | 0.00 |
| Poverty rate by address | 7.85 | 0.00 | 0.00 | 0.00 | 2 | 41.95 / 41.96 | 41.87 / 41.92 | 30.52 |
| Poverty threshold | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 10.01 / 10.04 | 10.04 / 10.03 | 0.00 |
| Workforce1 | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 8.80 / 8.87 | 8.84 / 8.85 | 0.00 |
| EquityNYC broadband | 8.49 | 0.00 | 0.00 | 0.00 | 2 | 46.00 / 46.06 | 46.02 / 46.03 | 30.52 |
| Workforce placements | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 8.92 / 8.99 | 8.96 | 0.00 |
| School funding | 0.57 | 0.00 | 0.00 | 0.00 | 1 | 11.60 / 11.65 | 11.57 / 11.63 | 0.00 |
| School funding by address | 7.90 | 0.00 | 0.00 | 0.00 | 2 | 42.76 / 42.70 | 42.73 / 42.75 | 30.52 |
| Neighborhood Internet | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 8.69 / 8.81 | 8.75 / 8.82 | 0.00 |
| Monthly bus speeds | 0.95 | 0.00 | 0.00 | 0.00 | 1 | 12.74 / 12.66 | 12.72 / 12.69 | 0.00 |
| B41 public handoff | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 8.82 / 8.88 | 8.81 / 8.88 | 0.00 |
| Search Performance | 0.10 | 0.00 | 0.00 | 0.00 | 1 | 1.23 / 1.21 | 1.26 / 1.34 | 0.00 |

0 of 100 repeat visits transferred a response body. Revalidations returning HTTP 304 totaled 258.

## Chrome with a temporary in-memory cache

| Lookup | Site cold | Site repeat | External cold | External repeat | Repeat 304s | Memory cold | Memory repeat | Workers cold |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Homepage | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 7.00 | 7.00 / 7.05 | 0.00 |
| Address suggestions | 7.74 | 7.33 | 0.00 | 0.00 | 2 | 39.79 | 39.80 / 39.81 | 30.52 |
| Bus timepoints | 19.06 | 18.54 | 0.00 | 0.00 | 1 | 31.57 / 31.63 | 31.63 / 31.60 | 20.08 / 20.09 |
| Law summary with semantic ranking | 7.44 | 0.00 | 23.17 | 0.00 | 2 | 120.39 / 120.41 | 120.36 / 120.50 | 110.12 |
| Outdoor heat | 8.37 | 7.33 | 0.02 | 0.00 | 2 | 45.91 / 45.93 | 45.94 / 45.81 | 30.52 |
| Summer temperature by neighborhood | 1.04 | 0.00 | 0.09 | 0.00 | 1 | 15.55 / 15.58 | 15.54 / 15.56 | 0.00 |
| Permit history | 16.41 | 15.15 | 0.00 | 0.00 | 4 | 109.14 / 109.26 | 109.07 / 109.20 | 93.09 / 93.16 |
| Law summary with Data Saver | 1.35 | 0.00 | 0.00 | 0.00 | 2 | 30.78 / 31.32 | 30.76 / 31.27 | 20.48 |
| Exact Charter citation | 1.70 | 0.00 | 0.00 | 0.00 | 2 | 21.93 | 21.96 / 21.95 | 13.24 |
| Building watchlist | 16.41 | 15.15 | 0.00 | 0.00 | 4 | 109.50 / 109.55 | 109.48 / 109.57 | 93.06 / 93.16 |
| HPD violations | 12.33 | 7.33 | 0.00 | 0.00 | 4 | 91.15 / 91.19 | 91.20 / 91.23 | 74.94 / 74.93 |
| Rent stabilization | 9.40 | 7.33 | 0.00 | 0.00 | 4 | 57.63 / 57.77 | 57.72 / 58.33 | 41.45 |
| Contract timeline | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 8.99 | 8.99 / 9.02 | 0.00 |
| Licenses and SLAM | 9.28 | 7.33 | 0.00 | 0.00 | 3 | 58.16 / 58.06 | 58.15 / 58.20 | 41.09 / 41.07 |
| District maps | 7.86 | 7.33 | 0.00 | 0.00 | 2 | 47.27 / 47.12 | 47.09 / 47.27 | 33.70 |
| After-hours permits | 8.82 | 7.33 | 0.00 | 0.00 | 4 | 51.47 | 51.44 / 51.52 | 30.52 |
| Stormwater flooding | 15.17 | 13.92 | 0.00 | 0.00 | 4 | 70.13 / 70.19 | 70.09 / 70.18 | 53.23 |
| Step-free stations | 8.59 | 7.33 | 0.00 | 0.00 | 4 | 47.30 / 47.28 | 47.24 / 47.21 | 30.52 |
| BikeStat | 8.94 | 7.33 | 0.00 | 0.00 | 3 | 49.57 / 49.56 | 49.54 / 49.53 | 30.52 |
| Pantries and SNAP | 8.61 | 7.33 | 0.00 | 0.00 | 4 | 47.64 / 47.67 | 47.69 / 47.68 | 30.52 |
| Pantries and SNAP in Spanish | 8.61 | 7.33 | 0.00 | 0.00 | 4 | 47.68 / 47.74 | 47.67 | 30.52 |
| Street trees | 15.29 | 14.88 | 0.00 | 0.00 | 3 | 79.33 / 79.41 | 79.36 / 79.38 | 68.93 |
| Playgrounds | 8.62 | 7.33 | 0.00 | 0.00 | 4 | 47.95 / 47.96 | 47.96 / 47.93 | 30.52 |
| BoardStat | 0.42 | 0.00 | 0.00 | 0.00 | 1 | 9.34 | 9.30 / 9.38 | 0.00 |
| Community board budget | 0.42 | 0.00 | 0.00 | 0.00 | 1 | 9.13 / 9.19 | 9.16 / 9.19 | 0.00 |
| Public seating | 8.74 | 7.33 | 0.00 | 0.00 | 4 | 48.48 / 48.51 | 48.48 / 48.46 | 30.52 |
| Alternate-side parking | 3.18 | 0.00 | 0.00 | 0.00 | 3 | 38.62 / 38.58 | 38.63 / 38.64 | 21.45 |
| Council funding | 8.12 | 7.33 | 0.00 | 0.00 | 2 | 43.82 / 43.85 | 43.76 / 43.81 | 30.52 |
| Public hearings | 8.58 | 7.33 | 0.00 | 0.00 | 3 | 46.86 / 46.91 | 46.81 / 46.83 | 30.52 |
| Trash and recycling | 9.53 | 7.33 | 0.00 | 0.00 | 3 | 50.76 / 50.78 | 50.76 / 50.83 | 30.52 |
| Park projects | 8.71 | 7.33 | 0.00 | 0.00 | 4 | 47.47 / 47.56 | 47.54 / 47.56 | 30.52 |
| Public computers | 8.61 | 7.33 | 0.00 | 0.00 | 4 | 47.69 / 47.72 | 47.70 / 47.72 | 30.52 |
| Rain gardens | 8.66 | 7.33 | 0.00 | 0.00 | 4 | 47.59 / 47.62 | 47.59 / 47.57 | 30.52 |
| Free Wi-Fi | 8.63 | 7.33 | 0.00 | 0.00 | 4 | 47.44 / 47.50 | 47.40 / 47.45 | 30.52 |
| Restaurant grades | 10.21 | 7.33 | 0.00 | 0.00 | 4 | 66.96 / 66.98 | 66.96 / 66.84 | 50.38 |
| Open Streets | 8.60 | 7.33 | 0.00 | 0.00 | 4 | 47.16 / 47.17 | 47.18 / 47.25 | 30.52 |
| Traffic crashes | 9.06 | 7.33 | 0.00 | 0.00 | 4 | 49.38 / 49.37 | 49.35 / 49.42 | 30.52 |
| Public restrooms | 8.62 | 7.33 | 0.00 | 0.00 | 4 | 47.94 / 47.96 | 47.84 / 47.96 | 30.52 |
| Poverty Atlas rate | 0.52 | 0.00 | 0.00 | 0.00 | 1 | 11.36 / 11.37 | 11.36 / 11.41 | 0.00 |
| Poverty rate by address | 7.85 | 7.33 | 0.00 | 0.00 | 2 | 41.92 / 41.94 | 41.93 / 41.95 | 30.52 |
| Poverty threshold | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 10.09 / 10.05 | 10.06 / 10.05 | 0.00 |
| Workforce1 | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 8.84 / 8.88 | 8.79 / 8.84 | 0.00 |
| EquityNYC broadband | 8.49 | 7.33 | 0.00 | 0.00 | 2 | 46.00 / 46.09 | 45.99 / 46.06 | 30.52 |
| Workforce placements | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 8.97 / 8.99 | 8.96 / 8.99 | 0.00 |
| School funding | 0.57 | 0.00 | 0.00 | 0.00 | 1 | 11.54 / 11.66 | 11.63 / 11.65 | 0.00 |
| School funding by address | 7.90 | 7.33 | 0.00 | 0.00 | 2 | 42.73 / 42.76 | 42.77 / 42.76 | 30.52 |
| Neighborhood Internet | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 8.88 / 8.78 | 8.75 / 8.82 | 0.00 |
| Monthly bus speeds | 0.95 | 0.00 | 0.00 | 0.00 | 1 | 12.70 / 12.74 | 12.68 / 12.74 | 0.00 |
| B41 public handoff | 0.41 | 0.00 | 0.00 | 0.00 | 1 | 8.85 | 8.87 / 8.88 | 0.00 |
| Search Performance | 0.10 | 0.00 | 0.00 | 0.00 | 1 | 1.26 / 1.29 | 1.25 / 1.32 | 0.00 |

64 of 100 repeat visits transferred a response body. Revalidations returning HTTP 304 totaled 258.

## Several questions in one tab

Each download is the additional transfer for that step. Memory is the current total after each step. The last row measures the cleared page immediately after choosing New question.

| Step | Site | External | Memory | Worker memory |
|---|---:|---:|---:|---:|
| Homepage | 0.41 | 0.00 | 6.93 / 7.04 | 0.00 |
| Public restrooms | 8.22 | 0.00 | 47.67 / 47.72 | 30.52 |
| Public seating | 0.16 | 0.00 | 49.90 / 49.96 | 30.52 |
| Step-free stations | 0.02 | 0.00 | 50.76 / 50.72 | 30.53 |
| Street trees | 7.55 | 0.00 | 89.47 / 89.52 | 68.95 |
| HPD violations | 3.76 | 0.00 | 133.63 / 133.60 | 113.37 |
| Permit history | 7.82 | 0.00 | 195.72 / 195.75 | 175.47 |
| Bus timepoints | 18.54 | 0.00 | 216.02 / 215.97 | 195.51 / 195.52 |
| Law summary with semantic ranking | 7.04 | 23.17 | 326.80 / 326.77 | 305.63 / 305.64 |
| Public restrooms | 0.00 | 0.00 | 326.59 / 326.48 | 305.35 / 305.36 |
| After New question | 0.00 | 0.00 | 326.16 / 326.19 | 305.33 / 305.34 |

## Reproduce locally

Use Node 20.19+, Playwright and Chrome. Set `ASKNOWNYC_PLAYWRIGHT` to the Playwright module path and `ASKNOWNYC_CHROME` to the Chrome executable if not using the defaults. The [runner](../scripts/audit-tool-downloads.mjs) requires the two pinned heat CSVs and the pinned tokenizer, configuration and quantized ONNX files in the local caches specified at the top. It stops when fixtures are missing. No login or Firebase connection is needed for these browser measurements.

```sh
npm run build
node scripts/audit-tool-downloads.mjs
node scripts/audit-tool-downloads.mjs --private
node scripts/audit-tool-downloads.mjs --journey
node scripts/report-tool-audit.mjs
```
