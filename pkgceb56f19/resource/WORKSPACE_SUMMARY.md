# Workspace Summary

> Work-to-date map of this workspace. Keep it concise and update it after meaningful changes.
> Template initial state: `resource/TEMPLATE_SUMMARY.md`.

## App: Price-Leak Finder

For a B2B wholesaler's pricing controller. It finds invoice lines where a contractor paid less than its agreed
discount ("possible leaks"/"needs review", never "errors") and ranks customers by SEK lost.
Formula: `expected_price = list_price × (1 − agreed_discount − extra_discount)`, where `extra_discount` is the campaign
discount when the invoice date is inside a campaign window for the product group (if campaigns overlap, the largest one
applies), otherwise 0. `gap_pct = 1 − invoiced/expected`, `leak_sek = max(0, expected − invoiced) × qty`. A line is
flagged when `gap_pct > threshold` (slider 0–10%, default 2%).

## Backend types (`src/`, all JS `js-server`)

- `PricingCustomer` (id = customer_id; segment, branch, rep, agreedDiscount) + member `markReviewed(reviewed)`.
- `PricingCustomer.Review` (id = customer id; reviewed, reviewedBy). Kept separate so re-uploads keep review marks.
- `PricingProduct` (id = product_id; productGroup, listPrice).
- `PricingCampaign` (id = `<group>_<yyyyMMdd>_<yyyyMMdd>`; productGroup, startDate, endDate, extraDiscount).
- `PricingInvoiceLine` (id = line_id; invoiceDate, customer, product, quantity, invoicedPrice) + derived fields
  written by `PriceLeakData.recompute`: productGroup, listPrice, agreedDiscount, extraDiscount, campaign,
  expectedPrice, gapPct, leakSek. `expectedPrice` null = customer/product missing ("unmatched").
- `PriceLeakData.importCsv(kind, csvText, append)` → `PriceLeakData.ImportResult`. Parses CSV server-side (quotes,
  BOM, `;` delimiter + decimal comma, discounts >1 read as %), replaces (default) or appends, then recomputes all lines.
  `PriceLeakData.FileKind` enum: customers | products | campaigns | invoice_lines.
- `PricingBranch` (id = branch name; latitude, longitude, region) — map locations, shipped in
  `data/PricingBranch/PricingBranch.json` (upserted with `C3.pkg().upsertAllSeed()`).
- `PriceLeakAnalysis.analyze(criteria)` → `Result` (summary, ranked `CustomerRow`s, `GroupTotal`s by rep,
  product group and month `byMonth` label `YYYY-MM` oldest first); `flaggedLines(customerId, criteria)` → `[PricingInvoiceLine]` (max 1000, leak desc);
  `filterOptions()` → `FilterOptions` (dropdown values, date range, counts). `Criteria`: threshold (fraction), rep,
  branch, segment, productGroup, startDate, endDate (inclusive days).

## Data

- Synthetic CSVs (generated deterministically; 45 customers, 126 products, 6 campaigns, 5 200 lines, 2026-01..10) live in
  `ui/react/public/sample-data/*.csv` — served for download and for the Upload page's "Load all four demo files".
- Loaded into the live app via `PriceLeakData.importCsv`. To reload from the agent: read the file content with
  `runJsOnC3` → `Pkg.Store.inst().content('meta://pkgceb56f19/ui/react/public/sample-data/<f>.csv', true).readString()`
  and pass it to `importCsv` on the live app (invoice lines in ~1300-line chunks, `append=true` after the first,
  because tool output is capped at ~200 KB).
- No `data/`/`seed/` folders.

## UI (`ui/react/src/`)

- Visual design = "enterprise analytics" system in `styles/plf.css` (imported by `globals.css`): `--plf-*` colour
  tokens with a `.dark` override (bg #F8FAFC, card #FFF/1px #E5E7EB/12px radius, primary #1D4ED8, text #0F172A,
  severity high/medium/low pairs), type classes `.plf-title` 24/600, `.plf-section-title` 16/600, `.plf-body` 14,
  `.plf-caption` 12 #6B7280, `.plf-kpi-value` 32/600, plus `.plf-card`, `.plf-pill`, `.plf-sev--*`, `.plf-bar`
  (native `<progress>` inline bar), `.plf-skeleton`, `.plf-select`, `.plf-focus`. `.plf-root` = Inter + tabular nums.
  Components reference tokens only (no raw hex outside plf.css). Spacing on the 8px scale.
- `App.tsx` shell (no side nav, no C3 TopNav): `SyntheticDataBanner` pinned at the very top; below it one scroll
  area (`main`) holds `components/AppHeader` (logo tile, large "**B2B** Price-Leak Finder" title + subtitle; right:
  "Data as of", threshold pill from `contexts/TopBarContext` via `usePublishTopBar`, theme toggle via `useTheme`;
  page tabs from `config/navigation.ts` as `NavLink`s underneath) and the routed page. The page's filter bar is
  sticky at the top of `main` once the header scrolls away. `SideNav`, `TopNav`, `TopBarStatus` were removed.
