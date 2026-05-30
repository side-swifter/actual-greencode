const { app, BrowserWindow, Menu, ipcMain } = require('electron');
const path = require('path');

const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL;
const AIML_API_KEY = 'a36929576c15b8fdf7125bf2f8d8ecdc';
const AIML_API_URL = 'https://api.aimlapi.com/v1/chat/completions';

let mainWindow = null;

function sendBrowserCommand(command) {
  mainWindow?.webContents.send('browser:command', command);
}

function extractJson(content) {
  const text = String(content || '').trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1];
  const candidate = fenced || text.match(/\{[\s\S]*\}/)?.[0] || text.match(/\[[\s\S]*\]/)?.[0] || text;
  return JSON.parse(candidate);
}

function normalizeGeneratedUrl(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.includes('.') && !/\s/.test(raw)) return `https://${raw}`;
  return '';
}

function hostOf(input) {
  try {
    return new URL(input).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function googleSearchUrl(query) {
  return `https://www.google.com/search?q=${encodeURIComponent(String(query || '').trim())}`;
}

function searchQueryOf(url) {
  try {
    return new URL(url).searchParams.get('q') || '';
  } catch {
    return '';
  }
}

function isGoogleSearch(url) {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, '') === 'google.com' && parsed.pathname === '/search';
  } catch {
    return false;
  }
}

function isSiteSpecificSearch(url) {
  return /\bsite:[^\s]+/i.test(searchQueryOf(url));
}

function tabIntentKey(tab) {
  return String(tab?.type || tab?.title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 3 && !['chemistry', 'practice', 'review', 'guide', 'official'].includes(word))
    .slice(0, 4)
    .join(' ');
}

function taskLooksLike(task, patterns) {
  const text = String(task || '').toLowerCase();
  return patterns.some((pattern) => pattern.test(text));
}

function slugify(input, fallback = 'group') {
  const slug = String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  return slug || fallback;
}

function validateTabGroups(groups, tabs) {
  const tabIds = new Set((tabs || []).map((tab) => tab.id).filter(Boolean));
  const used = new Set();
  const clean = [];

  if (!Array.isArray(groups) || tabIds.size === 0) {
    return { ok: false, groups: [] };
  }

  groups.forEach((group, index) => {
    const ids = Array.isArray(group?.tabIds) ? group.tabIds : [];
    const nextIds = [];
    ids.forEach((id) => {
      if (!tabIds.has(id) || used.has(id)) return;
      used.add(id);
      nextIds.push(id);
    });
    if (nextIds.length === 0) return;
    const name = String(group?.name || `Group ${index + 1}`).trim().slice(0, 32);
    clean.push({
      id: slugify(group?.id || name, `group-${index + 1}`),
      name: name || `Group ${index + 1}`,
      emoji: String(group?.emoji || '').trim().slice(0, 4),
      tabIds: nextIds,
      collapsed: Boolean(group?.collapsed)
    });
  });

  const missing = [...tabIds].filter((id) => !used.has(id));
  if (missing.length > 0) {
    clean.push({
      id: 'unsorted',
      name: 'Unsorted',
      emoji: '',
      tabIds: missing,
      collapsed: false
    });
  }

  return {
    ok: clean.length > 0 && clean.reduce((count, group) => count + group.tabIds.length, 0) === tabIds.size,
    groups: clean
  };
}

