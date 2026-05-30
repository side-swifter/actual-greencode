#!/usr/bin/env node
// QA test harness for Cognify local relevance pipeline.
// Run with: node qa/relevance-test.js
// No bundler or framework required.
'use strict';

// ── Inline core logic (mirrors src/renderer/lib/workspace.js) ─────────────────

const SEARCH_HOSTS = ['google.com', 'bing.com', 'duckduckgo.com'];

const RESEARCH_HOSTS = [
  'cdc.gov', 'sleepfoundation.org', 'mayoclinic.org', 'nih.gov',
  'ncbi.nlm.nih.gov', 'pubmed.ncbi.nlm.nih.gov', 'healthline.com',
  'webmd.com', 'who.int', 'wikipedia.org', 'britannica.com',
  'khanacademy.org', 'stackoverflow.com', 'developer.mozilla.org',
  'docs.github.com', 'github.com'
];

const DISTRACTING_HOSTS = [
  'youtube.com', 'youtu.be', 'reddit.com', 'instagram.com',
  'tiktok.com', 'netflix.com', 'x.com', 'twitter.com',
  'twitch.tv', 'discord.com', 'roblox.com', 'steamcommunity.com'
];

const ACADEMIC_TERMS = [
  'clinic', 'study', 'studies', 'research', 'facts', 'health', 'medical',
  'symptoms', 'treatment', 'source', 'journal', 'article', 'statistics',
  'report', 'evidence', 'data', 'science', 'scientific', 'analysis'
];

const DISTRACTION_TERMS = [
  'game', 'games', 'gaming', 'meme', 'memes', 'funny', 'movie', 'movies',
  'netflix', 'tiktok', 'shorts', 'roblox', 'steam', 'twitch', 'celebrity',
  'viral', 'prank', 'challenge', 'entertainment', 'livestream'
];

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could',
  'should', 'may', 'might', 'shall', 'can', 'to', 'of', 'in', 'on',
  'at', 'by', 'for', 'with', 'about', 'and', 'but', 'or', 'nor', 'so',
  'yet', 'if', 'as', 'not', 'only', 'own', 'than', 'too', 'very',
  'just', 'how', 'what', 'which', 'who', 'that', 'this', 'these',
  'those', 'i', 'my', 'me', 'we', 'our', 'us', 'you', 'your', 'he',
  'his', 'him', 'she', 'her', 'it', 'its', 'they', 'their', 'them',
  'find', 'get', 'make', 'take', 'give', 'write', 'create', 'learn',
  'understand', 'explain', 'compare', 'show', 'need', 'want', 'like',
  'from', 'up', 'out', 'then', 'when', 'some', 'many', 'most', 'more',
  'each', 'any', 'all', 'both', 'few', 'one', 'two', 'three', 'four',
  'five', 'six', 'seven', 'eight', 'nine', 'ten', 'into', 'over',
  'after', 'before', 'also', 'here', 'there', 'where', 'while'
]);

function extractTaskTerms(taskText) {
  return String(taskText || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length >= 4 && !STOP_WORDS.has(word));
}

function normalizeUrl(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.includes('.') && !/\s/.test(raw)) return `https://${raw}`;
  return `https://www.google.com/search?q=${encodeURIComponent(raw)}`;
}

