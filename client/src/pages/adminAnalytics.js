export const getDefaultAnalyticsRange = (now = new Date()) => {
  const end = new Date(Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  ));
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 29);

  return {
    from: start.toISOString().slice(0, 10),
    to: end.toISOString().slice(0, 10),
  };
};

export const buildAdminAnalyticsParams = ({ from, to, interval }) => ({
  from,
  to,
  interval,
});

export const getAdminAnalyticsTrend = (timeSeries, metric) => (
  Array.isArray(timeSeries)
    ? timeSeries.map((point) => ({
      period: point.period,
      value: Number.isFinite(Number(point[metric])) ? Number(point[metric]) : 0,
    }))
    : []
);
