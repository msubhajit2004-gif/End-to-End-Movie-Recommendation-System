# CineMatch AI — Movie Recommendation System (Vercel Microfrontends)

An end-to-end movie recommendation and review sentiment analysis application built with a **Python Flask ML API** and a **Vercel Microfrontends** Next.js monorepo.

## Architecture

| Service / App | Route | Local Port | Role |
|---|---|---|---|
| **Vercel Microfrontends Proxy** | `/` & `/discover` | `3024` | Unified local gateway (`apps/web/microfrontends.json`) |
| **`web` (Default App)** | `/` | `3000` | Next.js App Router search, TMDB details, cast modals, recommendations, and scored TMDB reviews |
| **`discover` (Child App)** | `/discover` | `3001` | Next.js App Router genre/catalog explorer & live `MultinomialNB` sentiment playground (auto-prefixed static assets) |
| **Flask ML API (`app.py`)** | `/api/*` | `5000` | Cosine similarity recommendations over 6,010 movies (`main_data.csv`) + TF-IDF & `MultinomialNB` sentiment classifier |

## Local Development

### 1. Start the Flask ML API

```bash
pip install -r requirements.txt
python app.py
```

The ML API runs on `http://127.0.0.1:5000` (health check: `GET /api/health`).

### 2. Install & Run the Microfrontends

```bash
npm install
npm run dev
```

Open **http://localhost:3024** in your browser:
- `/` is served by `apps/web` (`movie-recommend-web`)
- `/discover` is served by `apps/discover` (`movie-recommend-discover`)
- `/api/ml/*` is proxied to the Flask ML backend (`FLASK_API_URL`, defaults to `http://127.0.0.1:5000`)

## Vercel Microfrontends Setup

`apps/web/microfrontends.json` configures routing for `movie-recommend-web` (default app) and `movie-recommend-discover` (child app).

To connect to Vercel:

```bash
vercel microfrontends create-group \
  --name movie-recommendation \
  --project movie-recommend-web \
  --project movie-recommend-discover \
  --default-app movie-recommend-web \
  --project-default-route movie-recommend-discover=/discover \
  --non-interactive --yes
```

Set `FLASK_API_URL` in each Vercel project's environment variables to point to your deployed Flask API URL.
