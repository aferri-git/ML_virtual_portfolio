**Live dashboard:** https://aferri-git.github.io/ML_virtual_portfolio/

# ML Virtual Portfolio

A research project and a live paper-trading portfolio applying the methods of López de Prado's
*Machine Learning for Asset Managers* to a universe of ETFs, built with free tools.

## The question

Can cluster-based allocation (Nested Clustered Optimisation, NCO) on a denoised covariance matrix
beat simple benchmarks out of sample, once the number of strategies tried is accounted for

## Research (2005–2021)

- Universe: 21 ETFs across equities, bonds, commodities, real estate and currencies; benchmarks 60/40 (SPY/AGG) and equal weight
- Monthly rebalancing on a 504-day window, 20% cap per ETF, pre-registered trading costs
- Methods
    x denoising of the correlation matrix with random matrix theory (Marčenko–Pastur), [method](docs/methods/denoising.md)
    x hierarchical clustering, HRP and NCO, [method](docs/methods/clustering.md)
    x Probabilistic and Deflated Sharpe Ratio across every logged trial, [method](docs/methods/DSR.md)
- NCO selected for the holdout by a rule fixed in advance, see the [pre-registration](docs/pre_registration.md)

## Holdout (2022–2026): hypothesis rejected

NCO had the lowest drawdown but a negative excess return in a high-rate period (Sharpe −0.63, Deflated Sharpe ≈ 0).
Details in the [decision log](docs/decision_log.md).

## Live paper portfolio (since 1 December 2026)

Three portfolios run live with the settings they had in research: NCO, equal weight and 60/40.

- Decisions at each month-end close, trades at the next open, costs charged as in research
- The live engine reproduces the backtest engine to rounding (checked on a [dry run](notebooks/dry_run.ipynb))
- Every result is written once, never revised, to a DuckDB store: NAV, holdings, targets, trades and the returns used
- Runs by itself on a free Google Cloud server: Docker image, cron schedule, email alerts, daily backups,
  see [operations](docs/operations.md)

## How it is built

```
download → validate → save → transform → decide / trade → record → alert
```

| Folder | What |
|---|---|
| `vportfolio/` | the package: data, engine, allocators, denoising, clustering, metrics, live engine, store |
| `tests/` | the test suite, run by GitHub Actions on every pull request |
| `notebooks/` | research, in the order it was done |
| `docs/` | pre-registration, decision log, methods, operations |
| `ops/` | the daily script run on the server |
| `run_daily.py` | the daily job |
| `Dockerfile` | the image the server runs |

## Running it

```bash
make install
make test
python run_daily.py --help
```

© 2026 Antonio Ferri. All rights reserved.
