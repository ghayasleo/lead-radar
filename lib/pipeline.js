const { scrapeAllLeads } = require('./scraper');
const { analyzePost } = require('./analyzer');
const { pool } = require('./db');

async function runPipeline() {
  console.log('\n🚀 Pipeline started at', new Date().toISOString());

  const posts = await scrapeAllLeads();
  let saved = 0;
  let skipped = 0;

  for (const post of posts) {
    // Check if already in DB
    const [existing] = await pool.execute(
      'SELECT id FROM leads WHERE reddit_id = ?',
      [post.id]
    );
    if (existing.length > 0) {
      skipped++;
      continue;
    }

    console.log(`🤖 Analyzing: "${post.title.slice(0, 60)}..."`);
    const analysis = await analyzePost(post);

    if (!analysis.is_relevant) {
      skipped++;
      continue;
    }

    await pool.execute(
      `INSERT INTO leads 
        (reddit_id, subreddit, title, body, author, url, score, created_utc, lead_score, services_needed, summary, drafted_message)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        post.id,
        post.subreddit,
        post.title,
        post.selftext?.slice(0, 5000) || '',
        post.author,
        `https://reddit.com${post.permalink}`,
        post.score,
        post.created_utc,
        analysis.lead_score,
        analysis.services_needed,
        analysis.summary,
        analysis.drafted_message,
      ]
    );

    saved++;
    console.log(`✅ Saved [${analysis.lead_score.toUpperCase()}] lead from r/${post.subreddit}`);

    // Small delay between Claude calls to avoid rate limits
    await new Promise((r) => setTimeout(r, 500));
  }

  console.log(`\n📊 Pipeline done — ${saved} new leads saved, ${skipped} skipped\n`);
}

module.exports = { runPipeline };
