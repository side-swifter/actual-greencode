export const STARTER_TABS = [
  {
    id: 'cdc',
    title: 'CDC — Teens and Sleep',
    host: 'cdc.gov',
    url: 'https://www.cdc.gov/sleep/about_sleep/sleep_hygiene.html'
  },
  {
    id: 'sleepfoundation',
    title: 'Sleep Foundation — Teens and Sleep',
    host: 'sleepfoundation.org',
    url: 'https://www.sleepfoundation.org/teens-and-sleep'
  },
  {
    id: 'mayo',
    title: 'Mayo Clinic — Teen Health',
    host: 'mayoclinic.org',
    url: 'https://www.mayoclinic.org/healthy-lifestyle/tween-and-teen-health/in-depth/teens-health/art-20046157'
  },
  {
    id: 'nih',
    title: 'NIH — Screen Time Research',
    host: 'nih.gov',
    url: 'https://www.nih.gov/news-events/news-releases'
  }
];

export const PREAPPROVED_HOSTS = STARTER_TABS.map((tab) => tab.host);

export const SEARCH_HOSTS = ['google.com', 'bing.com', 'duckduckgo.com'];
export const SEARCH_LIKE_HOSTS = [...SEARCH_HOSTS, 'youtube.com', 'reddit.com'];

export const RESEARCH_HOSTS = [
  ...PREAPPROVED_HOSTS,
  'ncbi.nlm.nih.gov',
  'pubmed.ncbi.nlm.nih.gov',
  'healthline.com',
  'wikipedia.org',
  'britannica.com',
  'khanacademy.org',
  'stackoverflow.com',
  'developer.mozilla.org',
  'docs.github.com',
  'github.com'
];

export const DISTRACTING_HOSTS = [
  'youtube.com',
  'youtu.be',
  'reddit.com',
  'instagram.com',
  'tiktok.com',
  'netflix.com',
  'x.com',
  'twitter.com',
  'twitch.tv',
  'discord.com',
  'roblox.com',
  'steamcommunity.com'
];

// Words that carry no topic signal — filtered out when extracting task keywords.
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

/**
 * Pulls meaningful topic keywords from a free-text task description.
 * Makes the local relevance check task-aware without hardcoding terms.
 */
export function extractTaskTerms(taskText) {
  return String(taskText || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length >= 4 && !STOP_WORDS.has(word));
}

const ACADEMIC_TERMS = [
  'clinic',
  'study',
  'studies',
  'research',
  'facts',
  'health',
  'medical',
  'symptoms',
  'treatment',
  'source',
  'journal',
  'article',
  'statistics'
];

const DISTRACTION_TERMS = [
  'game',
  'games',
  'gaming',
  'meme',
  'memes',
  'funny',
  'movie',
  'movies',
  'netflix',
  'tiktok',
  'shorts',
  'roblox',
  'steam',
  'twitch',
  'celebrity'
];

export function normalizeUrl(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.includes('.') && !/\s/.test(raw)) return `https://${raw}`;
  return `https://www.google.com/search?q=${encodeURIComponent(raw)}`;
}