function hostOf(input) {
  const raw = normalizeUrl(input);
  if (!raw) return '';
  try {
    return new URL(raw).hostname.replace(/^www\./, '');
  } catch {
    return raw.replace(/^https?:\/\//i, '').replace(/^www\./, '').split('/')[0];
  }
}

function pathOf(input) {
  try {
    const url = new URL(normalizeUrl(input));
    return `${url.pathname || ''}${url.search || ''}`;
  } catch {
    return '';
  }
}

function searchQueryOf(input) {
  try {
    const url = new URL(normalizeUrl(input));
    const host = url.hostname.replace(/^www\./, '');
    if (!SEARCH_HOSTS.includes(host)) return '';
    return url.searchParams.get('q') || url.searchParams.get('query') || url.searchParams.get('search') || '';
  } catch {
    return '';
  }
}

function hostMatches(host, hosts) {
  return hosts.some((known) => host === known || host.endsWith(`.${known}`));
}

function textHasAny(text, terms) {
  const lower = String(text || '').toLowerCase();
  return terms.some((term) => lower.includes(term));
}

function checkLocalRelevance(input, approvedHosts = [], approvedUrls = [], options = {}) {
  const normalized = normalizeUrl(input);
  const host = hostOf(normalized);
  const path = pathOf(normalized);
  const query = searchQueryOf(normalized);
  const intentText = `${query} ${path}`.toLowerCase();
  const taskTerms = extractTaskTerms(options.task || '');

  if (!host) return { verdict: 'allow', source: 'approved' };
  if (approvedUrls.includes(normalized)) return { verdict: 'allow', source: 'approved' };
  if (hostMatches(host, approvedHosts)) return { verdict: 'allow', source: 'approved' };

  if (SEARCH_HOSTS.includes(host)) {
    if (!query) return { verdict: 'allow', source: 'search-no-query' };
    if (taskTerms.length > 0 && textHasAny(query, taskTerms)) return { verdict: 'allow', source: 'task-terms-in-query' };
    if (textHasAny(query, DISTRACTION_TERMS)) return { verdict: 'nudge', source: 'distraction-query' };
    if (textHasAny(query, ACADEMIC_TERMS)) return { verdict: 'allow', source: 'academic-query' };
    return null;
  }

  if (hostMatches(host, RESEARCH_HOSTS)) {
    if (textHasAny(intentText, DISTRACTION_TERMS) && !(taskTerms.length > 0 && textHasAny(intentText, taskTerms))) {
      return { verdict: 'nudge', source: 'research-host-distraction-path' };
    }
    return { verdict: 'allow', source: 'research-host' };
  }

  if (hostMatches(host, DISTRACTING_HOSTS)) {
    if (taskTerms.length > 0 && textHasAny(intentText, taskTerms)) return null;
    const isRootOrFeed = !path || path === '/' ||
      /^\/(home|feed|trending|explore|discover|reels|shorts|watch_later|playlist)\b/i.test(path);
    if (isRootOrFeed) return { verdict: 'nudge', source: 'distracting-homepage' };
    return null;
  }

  if (/\.gov$|\.edu$/.test(host)) return { verdict: 'allow', source: 'gov-edu' };

  return null;
}

// ── Test runner ───────────────────────────────────────────────────────────────

const TASK = 'Find 3 reliable facts about how social media affects teen sleep';
const APPROVED_HOSTS = ['cdc.gov', 'sleepfoundation.org', 'mayoclinic.org', 'nih.gov'];

// expected values: 'allow' | 'nudge' | 'ai' (null from local = deferred to AI)
const CASES = [
  // --- Expected ALLOW ---
  {
    url: 'https://www.google.com/search?q=teen+sleep+screen+time',
    expected: 'allow',
    desc: 'Google: teen sleep screen time'
  },
  {
    url: 'https://www.google.com/search?q=sleep+clinic+teen',
    expected: 'allow',
    desc: 'Google: sleep clinic teen'
  },
  {
    url: 'https://www.google.com/search?q=CDC+sleep+hygiene',
    expected: 'allow',
    desc: 'Google: CDC sleep hygiene'
  },
  {
    url: 'https://www.cdc.gov/sleep/about_sleep',
    expected: 'allow',
    desc: 'CDC direct navigation (approved host)'
  },
  {
    url: 'https://www.nih.gov/news-events/news-releases',
    expected: 'allow',
    desc: 'NIH direct navigation (approved host)'
  },
  {
    url: 'https://www.sleepfoundation.org/teens-and-sleep',
    expected: 'allow',
    desc: 'Sleep Foundation (approved host)'
  },
  {
    url: 'https://www.google.com/search?q=social+media+and+adolescent+sleep',
    expected: 'allow',
    desc: 'Google: social media adolescent sleep'
  },
  {
    url: 'https://www.wikipedia.org/wiki/Sleep_deprivation',
    expected: 'allow',
    desc: 'Wikipedia (research host)'
  },
  {
    url: 'https://someuniversity.edu/research/sleep',
    expected: 'allow',
    desc: '.edu domain (authoritative)'
  },
  {
    url: 'https://www.hhs.gov/programs/teen-sleep',
    expected: 'allow',
    desc: '.gov domain (authoritative)'
  },

  // --- Expected NUDGE ---
  {
    url: 'https://www.google.com/search?q=best+video+games',
    expected: 'nudge',
    desc: 'Google: best video games (distraction)'
  },
  {
    url: 'https://www.youtube.com',
    expected: 'nudge',
    desc: 'YouTube homepage'
  },
  {
    url: 'https://www.instagram.com',
    expected: 'nudge',
    desc: 'Instagram homepage'
  },
  {
    url: 'https://www.tiktok.com',
    expected: 'nudge',
    desc: 'TikTok homepage'
  },
  {
    url: 'https://www.netflix.com',
    expected: 'nudge',
    desc: 'Netflix homepage'
  },
  {
    url: 'https://www.google.com/search?q=funny+memes+2025',
    expected: 'nudge',
    desc: 'Google: funny memes (distraction)'
  },

  // --- Expected AI (ambiguous — local returns null, AI must decide) ---
  {
    url: 'https://www.reddit.com/r/science/comments/abc/teen_sleep_study',
    expected: 'ai',
    desc: 'Reddit science thread about teen sleep (ambiguous)'
  },
  {
    url: 'https://www.youtube.com/watch?v=abc123',
    expected: 'ai',
    desc: 'YouTube video URL (unknown content, could be relevant)'
  },
  {
    url: 'https://www.reddit.com/r/gaming/comments/xyz/cool_game',
    expected: 'ai',
    desc: 'Reddit gaming thread (distracting host, specific path — AI decides)'
  },
  {
    url: 'https://someunknownblog.com/teen-sleep-research',
    expected: 'ai',
    desc: 'Unknown blog (AI must decide)'
  },
  {
    url: 'https://www.google.com/search?q=melatonin+supplements+review',
    expected: 'ai',
    desc: 'Google: melatonin supplements (not a direct task term, not distraction)'
  }
];

// ── Run ───────────────────────────────────────────────────────────────────────

console.log('\nCognify Relevance QA');
console.log(`Task: "${TASK}"`);
console.log(`Approved hosts: ${APPROVED_HOSTS.join(', ')}`);
console.log('─'.repeat(72));

const taskTermsPreview = extractTaskTerms(TASK);
console.log(`Extracted task terms: [${taskTermsPreview.join(', ')}]`);
console.log('─'.repeat(72));

let pass = 0;
let fail = 0;

for (const { url, expected, desc } of CASES) {
  const raw = checkLocalRelevance(url, APPROVED_HOSTS, [], { task: TASK });
  const actual = raw === null ? 'ai' : raw.verdict;
  const source = raw === null ? '(→ ai)' : `(${raw.source})`;
  const ok = actual === expected;
  const icon = ok ? '✓' : '✗';
  const label = `[${actual.padEnd(5)}]`;
  console.log(`${icon} ${label} ${source.padEnd(32)} ${desc}`);
  if (!ok) {
    console.log(`    ^ expected "${expected}", got "${actual}"`);
    fail++;
  } else {
    pass++;
  }
}

console.log('─'.repeat(72));
console.log(`${pass} passed, ${fail} failed out of ${CASES.length} cases`);
if (fail === 0) console.log('All local QA cases pass. ✓');
else console.log('Some cases failed — check the logic above.');
process.exit(fail > 0 ? 1 : 0);
