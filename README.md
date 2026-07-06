# Finora — Personal Expense Tracker

[![Tests](https://github.com/kcdhanunjay70/kcds-Personal-Expences-Tracker/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/kcdhanunjay70/kcds-Personal-Expences-Tracker/actions/workflows/test.yml)
[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/kcdhanunjay70/kcds-Personal-Expences-Tracker)

A polished Flask + MongoDB personal-finance dashboard for tracking current expenses, budgets, subscriptions and spending insights.

## Highlights

- Modern responsive dashboard with light/dark modes
- Add, edit and delete expenses with notes and payment methods
- 13 current spending categories
- Recurring expense and subscription tracking
- Monthly budget persisted in MongoDB
- Month-over-month totals, daily average and top-category insight
- Interactive daily spending and category charts
- Search, month and category filters
- Extended CSV export with payment, recurring and notes columns
- Server-side analytics endpoint
- Dynamic demo data based on the current date
- MongoDB persistence with safe in-memory demo fallback
- Validation, health checks and automated tests

## Run locally

```bash
python -m venv .venv
.venv\Scripts\activate
python -m pip install -r requirements.txt
copy .env.example .env
python app.py
```

Open `http://127.0.0.1:5000`. Configure `MONGO_URI` for persistent storage; otherwise Finora starts with current demo transactions.

## API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET, POST | `/api/expenses` | List or create expenses |
| PUT, DELETE | `/api/expenses/<id>` | Update or delete an expense |
| GET, PUT | `/api/settings` | Read or save the monthly budget |
| GET | `/api/analytics?month=YYYY-MM` | Monthly totals and breakdown |
| GET | `/api/export` | Download extended CSV |
| GET | `/health` | Service and database status |

## Deploy

`render.yaml` configures Gunicorn, Python 3.12, the health check and MongoDB environment variables. Set `MONGO_URI` to your MongoDB Atlas connection string in Render.

## Verify

```bash
python -m pytest --verbose
python -m compileall -q app.py tests
node --check static/app.js
```
