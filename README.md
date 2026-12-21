# SmartStock AI

SmartStock AI is a retail inventory workspace for managing product batches, stock, sales, expiry, suppliers, and demand. The home page opens in a read-only demo with synthetic sales. Sign up with a verified email to create a private inventory workspace, or sign in with the email an admin added to an existing workspace. The project's Netlify visibility setting is independent of app sign-in and was not changed.

## Technology

- React, Vite, HTML, CSS, Tailwind CSS, Chart.js, and Lucide for the dashboard.
- REST endpoints on Netlify Functions, with TypeScript instead of a separate Python/FastAPI server in production.
- Netlify Identity and workspace-scoped access control; Netlify Database (PostgreSQL) with Drizzle schemas and deployment migrations.
- JavaScript demand forecasting for the app and a Python benchmark using Pandas, NumPy, scikit-learn, and Matplotlib.

## Local development

Use Node 22+ and npm. From the repository root:

```sh
npm ci
npm run dev
```

Vite alone serves the read-only demo. A linked Netlify project with Identity enabled and Postgres provisioned is needed for live workspace flows. For local Functions and Postgres, use `netlify dev --port 8889` with the Netlify CLI and apply the checked-in migrations to a local-only database with `env -u NETLIFY_DB_URL netlify db migrations apply`. Use a Netlify deploy for Identity sign-in, confirmation, and recovery. Deploys apply the migrations in `netlify/database/migrations/` automatically.

## Using the workspace

- **Inventory:** A SKU can have multiple batches. Scan with a keyboard-style barcode scanner or type a barcode in search. Record an inventory movement to update stock, or archive a batch once its stock reaches zero. Dates are interpreted in India Standard Time and currency is INR.
- **Sales and purchasing:** Record sales against sellable batches and download invoices. Create purchase orders and receive units into their linked batch. Each sale and order receipt updates stock and the movement history in one transaction.
- **Access:** Admins manage team access and workspace settings, managers manage operations and reports, and employees view products, adjust permitted stock, and record and see their own sales. Workspace access is granted to a verified email; adding a member does not send an invitation email.
- **Alerts:** Active alerts reflect current inventory. A daily scheduled function records notification history and can send a digest when the site's optional `ALERT_SMTP_URL` and `ALERT_FROM_EMAIL` are configured and a workspace admin opts in with their verified email. Without email configuration, in-app alerts still work.
- **Reports:** Export inventory, expiry, sales, and product performance reports to Excel or PDF. Generated invoices are basic sales invoices; they do not calculate GST or other statutory charges.

## Forecasting and datasets

The app aggregates daily unit sales by SKU and requires 28 observed days and at least five selling days. It chooses among weekly seasonal, moving-average, and regularized weekday regression models using rolling chronological backtests. It shows mean absolute error (MAE), projected units, stock cover, movement classification, and recommended order quantities. The results are forecasts, not guarantees. Stockouts, promotions, incomplete sales history, and seasonal changes can affect accuracy.

The read-only demo and the benchmark use synthetic data. Regenerate the dated example CSV, holdout metrics, and chart with:

```sh
python -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python ml_models/benchmark.py --sample-end 2026-11-30 --sample-out datasets/sample_sales.csv --out documentation
```

Use `--csv PATH` instead of `--sample-end` to benchmark a real sales dataset. See [forecasting and CSV import](documentation/forecasting.md) for the sample results and field descriptions.

The workspace dashboard loads up to 1,500 sales from the last 365 days, and the movements list loads the latest 250 entries. CSV imports accept up to 150 lines per upload. These limits are suitable for the current workspace experience; a high-volume rollout should add paged ledgers and server-side reporting aggregates.
