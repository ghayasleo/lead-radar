const express = require('express');
const router = express.Router();
const { pool } = require('../lib/db');
const { runPipeline } = require('../lib/pipeline');

// Auth middleware
function requireAuth(req, res, next) {
  if (req.session?.authenticated) return next();
  res.redirect('/login');
}

// Login page
router.get('/login', (req, res) => {
  res.send(loginPage(req.query.error));
});

router.post('/login', (req, res) => {
  const { password } = req.body;
  if (password === process.env.DASHBOARD_PASSWORD) {
    req.session.authenticated = true;
    res.redirect('/');
  } else {
    res.redirect('/login?error=1');
  }
});

router.get('/logout', (req, res) => {
  req.session.destroy();
  res.redirect('/login');
});

// Dashboard home
router.get('/', requireAuth, async (req, res) => {
  const { status = 'new', score = '', page = 1 } = req.query;
  const limit = 20;
  const offset = (parseInt(page) - 1) * limit;

  let where = 'WHERE 1=1';
  const params = [];

  if (status && status !== 'all') {
    where += ' AND status = ?';
    params.push(status);
  }
  if (score) {
    where += ' AND lead_score = ?';
    params.push(score);
  }

  const [leads] = await pool.execute(
    `SELECT * FROM leads ${where} ORDER BY 
      FIELD(lead_score, 'high', 'medium', 'low'), scraped_at DESC 
     LIMIT ${limit} OFFSET ${offset}`,
    params
  );

  const [[{ total }]] = await pool.execute(
    `SELECT COUNT(*) as total FROM leads ${where}`,
    params
  );

  const [[stats]] = await pool.execute(`
    SELECT 
      COUNT(*) as total,
      SUM(lead_score = 'high') as high_count,
      SUM(lead_score = 'medium') as medium_count,
      SUM(lead_score = 'low') as low_count,
      SUM(status = 'new') as new_count,
      SUM(status = 'contacted') as contacted_count,
      SUM(status = 'converted') as converted_count
    FROM leads
  `);

  res.send(dashboardPage(leads, stats, { status, score, page: parseInt(page), total, limit }));
});

// Lead detail
router.get('/lead/:id', requireAuth, async (req, res) => {
  const [[lead]] = await pool.execute('SELECT * FROM leads WHERE id = ?', [req.params.id]);
  if (!lead) return res.redirect('/');
  res.send(leadDetailPage(lead));
});

// Update lead status
router.post('/lead/:id/status', requireAuth, async (req, res) => {
  const { status, notes } = req.body;
  await pool.execute(
    'UPDATE leads SET status = ?, notes = ? WHERE id = ?',
    [status, notes || '', req.params.id]
  );
  res.redirect(`/lead/${req.params.id}`);
});

// Dismiss lead
router.post('/lead/:id/dismiss', requireAuth, async (req, res) => {
  await pool.execute('UPDATE leads SET status = ? WHERE id = ?', ['dismissed', req.params.id]);
  res.redirect('/');
});

// Manual scrape trigger
router.post('/scrape', requireAuth, async (req, res) => {
  res.send(scrapingPage());
  runPipeline().catch(console.error);
});

router.get('/scrape-status', requireAuth, async (req, res) => {
  const [[{ count }]] = await pool.execute(
    "SELECT COUNT(*) as count FROM leads WHERE scraped_at > NOW() - INTERVAL 1 HOUR"
  );
  res.json({ count });
});

// ─── HTML Templates ──────────────────────────────────────────────────────────

const baseStyles = `
  @import url('https://fonts.googleapis.com/css2?family=Syne:wght@400;600;700;800&family=DM+Mono:wght@400;500&display=swap');
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  :root {
    --bg: #0a0a0f;
    --surface: #111118;
    --surface2: #1a1a24;
    --border: #2a2a3a;
    --accent: #ff4d6d;
    --accent2: #7c3aed;
    --green: #10b981;
    --yellow: #f59e0b;
    --text: #e8e8f0;
    --muted: #6b6b80;
    --high: #ff4d6d;
    --medium: #f59e0b;
    --low: #6b6b80;
  }
  body { font-family: 'DM Mono', monospace; background: var(--bg); color: var(--text); min-height: 100vh; }
  a { color: inherit; text-decoration: none; }
  .syne { font-family: 'Syne', sans-serif; }
`;

