# Forecasting and historical data

Forecasts use daily sold units, not units remaining in stock. The app groups sales by SKU, fills dates with no recorded sales as zero, excludes the current partial day, and uses up to 180 prior days. It skips series with fewer than 28 observation days or five days with sales. It ranks a weekly seasonal baseline, a moving average, and a regularized trend with weekday effects using rolling seven-day forecasts. The displayed MAE summarizes these backtests; it is not a promise about future error.

The planner supports 7-, 14-, and 30-day horizons. Eligible inventory excludes batches expiring before the final day of the selected horizon. The recommendation is `max(0, projected units + configured SKU minimum − eligible stock)`, with the SKU minimum taken as the highest minimum among its active batches. Restock suggestions do not place orders or include inbound purchase orders. Items with five or more expected units per day are fast-moving; items below one unit per day are slow-moving. Demand can be understated when a product was out of stock or the sales feed is incomplete.

## Independent sample benchmark

The Python utility generated 84 days of synthetic sales for 12 SKUs (September 8 through November 30, 2026). It reserved the last 14 days as a holdout and chose a model for each SKU using only earlier days. On the held-out data the selected models averaged **2.00 units/day MAE** across SKUs, matching the **2.00 units/day** weekly seasonal baseline. This result does not establish accuracy on real inventory. The per-SKU errors are in `forecast_benchmark.json`, and `forecast_holdout.png` shows one holdout series.

## Historical CSV import

Create the matching SKU and batch in the workspace, download the CSV template from the Sales page, then upload up to 150 lines per file. For the full synthetic example CSV, split on `reference` boundaries so all lines from an invoice stay in the same file and repeat the header in each file. Upload dated history only: the app accepts sales from the prior 364 days, not the current business day. Imports are atomic, reject an already-imported reference in the workspace, and do not alter quantities or create stock movements.

| Column | Meaning |
| --- | --- |
| `reference` | External sale ID; repeat for the lines of one invoice and use one date for that ID. |
| `date` | Business date as `YYYY-MM-DD`. |
| `sku`, `batch` | Existing product SKU and batch number. |
| `quantity` | Positive whole units sold. |
| `unit_price`, `unit_cost` | Historical unit amounts in INR, with up to two decimals. |
| `customer` | Optional display name for the invoice. |
