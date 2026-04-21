const axios = require('axios');
require('dotenv').config();

async function analyzePost(post) {
  const postText = `
Title: ${post.title}
Subreddit: r/${post.subreddit}
Body: ${post.selftext?.slice(0, 1500) || '(no body)'}
  `.trim();

  const prompt = `You are a lead qualification assistant for Linknbit, a software agency based in Pakistan. 
Linknbit specializes in: WordPress development, WooCommerce, React.js, React Native, Next.js, Node.js, NestJS, Supabase, Firebase, UI/UX design, and SEO.

Analyze this Reddit post and respond ONLY with a valid JSON object, no markdown, no explanation:

${postText}

Return this exact JSON structure:
{
  "lead_score": "high" | "medium" | "low",
  "services_needed": "comma-separated list of relevant services",
  "summary": "1-2 sentence summary of what they need",
  "is_relevant": true | false,
  "drafted_message": "A personalized, friendly Reddit DM draft from Ghayas at Linknbit. Should feel human, reference their specific problem, mention relevant experience, and invite a conversation. Keep it under 150 words. Do not mention pricing."
}

Scoring guide:
- high: actively looking to hire, has a budget, specific project in mind
- medium: has a problem we can solve but not explicitly hiring
- low: vague, just asking questions, no clear project
- is_relevant: false if completely unrelated to our services`;

  try {
    const response = await axios.post(
      'https://api.anthropic.com/v1/messages',
      {
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1000,
        messages: [{ role: 'user', content: prompt }],
      },
      {
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': process.env.ANTHROPIC_API_KEY,
          'anthropic-version': '2023-06-01',
        },
        timeout: 30000,
      }
    );

    const text = response.data.content[0].text.trim();
    const cleaned = text.replace(/```json|```/g, '').trim();
    return JSON.parse(cleaned);
  } catch (err) {
    console.error('Claude analysis error:', err.message);
    return {
      lead_score: 'low',
      services_needed: 'unknown',
      summary: 'Analysis failed',
      is_relevant: false,
      drafted_message: '',
    };
  }
}

module.exports = { analyzePost };