- `/` → `pages/PriceLeaks/PriceLeaksPage.tsx`: slim filter bar (sticky at `lg+`; its height is measured into
  `--plf-sticky-top`), page header, 4 equal KPI cards (SEK card primary via value colour + 2px top inset line),
  main area in an `@container`: table + charts side by side `2fr / minmax(340px,1fr)` when the container is ≥1280px,
  stacked below (charts 2-up ≥900px). Customer table = own `<table>` (table-fixed colgroup, 48px rows, no inner
  scroll box; header sticky when the table container ≥760px, otherwise it scrolls sideways with min-w 760),
  sortable headers (`SortHeader`, rank stays the SEK-lost rank), rows-per-page 10/25/50 + `Pagination`, search,
  hide reviewed, Export CSV (`exportCsv.ts`, current filter + sort), skeletons on first load, empty state
  "No lines above the threshold - lower the threshold or clear filters" with Clear filters.
  `GapBadge` = `.plf-sev` (>8% high, 4–8% medium, <4% low). `FormulaCard` = collapsible "How it works".
- Drawer `CustomerDrillDown.tsx`: 480px radix `Dialog` slide-over (focuses the panel on open), header with
  customer/segment/branch/rep/total SEK lost, table Date/Product/Quantity/Expected price/Invoiced price/Gap % (red),
  prices via `formatAmount` (SEK stated in the note), footer "Mark as reviewed" + Close.
- `components/LeakBarChart`: plain `echarts.init`, colours from `--plf-*` (top 3 bars primary, rest tint),
  value labels, escaped-HTML tooltip with exact SEK + share of total. `components/ThresholdSlider` uses `--plf-*`.
- Rich visuals (v4): `pages/PriceLeaks/HeroBanner.tsx` (gradient `.plf-hero`, headline, glass insight chips,
  "Review <next case> now" CTA opening the drawer, "How the numbers are calculated" opens `#how-it-works`,
  monthly `TrendChart` on the gradient); KPI cards take `visual`/`aside` slots (`components/MiniViz`: `ShareBar`
  SVG stacked bar, `ProgressRing`, `Avatar` initials with hashed colour); "Where the money is lost" =
  `components/BranchMap` (react-leaflet, OSM tiles greyscaled / inverted in dark via `.plf-map-tiles`, bubbles sized
  by SEK, click bubble or list row = branch filter; branch totals are summed client-side from the ranked customers,
  from a second analyze call without the branch filter while one is selected); "Who it comes from" =
  `components/SegmentDonut` (client-side segment sums). Shared eCharts wrapper `components/EChart` (`usePlfColors`,
  `tooltipStyle`, `escapeHtml`). CARTO basemaps need an API key now — don't use them.
- "Navy dashboard" look (v5, from the user's reference slide): `.dark` in `styles/plf.css` = navy surfaces + cyan
  primary (#38bdf8), and it also overrides the neutral C3 `--c3-style-basic-*` surface/border tokens so DS
  controls match. (v6) LIGHT = "warm neutral" is now the DEFAULT theme (`hooks/useTheme.ts`: only a stored 'dark'
  gives navy dark): paper bg #faf7f2, forest-green ink/primary #1f5132 (`--plf-title`), ochre "B2B"
  (`--plf-brand-accent`), beige uppercase table heads (`.plf-th`), `.plf-field-label`, KPI cards with pale tone fill +
  4px left edge (`tone` prop, `--plf-tone-*`), severity chips with a coloured left edge, green hero, gold INSIGHT
  banner (`--plf-insight-accent`), section headings = green text on a beige rule (`--plf-tab-pad: 0`,
  `--plf-tab-rule`). `:root` also re-skins C3 accent/neutral tokens to green/paper. Header title adds
  "· Review: which customers pay below their agreed terms?" at xl+; tabs are uppercase.
  `components/Dashboard`: `SectionHeading` (cyan label tab on a rule: "Leak highlights", "Where & who",
  "Customers to review"), `CardFooter` ("Hotspot branch: … ····· value" strip; needs a `p-6` card),
  `InsightPanel` (dark panel, arrow "INSIGHT" banner, 4 findings computed in the page from the result:
  biggest customer share, peak month vs average, top product group, rep with most lines). KPI cards take `unit`
  ("319 590" + small "SEK"). Tokens: `--plf-tab-bg/fg`, `--plf-footer-bg`, `--plf-insight-bg/fg`.
- `/upload` → `pages/Upload/UploadPage.tsx` (unchanged design). Nav in `config/navigation.ts`.
- API wrappers `pages/PriceLeaks/api.ts` (`c3Call`); formatters `format.ts`: `formatSek` "319 590 SEK",
  `formatPrice` "1 762.17 SEK", `formatAmount` "1 762.17".
- Code style for new UI files: prettier `--single-quote --print-width 120 --trailing-comma es5` (no repo config).

## Notes

- `npm run build` needs `VITE_C3_PKG` in the env when run from the shell: `VITE_C3_PKG=pkgceb56f19 npm run build`.
- Playwright browser is not authenticated (API calls 401); UI was checked by routing real backend responses.
- First import of an already-installed but not-yet-used package (e.g. `react-leaflet`) makes Vite re-optimize deps
  while the preview is open → two React copies → "Cannot read properties of null (reading 'useMemo')". Fix:
  `npm run lint`, `uiServiceEnsure`, `uiServiceStatus`, then reload the preview (no code change needed).
