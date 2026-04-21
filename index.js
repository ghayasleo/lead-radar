require('dotenv').config();
const EventEmitter = require('events');
EventEmitter.defaultMaxListeners = 50;

const express = require('express');
const session = require('express-session');
const cron = require('node-cron');
const { initDB } = require('./lib/db');
const { runPipeline } = require('./lib/pipeline');
const dashboardRouter = require('./routes/dashboard');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(session({
  secret: process.env.SESSION_SECRET || 'change-this-secret',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 24 * 60 * 60 * 1000 }, // 24 hours
}));

// Routes
app.use('/', dashboardRouter);

// Cron: Run scraper every 6 hours
// '0 */6 * * *' = at minute 0, every 6 hours
cron.schedule('0 */6 * * *', () => {
  console.log('⏰ Cron triggered — running pipeline');
  runPipeline().catch(console.error);
});

// Start server
async function start() {
  await initDB();

  app.listen(PORT, () => {
    console.log(`\n🚀 Linknbit Lead Radar running on http://localhost:${PORT}`);
    console.log(`⏰ Scraper scheduled every 6 hours`);
    console.log(`🔑 Login with your DASHBOARD_PASSWORD from .env\n`);
  });

  // Run once on startup (comment out if you don't want this)
  // runPipeline().catch(console.error);
}

start().catch(console.error);
