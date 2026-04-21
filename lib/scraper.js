const axios = require('axios');
const { EventEmitter } = require('events');
EventEmitter.defaultMaxListeners = 100;

const SUBREDDITS = [
  'forhire',
  'webdev',
  'reactjs',
  'wordpress',
  'webdesign',
  'entrepreneur',
  'smallbusiness',
  'startups',
  'ecommerce',
  'reactnative',
  'nextjs',
  'node',
  'Supabase',
];

const KEYWORDS = [
  'looking for a developer',
  'need a developer',
  'hire a developer',
  'wordpress developer',
  'wordpress help',
  'woocommerce',
  'react developer',
  'react native developer',
  'next.js developer',
  'nextjs developer',
  'node.js developer',
  'need a website',
  'build an app',
  'build a website',
  'website for my business',
  'web developer',
  'frontend developer',
  'backend developer',
  'fullstack developer',
  'firebase developer',
  'supabase developer',
];

const headers = {
  'User-Agent': 'RedditLeadScraper/1.0 (by Linknbit)',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jitter = (base) => base + Math.floor(Math.random() * 1000);

async function searchSubreddit(subreddit, keyword, retries = 3) {
  try {
    const url = `https://www.reddit.com/r/${subreddit}/search.json`;
    const response = await axios.get(url, {
      params: { q: keyword, sort: 'new', limit: 10, t: 'week' },
      headers,
      timeout: 10000,
    });

    const posts = response.data?.data?.children || [];
    return posts.map((p) => p.data).filter((p) => !p.stickied && p.author !== '[deleted]');
  } catch (err) {
    if (err.response?.status === 429 && retries > 0) {
      const retryAfter = err.response.headers['retry-after'];
      const wait = retryAfter ? parseInt(retryAfter) * 1000 : (4 - retries) * 15000;
      console.log(`⏳ Rate limited on r/${subreddit} — waiting ${wait / 1000}s then retrying...`);
      await sleep(wait);
      return searchSubreddit(subreddit, keyword, retries - 1);
    }
    if (err.response?.status !== 429) {
      console.error(`Error searching r/${subreddit} for "${keyword}":`, err.message);
    }
    return [];
  }
}

async function scrapeAllLeads() {
  console.log('🔍 Starting Reddit scrape...');
  const seen = new Set();
  const posts = [];

  for (const subreddit of SUBREDDITS) {
    console.log(`📋 Scraping r/${subreddit}...`);
    for (const keyword of KEYWORDS) {
      const results = await searchSubreddit(subreddit, keyword);
      for (const post of results) {
        if (!seen.has(post.id)) {
          seen.add(post.id);
          posts.push(post);
        }
      }
      await sleep(jitter(3000));
    }
    // Extra pause between subreddits to reset Reddit's rate limit window
    await sleep(jitter(8000));
  }

  console.log(`✅ Scraped ${posts.length} unique posts`);
  return posts;
}

module.exports = { scrapeAllLeads };
