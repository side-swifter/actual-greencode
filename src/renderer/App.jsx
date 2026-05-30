import React, { useEffect, useRef, useState } from 'react';
import OffTrackNudge from './components/OffTrackNudge.jsx';
import Home from './screens/Home.jsx';
import Settings from './screens/Settings.jsx';
import BuildingWorkspace from './screens/BuildingWorkspace.jsx';
import FocusBrowser from './screens/FocusBrowser.jsx';
import TaskComplete from './screens/TaskComplete.jsx';
import { checkLocalRelevance, hostOf, normalizeUrl, pathOf, searchQueryOf, SEARCH_HOSTS } from './lib/workspace.js';
import { createSession, loadSessions, loadSettings, saveSession, saveSettings, sanitizeDotPath, sanitizeTabGroups, sanitizeTabs } from './lib/sessions.js';

// State machine: intake -> building -> browser -> complete.
export default function App() {
  const [screen, setScreen] = useState('home');
  const [mode, setMode] = useState('focus');
  const [task, setTask] = useState('');
  const [workspaceTabs, setWorkspaceTabs] = useState([]);
  const [activeTabId, setActiveTabId] = useState('');
  const [workspaceFailed, setWorkspaceFailed] = useState(false);
  const [workspaceAttempt, setWorkspaceAttempt] = useState(0);
  const [parked, setParked] = useState([]);
  const [approved, setApproved] = useState([]);
  const [approvedUrls, setApprovedUrls] = useState([]);
  const [dotPath, setDotPath] = useState([]);
  const [dotPathActiveNodeId, setDotPathActiveNodeId] = useState('');
  const [sessions, setSessions] = useState(() => loadSessions());
  const [settings, setSettings] = useState(() => loadSettings());
  const [currentSession, setCurrentSession] = useState(null);
  const [nudge, setNudge] = useState(null); // { host, url, reason }
  const [parkedToast, setParkedToast] = useState(false);
  const toastTimer = useRef(null);
  const pendingNavigation = useRef(null);
  const latestTabs = useRef([]);
  const saveTimer = useRef(null);
  const dotPathOrder = useRef(0);
  const lastDotPathByTab = useRef(new Map());
  const currentDotPathNodeByTab = useRef(new Map());
  const dotPathDedupe = useRef(new Map());

  function handleStart(value) {
    const session = createSession({ mode: 'focus', task: value });
    dotPathOrder.current = session.dotPath?.length || 0;
    setCurrentSession(session);
    setSessions(saveSession(session));
    setMode('focus');
    setTask(value);
    setWorkspaceTabs([]);
    latestTabs.current = [];
    setActiveTabId('');
    setWorkspaceFailed(false);
    setWorkspaceAttempt((attempt) => attempt + 1);
    setApproved([]);
    setApprovedUrls([]);
    setDotPath(session.dotPath || []);
    setDotPathActiveNodeId(session.dotPathActiveNodeId || session.dotPath?.[0]?.id || '');
    lastDotPathByTab.current = new Map();
    currentDotPathNodeByTab.current = new Map();
    dotPathDedupe.current = new Map();
    setScreen(settings.autoGenerateTabs ? 'building' : 'browser');
  }

  useEffect(() => {
    if (screen !== 'building') return;
    let cancelled = false;

    async function buildWorkspace() {
      setWorkspaceFailed(false);
      const result = await window.cognify?.workspace?.generate?.(task);
      if (cancelled) return;

      if (result?.ok && Array.isArray(result.tabs) && result.tabs.length >= 3) {
        setWorkspaceTabs(result.tabs);
        latestTabs.current = result.tabs;
        setActiveTabId(result.tabs[0]?.id || '');
        setApproved(result.tabs.map((tab) => tab.host).filter(Boolean));
        setApprovedUrls(result.tabs.map((tab) => tab.url).filter(Boolean));
        updateCurrentSession({
          tabs: result.tabs,
          activeTabId: result.tabs[0]?.id || '',
          activeTabUrl: result.tabs[0]?.url || '',
          approvedHosts: result.tabs.map((tab) => tab.host).filter(Boolean),
          approvedUrls: result.tabs.map((tab) => tab.url).filter(Boolean)
        });
        setTimeout(() => {
          if (!cancelled) setScreen('browser');
        }, 900);
        return;
      }

      setWorkspaceTabs([]);
      setApproved([]);
      setApprovedUrls([]);
      setWorkspaceFailed(true);
    }

    buildWorkspace();
    return () => {
      cancelled = true;
    };
  }, [screen, task, workspaceAttempt]);

  useEffect(() => {
    function handleEscape(event) {
      if (event.key === 'Escape' && nudge) {
        event.preventDefault();
        closeNudge();
      }
    }

    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [nudge]);

  async function requestNavigation(input, onAllowed, context = {}) {
    const url = normalizeUrl(input);
    const host = hostOf(url);
    const navigationSource = context.navigationSource || 'address_bar';
    const searchQuery = context.searchQuery || searchQueryOf(url);

    if (mode === 'regular' || !settings.focusGuard || navigationSource === 'auto_tab') {
      onAllowed(url);
      return true;
    }

    const localVerdict = checkLocalRelevance(url, approved, approvedUrls, {
      navigationSource,
      task
    });
    const aiVerdict = localVerdict || await window.cognify?.relevance?.judge?.({
      currentFocusTask: task,
      currentTask: task,
      attemptedUrl: url,
      attemptedHost: host,
      attemptedPath: pathOf(url),
      searchQuery,
      attemptedTitle: context.attemptedTitle || '',
      activeTabUrl: context.activeTabUrl || '',
      navigationSource,
      approvedHosts: approved,
      approvedUrls
    });
    const verdict = aiVerdict?.on_task === null
      ? { on_task: true, should_nudge: false, confidence: 'low', reason: 'Allowed because AI relevance is unavailable.' }
      : aiVerdict || { on_task: true, should_nudge: false, confidence: 'low', reason: 'Allowed because no relevance service is available.' };
    const onTask = 'onTask' in verdict ? verdict.onTask : verdict.on_task;
    const shouldNudge = 'should_nudge' in verdict ? verdict.should_nudge : !onTask;

    if (onTask || !shouldNudge) {
      if (!SEARCH_HOSTS.includes(host)) {
        setApproved((a) => (a.includes(host) ? a : [...a, host]));
      }
      setApprovedUrls((urls) => (urls.includes(url) ? urls : [...urls, url]));
      onAllowed(url);
      return true;
    }
    pendingNavigation.current = { host, url, onAllowed, navigationSource, searchQuery };
    setNudge({
      host,
      url,
      searchQuery,
      navigationSource,
      reason: verdict.reason || 'Off-task site for this research session.'
    });
    return false;
  }

  function parkIt() {
    if (!nudge) return;
    setParked((p) => {
      const next = p.some((x) => x.url === nudge.url)
        ? p
        : [...p, { host: nudge.host, url: nudge.url, query: nudge.searchQuery, reason: nudge.reason }];
      updateCurrentSession({ parked: next });
      return next;
    });
    pendingNavigation.current = null;
    setNudge(null);
    clearTimeout(toastTimer.current);
    setParkedToast(true);
    toastTimer.current = setTimeout(() => setParkedToast(false), 2800);
  }

  function allowIt() {
    const pending = pendingNavigation.current;
    if (!nudge || !pending) return;
    if (!SEARCH_HOSTS.includes(pending.host)) {
      setApproved((a) => (a.includes(pending.host) ? a : [...a, pending.host]));
    }
    setApprovedUrls((urls) => (urls.includes(pending.url) ? urls : [...urls, pending.url]));
    pending.onAllowed(pending.url);
    pendingNavigation.current = null;
    setNudge(null);
  }

  function closeNudge() {
    pendingNavigation.current = null;
    setNudge(null);
  }

  function restart() {
    setScreen('home');
    setTask('');
    setWorkspaceTabs([]);
    setWorkspaceFailed(false);
    setWorkspaceAttempt(0);
    setParked([]);
    setApproved([]);
    setApprovedUrls([]);
    setDotPath([]);
    setDotPathActiveNodeId('');
    lastDotPathByTab.current = new Map();
    pendingNavigation.current = null;
  }

  function updateCurrentSession(patch) {
    setCurrentSession((session) => {
      if (!session) return session;
      const nextTabs = patch.tabs ? sanitizeTabs(patch.tabs) : session.tabs;
      const hasActiveUrl = Object.prototype.hasOwnProperty.call(patch, 'activeTabUrl');
      const next = {
        ...session,
        ...patch,
        tabs: nextTabs,
        activeTabUrl: hasActiveUrl
          ? patch.activeTabUrl
          : nextTabs.find((tab) => tab.id === patch.activeTabId)?.url || session.activeTabUrl,
        dotPath: patch.dotPath ? sanitizeDotPath(patch.dotPath) : session.dotPath || [],
        dotPathActiveNodeId: patch.dotPathActiveNodeId || session.dotPathActiveNodeId || '',
        tabGroups: Object.prototype.hasOwnProperty.call(patch, 'tabGroups')
          ? sanitizeTabGroups(patch.tabGroups, nextTabs)
          : sanitizeTabGroups(session.tabGroups || [], nextTabs),
        tabsOrganized: Object.prototype.hasOwnProperty.call(patch, 'tabsOrganized')
          ? Boolean(patch.tabsOrganized)
          : Boolean(session.tabsOrganized),
        parked: patch.parked || session.parked,
        approvedHosts: patch.approvedHosts || approved,
        approvedUrls: patch.approvedUrls || approvedUrls
      };
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        setSessions(saveSession(next));
      }, 200);
      return next;
    });
  }

  function handleBrowserStateChange({ tabs, activeTabId: nextActiveTabId, tabGroups, tabsOrganized }) {
    latestTabs.current = tabs;
    setActiveTabId(nextActiveTabId || '');
    const activeUrl = tabs.find((tab) => tab.id === nextActiveTabId)?.url || '';
    const matchingNode = activeUrl ? findDotPathNodeByUrl(activeUrl) : null;
    if (matchingNode) setDotPathActiveNodeId(matchingNode.id);
    updateCurrentSession({
      tabs,
      activeTabId: nextActiveTabId || '',
      activeTabUrl: activeUrl,
      parked,
      dotPath,
      dotPathActiveNodeId: matchingNode?.id || dotPathActiveNodeId,
      tabGroups,
      tabsOrganized,
      approvedHosts: approved,
      approvedUrls
    });
  }

  function startRegular() {
    const session = createSession({ mode: 'regular', task: '', tabs: [] });
    setCurrentSession(session);
    setSessions(saveSession(session));
    setMode('regular');
    setTask('');
    setWorkspaceTabs([]);
    latestTabs.current = [];
    setActiveTabId('');
    setParked([]);
    setApproved([]);
    setApprovedUrls([]);
    setDotPath([]);
    setDotPathActiveNodeId('');
    dotPathOrder.current = 0;
    lastDotPathByTab.current = new Map();
    currentDotPathNodeByTab.current = new Map();
    dotPathDedupe.current = new Map();
    setNudge(null);
    pendingNavigation.current = null;
    setScreen('browser');
  }

  function reopenSession(session) {
    setCurrentSession(session);
    setMode(session.mode || 'focus');
    setTask(session.task || '');
    setWorkspaceTabs(session.tabs || []);
    latestTabs.current = session.tabs || [];
    const restoredActiveId =
      session.activeTabId ||
      session.tabs?.find((tab) => tab.url === session.activeTabUrl)?.id ||
      session.tabs?.[0]?.id ||
      '';
    setActiveTabId(restoredActiveId);
    setParked(session.parked || []);
    setApproved(session.approvedHosts || []);
    setApprovedUrls(session.approvedUrls || []);
    setDotPath(sanitizeDotPath(session.dotPath || []));
    setDotPathActiveNodeId(session.dotPathActiveNodeId || session.dotPath?.[0]?.id || '');
    dotPathOrder.current = (session.dotPath || []).length;
    lastDotPathByTab.current = new Map(
      (session.dotPath || [])
        .filter((step) => step.tabId && step.url)
        .map((step) => [step.tabId, step.url])
    );
    currentDotPathNodeByTab.current = new Map(
      (session.dotPath || [])
        .filter((step) => step.tabId && step.url)
        .map((step) => [step.tabId, step.id])
    );
    dotPathDedupe.current = new Map();
    setNudge(null);
    pendingNavigation.current = null;
    setScreen('browser');
  }

  function goHome() {
    if (currentSession) {
      setSessions(saveSession({
        ...currentSession,
        tabs: latestTabs.current,
        activeTabId,
        activeTabUrl: latestTabs.current.find((tab) => tab.id === activeTabId)?.url || '',
        parked,
        dotPath,
        dotPathActiveNodeId,
        approvedHosts: approved,
        approvedUrls
      }));
    }
    setScreen('home');
    setNudge(null);
    pendingNavigation.current = null;
  }

  function openSettings() {
    if (currentSession) {
      setSessions(saveSession({
        ...currentSession,
        tabs: latestTabs.current,
        activeTabId,
        activeTabUrl: latestTabs.current.find((tab) => tab.id === activeTabId)?.url || '',
        parked,
        dotPath,
        dotPathActiveNodeId,
        approvedHosts: approved,
        approvedUrls
      }));
    }
    setNudge(null);
    pendingNavigation.current = null;
    setScreen('settings');
  }

  function handleSettingsChange(nextSettings) {
    const saved = saveSettings(nextSettings);
    setSettings(saved);
  }

  function finishSession() {
    if (currentSession) {
      setSessions(saveSession({
        ...currentSession,
        tabs: latestTabs.current,
        activeTabId,
        activeTabUrl: latestTabs.current.find((tab) => tab.id === activeTabId)?.url || '',
        parked,
        dotPath,
        dotPathActiveNodeId,
        approvedHosts: approved,
        approvedUrls: approvedUrls
      }));
    }
    setScreen('home');
  }

  function recordDotPathStep(step) {
    if (mode !== 'focus' || !currentSession?.id || !step?.url || step.url === 'about:blank') return;
    if (dedupeDotPathEvent(step.url, step.tabId)) return;

    setDotPath((current) => {
      const last = current[current.length - 1];
      if (last?.url === step.url && last?.tabId === step.tabId) return current;
      const root = current.find((node) => node.navigationSource === 'task_start') || current[0];
      const parentId = step.parentId || (
        step.navigationSource === 'auto_tab'
          ? root?.id || ''
          : currentDotPathNodeByTab.current.get(step.tabId) || root?.id || ''
      );

      const nextStep = {
        id: `dot-${Date.now()}-${Math.random().toString(16).slice(2)}`,
        tabId: step.tabId || '',
        title: step.title || step.host || step.url,
        url: step.url,
        host: step.host || hostOf(step.url),
        timestamp: new Date().toISOString(),
        order: dotPathOrder.current,
        sessionId: currentSession.id,
        parentId,
        navigationSource: step.navigationSource || ''
      };
      dotPathOrder.current += 1;
      lastDotPathByTab.current.set(nextStep.tabId, nextStep.url);
      currentDotPathNodeByTab.current.set(nextStep.tabId, nextStep.id);
      setDotPathActiveNodeId(nextStep.id);
      const next = sanitizeDotPath([...current, nextStep]);
      updateCurrentSession({ dotPath: next, dotPathActiveNodeId: nextStep.id });
      return next;
    });
  }

  function dedupeDotPathEvent(url, tabId) {
    const key = `${tabId}:${normalizeUrl(url)}`;
    const now = Date.now();
    const last = dotPathDedupe.current.get(key);
    dotPathDedupe.current.set(key, now);
    return Boolean(last && now - last < 3000);
  }

  function updateDotPathNodeTitle({ tabId, url, title }) {
    if (!title || mode !== 'focus') return;
    const nodeId = getCurrentDotPathNodeForTab(tabId);
    if (!nodeId) return;
    setDotPath((current) => {
      const next = current.map((node) =>
        node.id === nodeId && (!url || node.url === url)
          ? { ...node, title }
          : node
      );
      updateCurrentSession({ dotPath: next, dotPathActiveNodeId });
      return next;
    });
  }

  function getCurrentDotPathNodeForTab(tabId) {
    return currentDotPathNodeByTab.current.get(tabId) || '';
  }

  function findDotPathNodeByUrl(url) {
    return dotPath.find((node) => node.url === url) || null;
  }

  return (
    <div className="canvas">
      <div className="window">
        <div className="window__body">
          {screen === 'home' && (
            <Home
              sessions={sessions}
              onStartFocus={handleStart}
              onStartRegular={startRegular}
              onReopen={reopenSession}
              onSettings={openSettings}
            />
          )}
          {screen === 'settings' && (
            <Settings
              settings={settings}
              onChange={handleSettingsChange}
              onHome={() => setScreen('home')}
            />
          )}
          {screen === 'building' && (
            <BuildingWorkspace
              tabs={workspaceTabs}
              failed={workspaceFailed}
              onRetry={() => {
                setWorkspaceFailed(false);
                setWorkspaceTabs([]);
                setWorkspaceAttempt((attempt) => attempt + 1);
              }}
              onOpenBlank={() => {
                setWorkspaceTabs([]);
                latestTabs.current = [];
                setApproved([]);
                setApprovedUrls([]);
                setScreen('browser');
              }}
            />
          )}
          {screen === 'browser' && (
            <FocusBrowser
              key={currentSession?.id || mode}
              mode={mode}
              task={task}
              initialTabs={workspaceTabs}
              initialActiveTabId={activeTabId}
              parked={parked}
              parkedDefaultOpen={settings.parkedDefaultOpen}
              sessionId={currentSession?.id || ''}
              dotPath={dotPath}
              dotPathActiveNodeId={dotPathActiveNodeId}
              initialTabGroups={currentSession?.tabGroups || []}
              initiallyOrganized={Boolean(currentSession?.tabsOrganized)}
              onRequestNavigation={requestNavigation}
              onStateChange={handleBrowserStateChange}
              onDotPathStep={recordDotPathStep}
              onDotPathTitleUpdate={updateDotPathNodeTitle}
              onHome={goHome}
              onNewFocus={goHome}
              onRegular={startRegular}
              onSettings={openSettings}
              onComplete={finishSession}
              parkedToast={parkedToast}
            />
          )}
          {screen === 'complete' && (
            <TaskComplete task={task} parked={parked} onRestart={restart} />
          )}
        </div>

        <OffTrackNudge target={nudge} task={task} onPark={parkIt} onAllow={allowIt} onClose={closeNudge} />
      </div>
    </div>
  );
}