function loginPage(error) {
  return `<!DOCTYPE html><html><head><title>Linknbit Leads</title><style>
    ${baseStyles}
    .login-wrap { min-height: 100vh; display: flex; align-items: center; justify-content: center; }
    .login-box { background: var(--surface); border: 1px solid var(--border); border-radius: 16px; padding: 48px; width: 360px; }
    h1 { font-family: 'Syne', sans-serif; font-size: 24px; font-weight: 800; margin-bottom: 8px; }
    p { color: var(--muted); font-size: 13px; margin-bottom: 32px; }
    input { width: 100%; background: var(--bg); border: 1px solid var(--border); border-radius: 8px; padding: 12px 16px; color: var(--text); font-family: inherit; font-size: 14px; outline: none; }
    input:focus { border-color: var(--accent); }
    button { width: 100%; margin-top: 16px; background: var(--accent); border: none; border-radius: 8px; padding: 13px; color: white; font-family: 'Syne', sans-serif; font-weight: 700; font-size: 15px; cursor: pointer; }
    .err { color: var(--accent); font-size: 13px; margin-top: 12px; }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--accent); display: inline-block; margin-right: 8px; animation: pulse 1.5s infinite; }
    @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.3} }
  </style></head><body>
  <div class="login-wrap">
    <div class="login-box">
      <h1><span class="dot"></span>Linknbit Leads</h1>
      <p>Reddit lead intelligence dashboard</p>
      <form method="POST" action="/login">
        <input type="password" name="password" placeholder="Enter password" autofocus />
        <button type="submit">Access Dashboard →</button>
        ${error ? '<p class="err">Incorrect password</p>' : ''}
      </form>
    </div>
  </div></body></html>`;
}

function scoreBadge(score) {
  const colors = { high: '#ff4d6d', medium: '#f59e0b', low: '#6b6b80' };
  return `<span style="background:${colors[score]}20;color:${colors[score]};padding:3px 10px;border-radius:20px;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:1px">${score}</span>`;
}

function statusBadge(status) {
  const colors = { new: '#7c3aed', contacted: '#3b82f6', dismissed: '#374151', converted: '#10b981' };
  return `<span style="background:${colors[status]}20;color:${colors[status]};padding:3px 10px;border-radius:20px;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:1px">${status}</span>`;
}

