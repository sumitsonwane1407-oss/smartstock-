import argparse
import json
from pathlib import Path

import matplotlib
import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error

matplotlib.use('Agg')
from matplotlib import pyplot as plt


CATALOG = [
    ('MLK-001', 25, 34, 27), ('RCE-002', 8, 535, 410), ('BRD-003', 15, 45, 31),
    ('TEA-004', 16, 149, 114), ('OIL-005', 12, 139, 108), ('PNR-006', 8, 89, 66),
    ('BSC-007', 24, 10, 7), ('BEV-008', 13, 45, 34), ('EGG-009', 12, 72, 54),
    ('SLT-010', 6, 29, 22), ('APL-011', 9, 189, 136), ('HOM-012', 6, 139, 106),
]
WEEK_SHAPE = np.array([.77, .93, .82, 1.1, 1.43, 1.23, .94])
MODEL_NAMES = ['Weekly seasonal baseline', '28-day moving average', 'Regularized weekday regression']


def sample_sales(end):
    rows = []
    for offset, date in enumerate(pd.date_range(end=end, periods=84)):
        for index, (sku, rate, price, cost) in enumerate(CATALOG):
            units = rate * WEEK_SHAPE[(date.day_of_week + 1) % 7] * (.72 + offset * .009)
            units += np.sin(offset * .78 + index * .9) * rate * .20
            rows.append({
                'reference': f'SAMPLE-{offset + 1:03}', 'date': date.date().isoformat(), 'sku': sku,
                'batch': f'B-{2401 + index}', 'quantity': max(1, int(np.floor(units + .5))),
                'unit_price': price, 'unit_cost': cost, 'customer': 'Sample retail counter',
            })
    return pd.DataFrame(rows)


def predict(history, horizon):
    offsets = np.arange(horizon)
    weeks = min(len(history), 56) // 7
    aligned = np.array(history[-weeks * 7:]).reshape(weeks, 7)
    weekly = aligned.mean(axis=1)
    residuals = (aligned - weekly[:, None]).mean(axis=0)
    model = Ridge(alpha=2).fit(np.arange(weeks).reshape(-1, 1), weekly)
    line = model.predict((weeks + offsets // 7).reshape(-1, 1))
    return [np.resize(history[-7:], horizon), np.full(horizon, np.mean(history[-28:])), np.maximum(0, line + residuals[offsets % 7])]


def select_model(train):
    errors = [[] for _ in MODEL_NAMES]
    for end in range(max(14, len(train) - 28), len(train) - 6, 7):
        for index, estimates in enumerate(predict(train[:end], 7)):
            errors[index].extend(np.abs(train[end:end + 7] - estimates))
    return int(np.argmin([np.mean(model_errors) for model_errors in errors]))


def evaluate(sales, holdout_days):
    frame = sales.assign(date=pd.to_datetime(sales['date']), quantity=pd.to_numeric(sales['quantity']))
    if not np.all(np.isfinite(frame['quantity'])) or (frame['quantity'] < 0).any():
        raise ValueError('Quantity values must be finite and non-negative.')
    end = frame['date'].max()
    scores = []
    example = None
    for sku, records in frame.groupby('sku'):
        days = pd.date_range(records['date'].min(), end)
        counts = records.groupby('date')['quantity'].sum().reindex(days, fill_value=0).to_numpy(dtype=float)
        training, holdout = counts[:-holdout_days], counts[-holdout_days:]
        if len(training) < 28 or np.count_nonzero(training) < 5:
            continue
        selected = select_model(training)
        forecasts = predict(training, holdout_days)
        errors = [float(mean_absolute_error(holdout, estimates)) for estimates in forecasts]
        scores.append({'sku': sku, 'model': MODEL_NAMES[selected], 'holdout_mae': errors[selected], 'weekly_baseline_mae': errors[0]})
        if example is None or sku == 'MLK-001':
            example = (sku, days[-holdout_days:], holdout, forecasts[selected], MODEL_NAMES[selected])
    if not scores:
        raise ValueError('No SKU has enough training history before the holdout window.')
    return scores, example


def main():
    parser = argparse.ArgumentParser(description='Generate a demand forecasting benchmark and holdout chart.')
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument('--csv', type=Path)
    source.add_argument('--sample-end')
    parser.add_argument('--sample-out', type=Path)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--holdout-days', type=int, default=14)
    args = parser.parse_args()
    if not 7 <= args.holdout_days <= 30:
        parser.error('--holdout-days must be between 7 and 30.')

    data = pd.read_csv(args.csv) if args.csv else sample_sales(args.sample_end)
    if args.sample_out and args.sample_end:
        args.sample_out.parent.mkdir(parents=True, exist_ok=True)
        data.to_csv(args.sample_out, index=False)
    scores, example = evaluate(data, args.holdout_days)
    args.out.mkdir(parents=True, exist_ok=True)
    summary = {
        'source': 'User-provided sales file' if args.csv else 'Synthetic sample sales; not live retail data',
        'holdout_days': args.holdout_days,
        'sku_count': len(scores),
        'mean_sku_mae': round(float(np.mean([score['holdout_mae'] for score in scores])), 3),
        'mean_sku_weekly_baseline_mae': round(float(np.mean([score['weekly_baseline_mae'] for score in scores])), 3),
        'results': [{key: round(value, 3) if isinstance(value, float) else value for key, value in score.items()} for score in scores],
    }
    (args.out / 'forecast_benchmark.json').write_text(json.dumps(summary, indent=2) + '\n', encoding='utf-8')
    sku, dates, actual, estimate, model = example
    figure, axis = plt.subplots(figsize=(8, 3.5), layout='constrained')
    axis.plot(dates, actual, 'o-', color='#0f172a', label='Actual units')
    axis.plot(dates, estimate, 'o--', color='#2563eb', label=model)
    axis.set(title=f'{sku} · {summary["source"]}', ylabel='Daily units')
    axis.grid(axis='y', alpha=.25)
    axis.legend(frameon=False)
    figure.autofmt_xdate()
    figure.savefig(args.out / 'forecast_holdout.png', dpi=125)
    plt.close(figure)


if __name__ == '__main__':
    main()
