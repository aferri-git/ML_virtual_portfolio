# test functions from summary.py

import json
import numpy as np
import pandas as pd
from vportfolio.summary import nav_history, live_metrics, build_summary, save_summary
from vportfolio.store import append_rows
from tests.helpers import make_store, make_nav_rows

# nav_history
def test_nav_history ():
    con = make_store()
    # 3. inputs matter: an empty store gives an empty table, without an error
    assert nav_history(con).empty
    append_rows(con, "nav", make_nav_rows("2026-12-01", {"nco": 1.0, "ew": 1.0}))
    append_rows(con, "nav", make_nav_rows("2026-12-02", {"nco": 1.01, "ew": 0.99}))
    nav = nav_history(con)
    # 1. always true: one column per portfolio stored, one row per date, dates in order
    assert set(nav.columns) == {"nco", "ew"} and len(nav) == 2
    assert nav.index.is_monotonic_increasing
    # 2. known answer: each cell holds the NAV that was stored
    assert nav.loc["2026-12-02", "nco"] == 1.01 and nav.loc["2026-12-01", "ew"] == 1.0

# live_metrics
def test_live_metrics ():
    days = pd.bdate_range("2026-12-01", periods = 3)
    nav = pd.DataFrame({"up": [1.01, 1.0302, 1.030301],     # always rising, uneven steps, ending at +3.0301%
                            "dip": [0.9, 0.95, 0.99]}, index = days)
    flat_rf = pd.Series(0.0, index = days)
    m = live_metrics(nav, flat_rf)
    # 1. always true: one row per portfolio; a drawdown is never positive
    assert set(m.index) == {"up", "dip"} and (m["max_drawdown"] <= 0).all()
    # 2. known answer: from 1.0 to 1.030301 is +3.0301%; the first day counts (from 1.0, not from 1.01)
    assert np.isclose(m.loc["up", "cum_return"], 0.030301) and m.loc["up", "days"] == 3
    assert np.isclose(m.loc["up", "max_drawdown"], 0.0)
    # 2. known answer: a fall from 1.0 to 0.9 is a 10% drawdown
    assert np.isclose(m.loc["dip", "max_drawdown"], -0.10)
    # 3. inputs matter: a positive risk-free rate lowers the Sharpe
    m_rf = live_metrics(nav, pd.Series(0.001, index = days))
    assert m_rf.loc["up", "sharpe"] < m.loc["up", "sharpe"]
    assert m_rf.loc["dip", "sharpe"] < m.loc["dip", "sharpe"]
    assert m_rf.loc["up", "sharpe"] < m.loc["up", "sharpe"]

# build_summary and save_summary
def test_build_summary(tmp_path):
    con = make_store()
    # 3. inputs matter: an empty store gives the empty shell
    empty = build_summary(con, pd.Series(dtype = float), "2026-12-01")
    assert empty["portfolios"] == {} and empty["last_trades"] == []

    for day, navs in [("2026-12-01", {"nco": 0.999, "ew": 1.0}), ("2026-12-02", {"nco": 1.01, "ew": 0.98})]:
        append_rows(con, "nav", make_nav_rows(day, navs))
    append_rows(con, "holdings", pd.DataFrame({"date": "2026-12-02", "portfolio": "nco",
                                               "ticker": ["SPY", "AGG", "QQQ"], "weight": [0.6, 0.39999, 0.00001]}))
    append_rows(con, "trades", pd.DataFrame({"trade_date": "2026-12-01", "portfolio": "nco", "ticker": ["SPY", "AGG"],
                                             "weight_before": 0.0, "weight_after": [0.6, 0.4], "cost": 0.0001}))
    rf = pd.Series(0.0, index = pd.bdate_range("2026-12-01", periods = 2))
    summary = build_summary(con, rf, "2026-12-03")

    # 1. always true: the file can be written as strict JSON and read back unchanged
    path = save_summary(summary, tmp_path / "summary.json")
    assert json.loads(path.read_text()) == summary
    # 2. known answers: the NAV points, the holdings without the dust, the latest trades
    assert summary["portfolios"]["nco"]["nav"] == [["2026-12-01", 0.999], ["2026-12-02", 1.01]]
    assert set(summary["portfolios"]["nco"]["holdings"]) == {"SPY", "AGG"}
    assert [t["ticker"] for t in summary["last_trades"]] == ["AGG", "SPY"]
    assert summary["updated"] == "2026-12-03"
    assert summary["last_trades"][0]["date"] == "2026-12-01"
