#!/usr/bin/env bash
# Daily job on the server, started by cron (see the crontab line below)
# update the code, rebuild the image, run the job, back up the store, publish the dashboard data, email the result
#
# crontab (server time is UTC):  0 6 * * 2-6  /home/antonio/ML_virtual_portfolio/ops/run_daily.sh >> /home/antonio/cron.log 2>&1

set -u
cd "$HOME/ML_virtual_portfolio" || exit 1
NOTIFY="$HOME/bin/notify"

# email the last lines of a file with a failure subject, then stop
fail() {
    tail -n 40 "$2" 2>/dev/null | "$NOTIFY" "vportfolio FAILED: $1"
    exit 1
}

mkdir -p logs data
git pull --ff-only --quiet > logs/deploy.log 2>&1 || fail "git pull" logs/deploy.log
docker build -t vportfolio . >> logs/deploy.log 2>&1 || fail "docker build" logs/deploy.log

docker run --rm \
    --user "$(id -u):$(id -g)" -e HOME=/tmp \
    -v "$PWD/data:/app/data" \
    -v "$PWD/logs:/app/logs" \
    vportfolio || fail "daily run" logs/daily.log

# backup: a dated copy of the store after every good run, keeping the last 14
mkdir -p data/backup
cp data/live/portfolio.duckdb "data/backup/portfolio_$(date -u +%F).duckdb"
ls -1t data/backup/portfolio_*.duckdb | tail -n +15 | xargs -r rm --

# publish the dashboard data to the dashboard-data branch
cp data/summary/summary.json "$HOME/dashboard-data/summary.json"
(
    cd "$HOME/dashboard-data" &&
    git add summary.json &&
    { git diff --cached --quiet || git commit -q -m "data $(date -u +%F)"; } &&
    git push -q
) >> logs/deploy.log 2>&1 || fail "publish" logs/deploy.log

# summary email; on Saturdays it also carries the store, as the weekly off-server copy
if [ "$(date -u +%u)" = "6" ]; then
    tail -n 1 logs/daily.log | "$NOTIFY" "vportfolio ok (weekly backup attached)" --attach data/live/portfolio.duckdb
else
    tail -n 1 logs/daily.log | "$NOTIFY" "vportfolio ok"
fi
