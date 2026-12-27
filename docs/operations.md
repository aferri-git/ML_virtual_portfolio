# Operations

How the live paper portfolio runs, and what to do when something goes wrong.

## What runs, and when

- Server: Google Cloud e2-micro, region us-west1, Ubuntu 24.04
- Schedule: cron, 06:00 UTC, Tuesday to Saturday
    x each run processes the previous US trading day
- Command: `ops/run_daily.sh`, which
    x updates the code from `main` (`git pull`)
    x rebuilds the Docker image (seconds when nothing changed)
    x runs the daily job (`run_daily.py` in the container)
    x makes a dated backup of the store
    x emails a one-line summary ("vportfolio ok"), with the store attached on Saturdays
- On failure: an email "vportfolio FAILED: <step>" with the last 40 lines of the relevant log

## Logging in

```bash
ssh -i ~/.ssh/gcp_vps antonio@<server IP>
```

- The IP is shown in the console: Compute Engine → VM instances
- It only changes if the VM is stopped and started from the console (a reboot keeps it)
- Login is by SSH key only; password login and root login are disabled

## Where things are on the server

| What | Where |
|---|---|
| Project | `~/ML_virtual_portfolio` |
| Live store | `data/live/portfolio.duckdb` |
| Daily downloads, as fetched | `data/raw/live/` |
| Backups (last 14) | `data/backup/` |
| Job log | `logs/daily.log` |
| Update and build log | `logs/deploy.log` |
| Cron output | `~/cron.log` |
| Email settings (secret, not in the repo) | `~/.config/notify/gmail.env` |
| Email command | `~/bin/notify` |

## When a "FAILED" email arrives

1. Read the email: the subject names the step, the body shows the last lines of its log
2. Log in and look at the full log (`logs/daily.log` or `logs/deploy.log`)
3. Common causes
    x bad Yahoo data: the checks refused the download; usually fixed by the next run
    x Yahoo down or blocking: same, wait for the next run
    x a code change merged to `main` broke the job: fix it in a PR; the next run picks it up
4. Missed days need no action: the next successful run catches them up

## When no email arrives

The job did not run, or could not send. Log in and check:

```bash
tail ~/cron.log          # did cron start the script?
crontab -l               # is the schedule still there?
tail logs/daily.log      # did the job run?
~/bin/notify "test" "can the server send?"
```

If the VM itself is down, start it from the console (the IP may change).

## Running it by hand

```bash
cd ~/ML_virtual_portfolio
./ops/run_daily.sh
```

Safe to run at any time: a day already recorded is never processed twice.

## Restoring the store

1. Take the most recent copy: `data/backup/` on the server, or the latest Saturday email
2. Put it in place:
    ```bash
    cp data/backup/portfolio_YYYY-MM-DD.duckdb data/live/portfolio.duckdb
    ```
3. Run the job: it catches up every day after the copy

## Free-tier rules

The server is free only within these limits:
- one e2-micro instance, in us-west1, us-central1 or us-east1
- Standard persistent disk, at most 30 GB
- no snapshots
- check Billing → Reports occasionally: the total should be €0.00 after the free-tier credit
- a €1 budget alert is set on the project

## Dashboard

- The page lives in `dashboard/` and is published by GitHub Pages (`.github/workflows/pages.yml`)
    x it is republished only when `dashboard/` changes on `main`; it can also be started by hand from the Actions tab
- Its data is `summary.json`, written by the daily job (`vportfolio/summary.py`) and pushed by the server to the `dashboard-data` branch
    x the page reads it at every visit, so new data appears without republishing
    x the server pushes with a deploy key that opens only this repo (`~/.ssh/deploy_dashboard`, listed under Settings → Deploy keys)
    x never merge `dashboard-data` into `main`
- If the page shows old data
    x check the latest commit on the `dashboard-data` branch
    x on the server, look for "publish" in `logs/deploy.log`