function timeAgo(ts) {
  const diff = Date.now() / 1000 - ts;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function dashboardPage(leads, stats, { status, score, page, total, limit }) {
  const totalPages = Math.ceil(total / limit);
  const filterLink = (s, sc) => `/?status=${s}&score=${sc || score}&page=1`;

  return `<!DOCTYPE html><html><head><title>Linknbit Leads</title><style>
    ${baseStyles}
    .nav { display:flex; align-items:center; justify-content:space-between; padding:20px 32px; border-bottom:1px solid var(--border); }
    .nav-brand { font-family:'Syne',sans-serif; font-weight:800; font-size:18px; display:flex; align-items:center; gap:10px; }
    .nav-dot { width:10px; height:10px; border-radius:50%; background:var(--accent); animation:pulse 1.5s infinite; }
    @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.3} }
    .nav-actions { display:flex; gap:12px; align-items:center; }
    .btn { padding:8px 18px; border-radius:8px; font-family:'Syne',sans-serif; font-weight:600; font-size:13px; cursor:pointer; border:none; }
    .btn-primary { background:var(--accent); color:white; }
    .btn-ghost { background:var(--surface2); color:var(--text); border:1px solid var(--border); }
    .main { padding:32px; max-width:1400px; margin:0 auto; }
    .stats { display:grid; grid-template-columns:repeat(4,1fr); gap:16px; margin-bottom:32px; }
    .stat { background:var(--surface); border:1px solid var(--border); border-radius:12px; padding:20px; }
    .stat-num { font-family:'Syne',sans-serif; font-size:32px; font-weight:800; }
    .stat-label { color:var(--muted); font-size:12px; margin-top:4px; }
    .filters { display:flex; gap:8px; margin-bottom:24px; flex-wrap:wrap; }
    .filter-btn { padding:6px 16px; border-radius:20px; font-size:12px; font-family:'Syne',sans-serif; font-weight:600; cursor:pointer; border:1px solid var(--border); background:var(--surface2); color:var(--muted); text-decoration:none; }
    .filter-btn.active { background:var(--accent); color:white; border-color:var(--accent); }
    .leads-table { width:100%; border-collapse:collapse; }
    .leads-table th { text-align:left; padding:12px 16px; font-size:11px; color:var(--muted); font-weight:500; text-transform:uppercase; letter-spacing:1px; border-bottom:1px solid var(--border); }
    .leads-table td { padding:14px 16px; border-bottom:1px solid var(--border); font-size:13px; vertical-align:middle; }
    .leads-table tr:hover td { background:var(--surface2); }
    .lead-title { font-weight:500; max-width:320px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .lead-title a:hover { color:var(--accent); }
    .sub { color:var(--accent2); font-size:12px; }
    .summary { color:var(--muted); font-size:12px; max-width:280px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .pagination { display:flex; gap:8px; margin-top:24px; justify-content:center; }
    .page-btn { padding:8px 14px; border-radius:8px; font-size:13px; border:1px solid var(--border); background:var(--surface2); color:var(--text); }
    .page-btn.active { background:var(--accent); border-color:var(--accent); color:white; }
    .scrape-form { display:inline; }
  </style></head><body>
  <nav class="nav">
    <div class="nav-brand"><div class="nav-dot"></div>Linknbit Lead Radar</div>
    <div class="nav-actions">
      <form class="scrape-form" method="POST" action="/scrape">
        <button class="btn btn-primary" type="submit">⚡ Run Scraper</button>
      </form>
      <a href="/logout" class="btn btn-ghost">Logout</a>
    </div>
  </nav>
  <div class="main">
    <div class="stats">
      <div class="stat"><div class="stat-num syne" style="color:var(--accent)">${stats.high_count || 0}</div><div class="stat-label">High Intent Leads</div></div>
      <div class="stat"><div class="stat-num syne" style="color:var(--yellow)">${stats.medium_count || 0}</div><div class="stat-label">Medium Leads</div></div>
      <div class="stat"><div class="stat-num syne" style="color:var(--green)">${stats.converted_count || 0}</div><div class="stat-label">Converted</div></div>
      <div class="stat"><div class="stat-num syne">${stats.total || 0}</div><div class="stat-label">Total Leads</div></div>
    </div>

    <div class="filters">
      <a class="filter-btn ${status === 'all' ? 'active' : ''}" href="${filterLink('all', score)}">All</a>
      <a class="filter-btn ${status === 'new' ? 'active' : ''}" href="${filterLink('new', score)}">New</a>
      <a class="filter-btn ${status === 'contacted' ? 'active' : ''}" href="${filterLink('contacted', score)}">Contacted</a>
      <a class="filter-btn ${status === 'converted' ? 'active' : ''}" href="${filterLink('converted', score)}">Converted</a>
      <a class="filter-btn ${status === 'dismissed' ? 'active' : ''}" href="${filterLink('dismissed', score)}">Dismissed</a>
      <span style="width:1px;background:var(--border);margin:0 4px"></span>
      <a class="filter-btn ${score === 'high' ? 'active' : ''}" href="/?status=${status}&score=${score === 'high' ? '' : 'high'}&page=1" style="${score === 'high' ? '' : 'color:#ff4d6d;border-color:#ff4d6d40'}">● High</a>
      <a class="filter-btn ${score === 'medium' ? 'active' : ''}" href="/?status=${status}&score=${score === 'medium' ? '' : 'medium'}&page=1" style="${score === 'medium' ? '' : 'color:#f59e0b;border-color:#f59e0b40'}">● Medium</a>
    </div>

    <table class="leads-table">
      <thead><tr>
        <th>Score</th><th>Title</th><th>Subreddit</th><th>Summary</th><th>Services</th><th>Posted</th><th>Status</th><th></th>
      </tr></thead>
      <tbody>
        ${leads.map(l => `
          <tr>
            <td>${scoreBadge(l.lead_score)}</td>
            <td><div class="lead-title"><a href="/lead/${l.id}">${l.title}</a></div></td>
            <td><span class="sub">r/${l.subreddit}</span></td>
            <td><div class="summary">${l.summary || '—'}</div></td>
            <td style="font-size:11px;color:var(--muted);max-width:160px">${l.services_needed || '—'}</td>
            <td style="color:var(--muted);font-size:12px;white-space:nowrap">${l.created_utc ? timeAgo(l.created_utc) : '—'}</td>
            <td>${statusBadge(l.status)}</td>
            <td><a href="/lead/${l.id}" style="color:var(--accent);font-size:12px">View →</a></td>
          </tr>`).join('')}
        ${leads.length === 0 ? `<tr><td colspan="8" style="text-align:center;padding:48px;color:var(--muted)">No leads found. Run the scraper to get started.</td></tr>` : ''}
      </tbody>
    </table>

    <div class="pagination">
      ${Array.from({ length: totalPages }, (_, i) => i + 1).map(p =>
        `<a class="page-btn ${p === page ? 'active' : ''}" href="/?status=${status}&score=${score}&page=${p}">${p}</a>`
      ).join('')}
    </div>
  </div></body></html>`;
}

function leadDetailPage(lead) {
  return `<!DOCTYPE html><html><head><title>${lead.title.slice(0,40)} — Linknbit</title><style>
    ${baseStyles}
    .nav { display:flex; align-items:center; justify-content:space-between; padding:20px 32px; border-bottom:1px solid var(--border); }
    .nav-brand { font-family:'Syne',sans-serif; font-weight:800; font-size:18px; }
    .main { padding:32px; max-width:900px; margin:0 auto; }
    .back { color:var(--muted); font-size:13px; margin-bottom:24px; display:inline-block; }
    .back:hover { color:var(--text); }
    .card { background:var(--surface); border:1px solid var(--border); border-radius:16px; padding:28px; margin-bottom:20px; }
    h1 { font-family:'Syne',sans-serif; font-size:22px; font-weight:700; margin-bottom:16px; line-height:1.4; }
    .meta { display:flex; gap:12px; flex-wrap:wrap; margin-bottom:20px; align-items:center; }
    .label { font-size:11px; color:var(--muted); text-transform:uppercase; letter-spacing:1px; margin-bottom:8px; }
    .body-text { font-size:13px; line-height:1.8; color:var(--muted); white-space:pre-wrap; max-height:200px; overflow-y:auto; }
    .drafted { background:var(--bg); border:1px solid var(--border); border-radius:10px; padding:20px; font-size:13px; line-height:1.8; white-space:pre-wrap; }
    .copy-btn { margin-top:12px; padding:8px 18px; background:var(--accent2); color:white; border:none; border-radius:8px; font-family:'Syne',sans-serif; font-weight:600; font-size:13px; cursor:pointer; }
    .reddit-link { display:inline-flex; align-items:center; gap:6px; padding:10px 18px; background:var(--surface2); border:1px solid var(--border); border-radius:8px; font-size:13px; font-family:'Syne',sans-serif; font-weight:600; }
    .reddit-link:hover { border-color:var(--accent); color:var(--accent); }
    select, textarea { background:var(--bg); border:1px solid var(--border); border-radius:8px; padding:10px 14px; color:var(--text); font-family:inherit; font-size:13px; outline:none; width:100%; }
    select:focus, textarea:focus { border-color:var(--accent); }
    textarea { resize:vertical; min-height:80px; margin-top:8px; }
    .btn-save { margin-top:12px; padding:10px 24px; background:var(--green); border:none; border-radius:8px; color:white; font-family:'Syne',sans-serif; font-weight:700; font-size:14px; cursor:pointer; }
    .dismiss-btn { padding:10px 24px; background:var(--surface2); border:1px solid var(--border); border-radius:8px; color:var(--muted); font-family:'Syne',sans-serif; font-weight:600; font-size:13px; cursor:pointer; }
  </style></head><body>
  <nav class="nav">
    <div class="nav-brand">Linknbit Lead Radar</div>
    <a href="/" style="color:var(--muted);font-size:13px">← Back to dashboard</a>
  </nav>
  <div class="main">
    <div class="card">
      <h1>${lead.title}</h1>
      <div class="meta">
        ${scoreBadge(lead.lead_score)}
        ${statusBadge(lead.status)}
        <span style="color:var(--accent2);font-size:13px">r/${lead.subreddit}</span>
        <span style="color:var(--muted);font-size:12px">by u/${lead.author}</span>
        ${lead.created_utc ? `<span style="color:var(--muted);font-size:12px">${timeAgo(lead.created_utc)}</span>` : ''}
      </div>
      <div class="label">Services Needed</div>
      <p style="font-size:13px;margin-bottom:16px">${lead.services_needed || '—'}</p>
      <div class="label">AI Summary</div>
      <p style="font-size:13px;margin-bottom:16px;color:var(--muted)">${lead.summary || '—'}</p>
      ${lead.body ? `<div class="label">Original Post</div><div class="body-text">${lead.body}</div>` : ''}
    </div>

    <div class="card">
      <div class="label">Drafted Outreach Message</div>
      <div class="drafted" id="drafted-msg">${lead.drafted_message || 'No message drafted.'}</div>
      <button class="copy-btn" onclick="navigator.clipboard.writeText(document.getElementById('drafted-msg').innerText);this.textContent='Copied!'">Copy Message</button>
      <div style="margin-top:20px">
        <a href="${lead.url}" target="_blank" class="reddit-link">↗ Open Reddit Post</a>
      </div>
    </div>

    <div class="card">
      <div class="label">Update Lead Status</div>
      <form method="POST" action="/lead/${lead.id}/status">
        <select name="status">
          ${['new','contacted','dismissed','converted'].map(s => `<option value="${s}" ${lead.status === s ? 'selected' : ''}>${s.charAt(0).toUpperCase()+s.slice(1)}</option>`).join('')}
        </select>
        <textarea name="notes" placeholder="Add notes about this lead...">${lead.notes || ''}</textarea>
        <div style="display:flex;gap:12px;margin-top:12px">
          <button class="btn-save" type="submit">Save Update</button>
          <form method="POST" action="/lead/${lead.id}/dismiss" style="display:inline">
            <button class="dismiss-btn" type="submit">Dismiss Lead</button>
          </form>
        </div>
      </form>
    </div>
  </div></body></html>`;
}

function scrapingPage() {
  return `<!DOCTYPE html><html><head><title>Scraping...</title><style>
    ${baseStyles}
    body { display:flex; align-items:center; justify-content:center; min-height:100vh; flex-direction:column; gap:20px; }
    h1 { font-family:'Syne',sans-serif; font-size:28px; font-weight:800; }
    p { color:var(--muted); font-size:14px; }
    .spinner { width:40px; height:40px; border:3px solid var(--border); border-top-color:var(--accent); border-radius:50%; animation:spin 0.8s linear infinite; }
    @keyframes spin { to{transform:rotate(360deg)} }
    .back { margin-top:20px; color:var(--accent); font-size:14px; font-family:'Syne',sans-serif; font-weight:600; }
  </style></head><body>
  <div class="spinner"></div>
  <h1>Scraping Reddit...</h1>
  <p>This runs in the background. New leads will appear in your dashboard shortly.</p>
  <a href="/" class="back">← Go back to dashboard</a>
  </body></html>`;
}

module.exports = router;