function isKnownStableUrl(url, host) {
  try {
    const { pathname } = new URL(url);
    if (pathname === '/' || pathname === '') return true;
    if (host === 'apcentral.collegeboard.org' && /^\/courses\//.test(pathname)) return true;
    if (host === 'khanacademy.org' && pathname.startsWith('/science/')) return true;
    if (host === 'collegeboard.org' && /^\/ap-students\/ap-courses\//.test(pathname)) return true;
    if (host === 'apstudents.collegeboard.org' && /^\/courses\//.test(pathname)) return true;
    if (host === 'wikipedia.org' && pathname.startsWith('/wiki/')) return true;
    if (host === 'developer.mozilla.org' && pathname.startsWith('/en-US/docs/')) return true;
    if (host.endsWith('.gov') || host.endsWith('.edu')) return pathname.split('/').filter(Boolean).length <= 3;
    return false;
  } catch {
    return false;
  }
}

function looksRiskyGeneratedUrl(url, host) {
  try {
    const parsed = new URL(url);
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (isKnownStableUrl(url, host)) return false;
    if (parsed.search && parsed.search.length > 90) return true;
    if (/%[0-9A-F]{2}/i.test(parsed.pathname) && parts.length > 2) return true;
    if (parts.length >= 4) return true;
    if (/\.(pdf|docx?|pptx?|aspx|php)$/i.test(parsed.pathname)) return true;
    if (/(article|resource|resources|uploads|wp-content|files|download|documents|media)\//i.test(parsed.pathname)) return true;
    return parts.length >= 2 && /(collegeboard|nih|cdc|mayoclinic|fiveable|quizlet)/i.test(host);
  } catch {
    return true;
  }
}

function safeWorkspaceUrl({ task, title, url, host }) {
  const repairQuery = [task, title, host && `site:${host}`].filter(Boolean).join(' ');
  const repairSearchUrl = googleSearchUrl(repairQuery);

  console.info('[AutoTabs] validating URL', { title, url, host });
  if (!url || !host || looksRiskyGeneratedUrl(url, host)) {
    console.info('[AutoTabs] repaired risky URL to search', { from: url, to: repairSearchUrl });
    return { url: repairSearchUrl, repairSearchUrl };
  }

  return { url, repairSearchUrl };
}

function knownAnchorTabs(task) {
  const anchors = [];
  const lower = String(task || '').toLowerCase();

  if (taskLooksLike(lower, [/\bap\s*chem/, /ap chemistry/, /chemistry test/])) {
    anchors.push(
      {
        title: 'College Board AP Chemistry',
        url: 'https://apcentral.collegeboard.org/courses/ap-chemistry',
        type: 'official',
        reason: 'Official AP Chemistry course and exam source.'
      },
      {
        title: 'Khan Academy AP Chemistry',
        url: 'https://www.khanacademy.org/science/ap-chemistry',
        type: 'reference',
        reason: 'Structured AP Chemistry lessons and explanations.'
      },
      {
        title: 'ChemCollective',
        url: 'https://chemcollective.org/',
        type: 'tool',
        reason: 'Interactive chemistry practice and virtual labs.'
      },
      {
        title: 'College Board AP Chemistry FRQ practice',
        url: googleSearchUrl(`${task} FRQ practice site:collegeboard.org`),
        type: 'practice',
        reason: 'Finds official AP Chemistry free-response practice.'
      }
    );
  } else if (taskLooksLike(lower, [/\bap\s*world/, /world history/])) {
    anchors.push(
      {
        title: 'College Board AP World History',
        url: 'https://apcentral.collegeboard.org/courses/ap-world-history',
        type: 'official',
        reason: 'Official AP World History course and exam source.'
      },
      {
        title: 'Khan Academy World History Project',
        url: 'https://www.khanacademy.org/humanities/whp-origins',
        type: 'reference',
        reason: 'Structured world history learning resource.'
      },
      {
        title: 'AP World practice on College Board',
        url: googleSearchUrl(`${task} practice questions site:collegeboard.org`),
        type: 'practice',
        reason: 'Finds official AP World practice materials.'
      }
    );
  } else if (taskLooksLike(lower, [/vex/, /robotics/, /autonomous/])) {
    anchors.push(
      {
        title: 'VEX Library',
        url: 'https://kb.vex.com/',
        type: 'docs',
        reason: 'Official VEX documentation and build/programming guidance.'
      },
      {
        title: 'PROS Documentation',
        url: 'https://pros.cs.purdue.edu/v5/',
        type: 'docs',
        reason: 'PROS V5 programming documentation.'
      },
      {
        title: 'VEX Forum autonomous examples',
        url: googleSearchUrl(`${task} autonomous routine site:vexforum.com`),
        type: 'search',
        reason: 'Finds community examples and troubleshooting threads.'
      }
    );
  } else if (taskLooksLike(lower, [/electron/, /cmd\s*w/, /command\+w/, /keyboard shortcut/, /javascript|react|node|api|coding|debug/])) {
    anchors.push(
      {
        title: 'Electron Keyboard Shortcuts',
        url: 'https://www.electronjs.org/docs/latest/tutorial/keyboard-shortcuts',
        type: 'docs',
        reason: 'Official Electron shortcut handling docs.'
      },
      {
        title: 'Electron Menu docs',
        url: 'https://www.electronjs.org/docs/latest/api/menu',
        type: 'docs',
        reason: 'Official Electron menu and accelerator reference.'
      },
      {
        title: 'MDN KeyboardEvent',
        url: 'https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent',
        type: 'reference',
        reason: 'Browser keyboard event reference.'
      }
    );
  }

  return anchors;
}

function tabFromCandidate(tab, index, task) {
  const url = normalizeGeneratedUrl(tab?.url);
  const host = hostOf(url);
  const title = String(tab?.title || host || '').trim();
  const type = ['official', 'practice', 'reference', 'search', 'tool', 'docs'].includes(tab?.type)
    ? tab.type
    : 'reference';
  const reason = String(tab?.reason || '').trim();
  if (!title) return null;

  const safe = safeWorkspaceUrl({ task, title, url, host });
  if (!safe.url) return null;

  return {
    id: `ai-${Date.now()}-${index}`,
    title: title.slice(0, 90),
    host: hostOf(safe.url),
    url: safe.url,
    type,
    originalUrl: url,
    originalTitle: title,
    repairSearchUrl: safe.repairSearchUrl,
    autoGenerated: true,
    reason: reason.slice(0, 160)
  };
}

function isGenericSearchTab(tab, task) {
  if (!isGoogleSearch(tab.url)) return false;
  if (isSiteSpecificSearch(tab.url)) return false;
  const query = searchQueryOf(tab.url).toLowerCase();
  const cleanTask = String(task || '').toLowerCase();
  return !query || query === cleanTask || !/\bsite:/i.test(query);
}

function mixScore(tab, task) {
  if (isGenericSearchTab(tab, task)) return 1;
  if (isSiteSpecificSearch(tab.url)) return 2;
  if (['official', 'docs', 'practice', 'tool', 'reference'].includes(tab.type)) return 4;
  return 3;
}

function validateWorkspaceTabs(rawTabs, task) {
  if (!Array.isArray(rawTabs)) return [];

  const anchors = knownAnchorTabs(task);
  const candidates = [...anchors, ...rawTabs]
    .map((tab, index) => tabFromCandidate(tab, index, task))
    .filter(Boolean)
    .sort((a, b) => mixScore(b, task) - mixScore(a, task));

  const selected = [];
  const seenUrls = new Set();
  const seenIntents = new Set();
  const hostCounts = new Map();
  let genericSearchCount = 0;
  let totalSearchCount = 0;

  for (const tab of candidates) {
    const genericSearch = isGenericSearchTab(tab, task);
    const anySearch = isGoogleSearch(tab.url);
    const intent = tabIntentKey(tab);
    const hostCount = hostCounts.get(tab.host) || 0;

    if (seenUrls.has(tab.url)) continue;
    if (intent && seenIntents.has(intent)) continue;
    if (genericSearch && genericSearchCount >= 1) continue;
    if (anySearch && totalSearchCount >= 2) continue;
    if (hostCount >= 1 && !['practice', 'docs'].includes(tab.type)) continue;
    if (hostCount >= 2) continue;

    selected.push(tab);
    seenUrls.add(tab.url);
    if (intent) seenIntents.add(intent);
    hostCounts.set(tab.host, hostCount + 1);
    if (genericSearch) genericSearchCount += 1;
    if (anySearch) totalSearchCount += 1;
    if (selected.length >= 6) break;
  }

  if (!selected.some((tab) => isGenericSearchTab(tab, task)) && totalSearchCount < 2) {
    const generic = tabFromCandidate({
      title: 'Search the web',
      url: googleSearchUrl(task),
      type: 'search',
      reason: 'Broad search for current context.'
    }, 98, task);
    if (generic && !seenUrls.has(generic.url)) selected.push(generic);
  }

  const usefulDirectCount = selected.filter((tab) => !isGoogleSearch(tab.url)).length;
  const genericCount = selected.filter((tab) => isGenericSearchTab(tab, task)).length;
  const searchCount = selected.filter((tab) => isGoogleSearch(tab.url)).length;

  if (selected.length < 3 || usefulDirectCount < 2 || genericCount > 1 || searchCount > 2) {
    console.info('[AutoTabs] rejected weak workspace mix', {
      selected: selected.map((tab) => ({ title: tab.title, url: tab.url, type: tab.type })),
      usefulDirectCount,
      genericCount,
      searchCount
    });
    return [];
  }

  return selected.slice(0, 6);
}

function installAppMenu() {
  const template = [
    {
      label: 'Cognify',
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'File',
      submenu: [
        { label: 'New Tab', accelerator: 'CmdOrCtrl+T', click: () => sendBrowserCommand('new-tab') },
        { label: 'Close Tab', accelerator: 'CmdOrCtrl+W', click: () => sendBrowserCommand('close-tab') }
      ]
    },
    {
      label: 'Navigate',
      submenu: [
        { label: 'Focus Address Bar', accelerator: 'CmdOrCtrl+L', click: () => sendBrowserCommand('focus-address') },
        { label: 'Reload Tab', accelerator: 'CmdOrCtrl+R', click: () => sendBrowserCommand('reload') },
        { label: 'Back', accelerator: 'CmdOrCtrl+[', click: () => sendBrowserCommand('back') },
        { label: 'Forward', accelerator: 'CmdOrCtrl+]', click: () => sendBrowserCommand('forward') },
        { label: 'Back', accelerator: 'Alt+Left', visible: false, click: () => sendBrowserCommand('back') },
        { label: 'Forward', accelerator: 'Alt+Right', visible: false, click: () => sendBrowserCommand('forward') },
        { label: 'Next Tab', accelerator: 'Control+Tab', click: () => sendBrowserCommand('next-tab') },
        { label: 'Previous Tab', accelerator: 'Control+Shift+Tab', click: () => sendBrowserCommand('prev-tab') },
        { label: 'Next Tab', accelerator: 'CmdOrCtrl+Alt+Right', visible: false, click: () => sendBrowserCommand('next-tab') },
        { label: 'Previous Tab', accelerator: 'CmdOrCtrl+Alt+Left', visible: false, click: () => sendBrowserCommand('prev-tab') },
        { label: 'Command Palette', accelerator: 'CmdOrCtrl+K', click: () => sendBrowserCommand('command-palette') },
        { label: 'Toggle Parked List', accelerator: 'CmdOrCtrl+Shift+P', click: () => sendBrowserCommand('toggle-parked') },
        { type: 'separator' },
        ...Array.from({ length: 9 }, (_value, index) => ({
          label: `Tab ${index + 1}`,
          accelerator: `CmdOrCtrl+${index + 1}`,
          click: () => sendBrowserCommand(`tab-${index + 1}`)
        }))
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    }
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function judgeRelevance({
  currentFocusTask,
  currentTask,
  attemptedUrl,
  attemptedHost,
  attemptedPath,
  searchQuery,
  navigationSource,
  attemptedTitle,
  activeTabUrl,
  approvedHosts,
  approvedUrls
}) {
  try {
    const response = await fetch(AIML_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${AIML_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0,
        messages: [
          {
            role: 'system',
            content:
              'You are Cognify’s focus relevance judge. Your job is to decide whether a browser navigation is related to the user’s current focus task. Be helpful, not overprotective. Do not block broad research just because the exact words do not match. For search engines, judge the search query, not the domain. Allow credible sources, school/research pages, documentation, and searches that could reasonably help the task. Nudge entertainment/social/gaming/content feeds unless clearly related. If uncertain and the site is not obviously distracting, allow it. Return ONLY JSON: {"on_task": boolean, "confidence": "high" | "medium" | "low", "reason": string, "should_nudge": boolean}. on_task true means allow without modal. should_nudge true means show the soft blocker. If confidence is low, prefer allow unless host is clearly distracting. Never use shame language. Never say blocked. The user can override.'
          },
          {
            role: 'user',
            content:
              `Current focus task: ${currentFocusTask || currentTask || ''}\n` +
              `Attempted URL: ${attemptedUrl || ''}\n` +
              `Host: ${attemptedHost || ''}\n` +
              `Path: ${attemptedPath || ''}\n` +
              `Search query if any: ${searchQuery || ''}\n` +
              `Navigation source: ${navigationSource || ''}\n` +
              `Active tab URL: ${activeTabUrl || ''}\n` +
              `Attempted title: ${attemptedTitle || ''}\n` +
              `Approved hosts: ${JSON.stringify(approvedHosts || [])}\n` +
              `Approved URLs: ${JSON.stringify(approvedUrls || [])}`
          }
        ]
      })
    });

    if (!response.ok) throw new Error(`AI relevance failed: ${response.status}`);
    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content || '';
    const jsonText = content.match(/\{[\s\S]*\}/)?.[0] || content;
    const parsed = JSON.parse(jsonText);
    return {
      on_task: Boolean(parsed.on_task),
      should_nudge: Boolean(parsed.should_nudge),
      confidence: ['high', 'medium', 'low'].includes(parsed.confidence) ? parsed.confidence : 'low',
      reason: String(parsed.reason || 'AI relevance decision.')
    };
  } catch (error) {
    console.warn('[cognify] AI relevance unavailable:', error.message);
    return { on_task: null, should_nudge: false, confidence: 'low', reason: 'AI relevance unavailable.' };
  }
}

async function generateWorkspaceTabs(task) {
  const focusTask = String(task || '').trim();
  if (!focusTask) {
    return { ok: false, error: 'Missing focus task.' };
  }

  try {
    const response = await fetch(AIML_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${AIML_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0.2,
        messages: [
          {
            role: 'system',
            content:
              'You are not making a list of searches. You are building a workspace mix for Cognify. Return ONLY JSON with this exact shape: {"clean_task":"short normalized task","current_step":"what the user should do first","tabs":[{"title":"short title","url":"https://stable-url-or-search.example/","type":"official|practice|reference|search|tool|docs","reason":"why this tab has a distinct role"}]}. Generate 4 to 6 tabs. At most one tab may be a generic Google search. At most two tabs may be any Google search URL total. Prefer direct reliable sources and stable official root/category pages. Use direct URLs only when they are well-known and stable. If exact deep URL is uncertain, use a site-specific Google search, not a generic search. Do not create multiple tabs with the same host unless they serve clearly different purposes. Avoid duplicate intent. School/test prep: official exam source, practice/past exams, explanation lessons, overview/study guide, one broad search only if useful. Coding: official docs, API/reference docs, GitHub/example or docs, troubleshooting/search, package/tool docs. Robotics/VEX: official VEX docs, PROS/VEXcode docs if relevant, forum/site search, example/tutorial, one broad search. Do not invent paths.'
          },
          {
            role: 'user',
            content: `Focus task: ${focusTask}`
          }
        ]
      })
    });

    if (!response.ok) throw new Error(`AI workspace failed: ${response.status}`);
    const data = await response.json();
    const parsed = extractJson(data?.choices?.[0]?.message?.content || '');
    const tabs = validateWorkspaceTabs(parsed?.tabs || parsed, focusTask);
    console.info('[AutoTabs] AI tabs generated', tabs.map((tab) => ({ title: tab.title, url: tab.url })));

    if (tabs.length < 3) {
      return { ok: false, error: 'AI returned too few valid tabs.' };
    }

    return { ok: true, tabs };
  } catch (error) {
    console.warn('[cognify] AI workspace unavailable:', error.message);
    return { ok: false, error: 'Could not build workspace.' };
  }
}

async function organizeTabsWithAI(payload = {}) {
  const tabs = Array.isArray(payload.tabs) ? payload.tabs.filter((tab) => tab?.id) : [];
  if (tabs.length === 0) return { ok: false, error: 'No tabs to organize.' };

  if (tabs.length < 3) {
    return {
      ok: true,
      groups: [{
        id: 'current-tabs',
        name: 'Current tabs',
        emoji: '',
        tabIds: tabs.map((tab) => tab.id),
        collapsed: false
      }]
    };
  }

  try {
    const response = await fetch(AIML_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${AIML_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0.1,
        messages: [
          {
            role: 'system',
            content:
              'You are Cognify’s tab organizer. Your job is to organize the user’s currently open browser tabs into clear, useful folders. Return ONLY valid JSON. No markdown. No explanation. Rules: Use only the tabs provided. Do not invent tabs. Every tab id must appear exactly once. Create 2-6 folders depending on the number and type of tabs. If there are fewer than 3 tabs, return one folder called "Current tabs." Folder names should be short and useful. Prefer task/topic grouping over website grouping. If the user has a current focus task, organize around that task. Separate distracting or parked-like tabs if they exist. Do not create random school placeholder folders. Do not create empty folders. Do not create useless one-tab folders unless the tab is genuinely separate. Keep folder names human and simple. Output JSON: {"groups":[{"id":"safe-slug","name":"Practice","emoji":"","tabIds":["tab_1","tab_2"]}]}'
          },
          {
            role: 'user',
            content: JSON.stringify({
              current_task: payload.currentTask || payload.current_task || '',
              mode: payload.mode === 'regular' ? 'regular' : 'focus',
              tabs: tabs.map((tab) => ({
                id: tab.id,
                title: tab.title || '',
                url: tab.url || '',
                host: tab.host || hostOf(tab.url || '')
              }))
            })
          }
        ]
      })
    });

    if (!response.ok) throw new Error(`AI organize failed: ${response.status}`);
    const data = await response.json();
    const parsed = extractJson(data?.choices?.[0]?.message?.content || '');
    const validated = validateTabGroups(parsed?.groups, tabs);
    if (!validated.ok) return { ok: false, error: 'Invalid tab organization.' };
    return { ok: true, groups: validated.groups };
  } catch (error) {
    console.warn('[cognify] AI tab organizer unavailable:', error.message);
    return { ok: false, error: 'Could not organize tabs.' };
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 880,
    minWidth: 1040,
    minHeight: 680,
    frame: false,
    titleBarStyle: 'hidden',
    trafficLightPosition: { x: 18, y: 18 },
    backgroundColor: '#F4F4F6',
    icon: path.join(__dirname, '..', '..', 'media', 'logo w bg.png'),
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true
    }
  });

  if (DEV_SERVER_URL) mainWindow.loadURL(DEV_SERVER_URL);
  else mainWindow.loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'));
}

app.whenReady().then(() => {
  app.setName('Cognify');
  installAppMenu();
  ipcMain.handle('workspace:generate', (_event, task) => generateWorkspaceTabs(task));
  ipcMain.handle('relevance:judge', (_event, payload) => judgeRelevance(payload));
  ipcMain.handle('ai:organize-tabs', (_event, payload) => organizeTabsWithAI(payload));
  ipcMain.on('window:minimize', () => mainWindow?.minimize());
  ipcMain.on('window:maximize', () => {
    if (mainWindow?.isMaximized()) mainWindow.unmaximize();
    else mainWindow?.maximize();
  });
  ipcMain.on('window:close', () => mainWindow?.close());
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
