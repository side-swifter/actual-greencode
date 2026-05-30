import React, { useEffect, useMemo, useState } from 'react';
import CognifyBloom from '../components/CognifyBloom.jsx';

// State 2: brief loading. The bloom switches to its thinking state while
// starter tabs reveal one by one, then App advances to the focus browser.
export default function BuildingWorkspace({ tabs = [], failed = false, onRetry, onOpenBlank }) {
  const [revealed, setRevealed] = useState(0);
  const previewTabs = useMemo(() => tabs.slice(0, 6), [tabs]);

  useEffect(() => {
    if (failed) return undefined;
    const timers = previewTabs.map((_, i) =>
      setTimeout(() => setRevealed((n) => Math.max(n, i + 1)), 250 + i * 260)
    );
    return () => timers.forEach(clearTimeout);
  }, [failed, previewTabs]);

  return (
    <div className="building">
      <CognifyBloom size="lg" mode={failed ? 'idle' : 'thinking'} />

      <h1 className="building__title">
        {failed ? 'Couldn’t build a useful workspace.' : 'Building your workspace…'}
      </h1>
      <p className="building__sub">
        {failed
          ? 'The AI workspace setup did not return usable tabs.'
          : 'Finding focused starting tabs.'}
      </p>

      {failed ? (
        <div className="building__actions">
          <button className="btn-ghost" type="button" onClick={onRetry}>
            Try again
          </button>
          <button className="btn-ghost" type="button" onClick={onOpenBlank}>
            Open blank browser
          </button>
        </div>
      ) : (
        <div className="building__tabs">
          {previewTabs.map((tab, i) => (
            <div
              key={tab.id || tab.url}
              className={`prep-tab${i < revealed ? ' prep-tab--in' : ''}`}
            >
              <span className="prep-tab__fav">{(tab.host || tab.title || 'T')[0].toUpperCase()}</span>
              <span className="prep-tab__title">{tab.title}</span>
              <span className="prep-tab__host">{tab.host}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
