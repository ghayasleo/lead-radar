# Linknbit Lead Radar

Reddit lead scraper powered by Claude AI. Monitors 13 subreddits for potential clients needing WordPress, React, React Native, Next.js, Node.js, or backend development.

---

## Setup

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment
```bash
cp .env.example .env
```
Edit `.env` and fill in:
- `ANTHROPIC_API_KEY` — from console.anthropic.com
- `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` — your MySQL credentials from Hostinger
- `DASHBOARD_PASSWORD` — choose any password to protect your dashboard
- `SESSION_SECRET` — any long random string

### 3. Create MySQL database
In Hostinger's hPanel → MySQL Databases, create a database and user. Then set the credentials in `.env`. The app creates the table automatically on first run.

### 4. Run locally
```bash
node index.js
```
Visit http://localhost:3000

---

## Deploy to Hostinger (Node.js Web App)

1. Zip the entire project folder (excluding `node_modules`)
2. In hPanel → Node.js → Upload your zip or connect GitHub
3. Set the startup file to `index.js`
4. Set environment variables in hPanel's Node.js env config
5. Start the app

The scraper runs automatically every 6 hours via built-in cron.

---

## How It Works

```
Every 6 hours:
  Scraper → Reddit JSON API (13 subreddits × 20 keywords)
           → Deduplicates posts
           → Claude API scores each post (high/medium/low)
           → Saves relevant leads to MySQL

Dashboard → View leads sorted by score
          → Read AI summary + drafted outreach message
          → Copy message → Send manually on Reddit
          → Mark as contacted / converted / dismissed
```

---

## Subreddits Monitored
r/forhire, r/webdev, r/reactjs, r/wordpress, r/webdesign, r/entrepreneur, r/smallbusiness, r/startups, r/ecommerce, r/reactnative, r/nextjs, r/node, r/Supabase

---

## Estimated API Cost
- Each post analysis: ~500 tokens input + 300 output ≈ $0.001
- 50 relevant posts/day × 30 days = ~$1.50/month
