# Functions related to the data needed to puplate the dashboard

import json
import math
import pandas as pd
from vportfolio import metrics, store
from vportfolio.params import LIVE_START

# NAV history of every live portfolio
def nav_history(con):
    nav = con.execute("SELECT date, portfolio, nav FROM nav ORDER BY date").df()
    nav["date"] = pd.to_datetime(nav["date"])
    return nav.pivot(index = "date", columns = "portfolio", values = "nav")

# live_metrics
# performance of each live portfolio since the live start
# relies on performance_calculator function from metrics.py
def live_metrics(nav, rf_daily):
    rows = {}
    for name in nav.columns:
        series = nav[name].dropna()
        start = pd.Series([1.0], index = [series.index[0] - pd.Timedelta(days = 1)])
        series = pd.concat([start, series])
        stats = metrics.performance_calculator(series, rf_daily)
        stats["cum_return"] = series.iloc[-1] - 1
        stats["days"] = len(series) - 1
        rows[name] = stats
    return pd.DataFrame(rows).T

# clean_number
# A number the dashboard can read: a plain float, rounded, or None for NaN and infinity
def clean_number(x, digits = 6):
    x = float(x)
    return round(x, digits) if math.isfinite(x) else None

# build_summary
# Everything the dashboard shows, as plain types JSON can hold for each portfolio
def build_summary(con, rf_daily, today, live_start = LIVE_START):
    summary = {"updated": str(today), "live_start": live_start, "portfolios": {}, "last_trades": []}
    nav = nav_history(con)
    if nav.empty:
        return summary

    stats = live_metrics(nav, rf_daily)
    holdings = store.last_holdings(con)
    for name in nav.columns:
        series = nav[name].dropna()
        held = holdings[(holdings["portfolio"] == name) & (holdings["weight"] >= 0.0001)]
        summary["portfolios"][name] = {
            "nav": [[day.date().isoformat(), clean_number(value)] for day, value in series.items()],
            "metrics": {key: clean_number(value) for key, value in stats.loc[name].items()},
            "holdings": {ticker: clean_number(weight, 4) for ticker, weight in zip(held["ticker"], held["weight"])},
        }

    trades = con.execute("""
        SELECT trade_date, portfolio, ticker, weight_before, weight_after
        FROM trades
        WHERE trade_date = (SELECT max(trade_date) FROM trades)
        ORDER BY portfolio, ticker
    """).df()
    summary["last_trades"] = [
        {"date": pd.Timestamp(row.trade_date).date().isoformat(), "portfolio": row.portfolio, "ticker": row.ticker,
         "before": clean_number(row.weight_before, 4), "after": clean_number(row.weight_after, 4)}
        for row in trades.itertuples()]
    return summary

# save_summary
# Write the summary as JSON; refuses NaN or infinity, which browsers cannot read
def save_summary(summary, path):
    path.parent.mkdir(parents = True, exist_ok = True)
    path.write_text(json.dumps(summary, indent = 1, allow_nan = False))
    return path
