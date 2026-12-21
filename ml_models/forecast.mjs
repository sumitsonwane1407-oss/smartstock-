const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

const candidates = [
  ['Weekly seasonal baseline', (history, offset) => history[history.length - 7 + offset % 7]],
  ['28-day moving average', (history) => average(history.slice(-28))],
  ['Regularized weekday regression', (history, offset) => {
    const recent = history.slice(-56);
    const weeks = Math.floor(recent.length / 7);
    const aligned = recent.slice(-weeks * 7);
    const weekly = Array.from({ length: weeks }, (_, week) => average(aligned.slice(week * 7, week * 7 + 7)));
    const center = (weeks - 1) / 2;
    const mean = average(weekly);
    const slope = weekly.reduce((sum, value, week) => sum + (week - center) * (value - mean), 0) /
      (2 + weekly.reduce((sum, _, week) => sum + (week - center) ** 2, 0));
    const weekday = average(weekly.map((value, week) => aligned[week * 7 + offset % 7] - value));
    return Math.max(0, mean + slope * (weeks + Math.floor(offset / 7) - center) + weekday);
  }],
];

export function forecast(history, available, minimum, horizon = 14) {
  if (history.length < 28 || history.filter((units) => units > 0).length < 5) return null;
  const errors = candidates.map(([model, predict]) => {
    const points = [];
    for (let end = Math.max(14, history.length - 28); end + 7 <= history.length; end += 7) {
      const training = history.slice(0, end);
      for (let offset = 0; offset < 7; offset++) points.push(Math.abs(history[end + offset] - predict(training, offset)));
    }
    return { model, predict, mae: average(points), points: points.length };
  }).sort((first, second) => first.mae - second.mae);
  const selected = errors[0];
  const daily = Array.from({ length: horizon }, (_, offset) => Number(selected.predict(history, offset).toFixed(1)));
  const demand = Math.round(daily.reduce((sum, units) => sum + units, 0));
  const dailyRate = demand / horizon;
  return {
    model: selected.model, mae: Number(selected.mae.toFixed(1)), evaluatedDays: selected.points, observations: history.length, daily, demand,
    restock: Math.max(0, demand + minimum - available), daysCover: dailyRate > 0 ? Math.floor(available / dailyRate) : null,
    movement: dailyRate >= 5 ? 'Fast-moving' : dailyRate < 1 ? 'Slow-moving' : 'Steady',
  };
}
