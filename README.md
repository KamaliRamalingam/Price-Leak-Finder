# Price-Leak Finder

A B2B pricing tool that finds invoice lines where a customer was billed below its agreed discount terms, and ranks customers by how much money (SEK) is leaking.

It is built for a wholesaler's pricing controller. Flagged lines are presented as "possible leaks" that need review — not as proven billing errors.

## How the numbers are calculated

For every invoice line, the app computes the price the customer should have paid:

```
expected_price = list_price × (1 − agreed_discount − extra_discount)
gap_pct        = 1 − invoiced_price / expected_price
leak_sek       = max(0, expected_price − invoiced_price) × quantity
```

- `agreed_discount` is the customer's contracted discount.
- `extra_discount` is the campaign discount for the product group when the invoice date falls inside a campaign window (if campaigns overlap, the largest one applies); otherwise 0.
- A line is flagged when `gap_pct` exceeds the threshold. The threshold is adjustable in the UI (0–10%, default 2%).
- Lines whose customer or product is missing from the uploaded data are reported as unmatched and excluded from the leak totals.

## Features

- **Dashboard** with KPI cards (total SEK leaking, lines checked, lines flagged, customers affected), a monthly trend chart, a branch map (bubbles sized by SEK lost), and a segment breakdown.
- **Customer table** ranked by SEK lost, with search, sorting, pagination, filters (segment, branch, sales rep, product group, date range, campaign lines only), and a "hide reviewed" toggle.
- **Customer drill-down**: click a customer to see every flagged line — date, product, quantity, expected price, invoiced price, and gap %.
- **Review marking**: mark a customer as reviewed once checked. Review marks are stored separately, so re-uploading data does not erase them.
- **CSV export** of the current filtered and sorted customer view.
- **Upload page** for the four input files, with a one-click option to load the built-in demo data.

## Data format

Upload four CSV files. Column names must match exactly; extra columns are ignored.

**customers.csv**

| Column | Meaning |
| --- | --- |
| `customer_id` | Customer identifier |
| `segment` | Customer segment |
| `branch` | Branch name |
| `rep` | Sales rep |
| `agreed_discount` | Contracted discount, as a fraction (0.20) or percent (20) |

**products.csv**

| Column | Meaning |
| --- | --- |
| `product_id` | Product identifier |
| `product_group` | Product group (used for campaigns) |
| `list_price` | List price before discounts |

**campaigns.csv**

| Column | Meaning |
| --- | --- |
| `product_group` | Product group the campaign applies to |
| `start_date` | Campaign start, `YYYY-MM-DD` |
| `end_date` | Campaign end, `YYYY-MM-DD` |
| `extra_discount` | Additional discount during the campaign |

**invoice_lines.csv**

| Column | Meaning |
| --- | --- |
| `line_id` | Invoice line identifier |
| `date` | Invoice date, `YYYY-MM-DD` |
| `customer_id` | Customer identifier |
| `product_id` | Product identifier |
| `quantity` | Quantity invoiced |
| `invoiced_price` | Price actually invoiced per unit |

Parsing notes:

- Both comma and semicolon delimiters are accepted; semicolon files may use decimal commas (Swedish spreadsheet style).
- Quoted fields and a UTF-8 BOM are handled.
- Discounts above 1 are read as percentages (20 means 20%).
- Uploads replace existing data by default, or append when requested. After every upload, all invoice lines are recomputed. Invalid rows are rejected with line-level error messages; if no valid rows are found, existing data is left unchanged.

## Sample data

Synthetic demo data is included in `pkgceb56f19/ui/react/public/sample-data/` (45 customers, 126 products, 6 campaigns, and 5,200 invoice lines covering January–October 2026). It can be loaded from the Upload page with "Load all four demo files", and is also downloadable from the same page.

## Tech stack

- **Backend**: C3 AI platform package (`pkgceb56f19`) with JavaScript server types — `PricingCustomer`, `PricingProduct`, `PricingCampaign`, `PricingInvoiceLine`, `PricingBranch`, plus `PriceLeakData` (CSV import and recomputation) and `PriceLeakAnalysis` (aggregation and ranking).
- **Frontend**: React 18 + Vite 6 + TypeScript, Tailwind CSS, Radix UI components, ECharts for charts, and Leaflet (OpenStreetMap tiles) for the branch map.
- Branch locations for the map are seeded from `pkgceb56f19/data/PricingBranch/PricingBranch.json`.

## Repository structure

```
.
├── README.md
└── pkgceb56f19/                  C3 package
    ├── pkgceb56f19.c3pkg.json    Package manifest
    ├── config/                   UI service config
    ├── data/                     Seed data (branch locations)
    ├── resource/                 Workspace summary and notes
    ├── src/                      Backend types (.c3typ) and logic (.js)
    └── ui/react/                 React frontend
        ├── public/sample-data/   Demo CSV files
        └── src/                  Pages, components, hooks, styles
```

## Running the frontend

The backend runs as a C3 package, so a C3 environment is needed for the full app. The frontend can be worked on locally:

```bash
cd pkgceb56f19/ui/react
npm install
npm run dev
```

For a production build, the package name must be provided:

```bash
VITE_C3_PKG=pkgceb56f19 npm run build
```

## Notes

- Amounts are in SEK. Prices in the drill-down are shown per unit.
- A flagged line means the invoiced price is below the computed expected price by more than the chosen threshold. Contract exceptions, manual price agreements, and data errors can all produce flags, which is why the workflow is built around review rather than automatic correction.