export function hostOf(input) {
  const raw = normalizeUrl(input);
  if (!raw) return '';
  try {
    return new URL(raw).hostname.replace(/^www\./, '');
  } catch {
    return raw.replace(/^https?:\/\//i, '').replace(/^www\./, '').split('/')[0];
  }
}

export function pathOf(input) {
  try {
    const url = new URL(normalizeUrl(input));
    return `${url.pathname || ''}${url.search || ''}`;
  } catch {
    return '';
  }
}

export function searchQueryOf(input) {
  return extractSearchQuery(input);
}

export function extractSearchQuery(input) {
  try {
    const url = new URL(normalizeUrl(input));
    const host = url.hostname.replace(/^www\./, '');
    const path = url.pathname || '';

    if (host === 'youtube.com') {
      if (path === '/results') return url.searchParams.get('search_query') || '';
      return url.searchParams.get('search_query') || '';
    }

    if (host === 'reddit.com') {
      if (path.includes('/search')) return url.searchParams.get('q') || '';
      return '';
    }

    if (SEARCH_HOSTS.includes(host)) {
      return url.searchParams.get('q') || url.searchParams.get('query') || url.searchParams.get('search') || '';
    }

    return url.searchParams.get('q') || url.searchParams.get('query') || url.searchParams.get('search') || '';
  } catch {
    return '';
  }
}

function isSearchLikePage(host, path, query) {
  if (!query) return false;
  if (SEARCH_HOSTS.includes(host)) return true;
  if (host === 'youtube.com' && path === '/results') return true;
  if (host === 'reddit.com' && path.includes('/search')) return true;
  return false;
}

function hostMatches(host, hosts) {
  return hosts.some((known) => host === known || host.endsWith(`.${known}`));
}

function textHasAny(text, terms) {
  const lower = String(text || '').toLowerCase();
  return terms.some((term) => lower.includes(term));
}

function relevanceResult(onTask, reason, confidence = 'medium', decisionSource = 'local_obvious_allow') {
  return {
    onTask,
    on_task: onTask,
    shouldNudge: !onTask,
    should_nudge: !onTask,
    confidence,
    reason,
    decisionSource
  };
}

/**
 * Local relevance check. Returns a verdict object or null.
 * null means "ambiguous — caller should ask the AI."
 *
 * options.task             — user's current focus task (used to extract keywords)
 * options.navigationSource — 'address_bar' | 'link_click' | 'redirect' | 'command_palette'
 */
export function checkLocalRelevance(input, approvedHosts = [], approvedUrls = [], options = {}) {
  const normalized = normalizeUrl(input);
  const host = hostOf(normalized);
  const path = pathOf(normalized);
  const query = searchQueryOf(normalized);
  const intentText = `${query} ${path}`.toLowerCase();
  const taskTerms = extractTaskTerms(options.task || '');
  const isSearchPage = isSearchLikePage(host, path, query);

  if (!host) return relevanceResult(true, '', 'high', 'approved');
  if (approvedUrls.includes(normalized)) return relevanceResult(true, 'Already approved for this session.', 'high', 'approved');
  if (isSearchPage) {
    if (taskTerms.length > 0 && textHasAny(query, taskTerms)) {
      return relevanceResult(true, 'Search looks related to the focus task.', 'high', 'local_obvious_allow');
    }
    if (textHasAny(query, DISTRACTION_TERMS)) {
      return relevanceResult(false, 'Search looks likely to pull you off task.', 'high', 'local_obvious_nudge');
    }
    if (textHasAny(query, ACADEMIC_TERMS)) {
      return relevanceResult(true, 'Search looks plausibly useful for research.', 'medium', 'local_obvious_allow');
    }
    return null;
  }
  if (hostMatches(host, approvedHosts)) return relevanceResult(true, 'Already approved for this session.', 'high', 'approved');
  if (options.navigationSource === 'redirect' && hostMatches(host, approvedHosts)) {
    return relevanceResult(true, 'Redirect from approved navigation.', 'high', 'approved');
  }

  // --- Search engine: judge the query, not just the domain ---
  if (SEARCH_HOSTS.includes(host)) {
    if (!query) return relevanceResult(true, 'Search engine allowed.', 'low', 'local_obvious_allow');
    return null; // AI handles ambiguous search queries
  }

  // --- Trusted research sources ---
  if (hostMatches(host, RESEARCH_HOSTS)) {
    if (textHasAny(intentText, DISTRACTION_TERMS) && !(taskTerms.length > 0 && textHasAny(intentText, taskTerms))) {
      return relevanceResult(false, 'This path looks unrelated to the focus task.', 'medium', 'local_obvious_nudge');
    }
    return relevanceResult(true, 'Research source allowed.', 'high', 'local_obvious_allow');
  }

  // --- Known distracting sites ---
  if (hostMatches(host, DISTRACTING_HOSTS)) {
    // URL path contains task-related terms: let AI decide (might be relevant content)
    if (taskTerms.length > 0 && textHasAny(intentText, taskTerms)) return null;
    // Homepage / top-level feed: obvious distraction
    const isRootOrFeed = !path || path === '/' ||
      /^\/(home|feed|trending|explore|discover|reels|shorts|watch_later|playlist)\b/i.test(path);
    if (isRootOrFeed) {
      return relevanceResult(false, 'This site is likely to pull attention away from the task.', 'high', 'local_obvious_nudge');
    }
    // Specific content page (a video, a thread): let AI decide
    return null;
  }

  // --- Government / academic domains: always authoritative ---
  if (/\.gov$|\.edu$/.test(host)) {
    return relevanceResult(true, 'Authoritative source allowed.', 'high', 'local_obvious_allow');
  }

  return null; // AI handles everything else
}

export function checkRelevance(input, approvedHosts = [], approvedUrls = [], options = {}) {
  return checkLocalRelevance(input, approvedHosts, approvedUrls, options) || {
    onTask: true,
    on_task: true,
    shouldNudge: false,
    should_nudge: false,
    confidence: 'low',
    reason: 'Allowed by fallback.',
    decisionSource: 'fallback_allow'
  };
}
