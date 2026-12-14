# start from an official image that already has Python 3.12
FROM python:3.12-slim

# work inside /app in the container
WORKDIR /app

# dependencies first, so this slow step is reused when only the code changes
COPY requirements-live.txt .
RUN pip install --no-cache-dir -r requirements-live.txt

# only the code the daily job needs
COPY vportfolio/ vportfolio/
COPY run_daily.py .

# let Python find the vportfolio package in /app
ENV PYTHONPATH=/app

# what runs when the container starts; options after the image name are passed on
ENTRYPOINT ["python", "run_daily.py"]
