const mysql = require('mysql2/promise');
require('dotenv').config();

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
});

async function initDB() {
  const conn = await pool.getConnection();
  await conn.execute(`
    CREATE TABLE IF NOT EXISTS leads (
      id INT AUTO_INCREMENT PRIMARY KEY,
      reddit_id VARCHAR(20) UNIQUE NOT NULL,
      subreddit VARCHAR(100) NOT NULL,
      title TEXT NOT NULL,
      body TEXT,
      author VARCHAR(100),
      url VARCHAR(500) NOT NULL,
      score INT DEFAULT 0,
      created_utc BIGINT,
      lead_score ENUM('high', 'medium', 'low') DEFAULT 'low',
      services_needed TEXT,
      summary TEXT,
      drafted_message TEXT,
      status ENUM('new', 'contacted', 'dismissed', 'converted') DEFAULT 'new',
      notes TEXT,
      scraped_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);
  conn.release();
  console.log('✅ Database initialized');
}

module.exports = { pool, initDB };
