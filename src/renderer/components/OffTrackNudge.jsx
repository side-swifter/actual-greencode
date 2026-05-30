import React from 'react';
import CognifyLogo from './CognifyLogo.jsx';
import ChunkyButton from './ChunkyButton.jsx';

// Soft gate -- never a hard block. No red, no alert icon, no shame language.
// `target` = { host, url, reason }. `task` = current focus task text.
export default function OffTrackNudge({ target, task, onPark, onAllow, onClose }) {
  if (!target) return null;

  const siteName = target.host || target.url;
  const taskLabel = task || 'your current task';
  const isSearch = Boolean(target.searchQuery);
  const heading = isSearch ? 'This search looks off-task.' : 'This looks a little off-task.';

  return (
    <div className="nudge__scrim" onClick={onClose}>
      <div
        className="nudge"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="nudge__bloom">
          <CognifyLogo size={56} />
        </div>

        <h2 className="nudge__title">{heading}</h2>
        <p className="nudge__body">
          {"You're focused on: "} <strong>{taskLabel}</strong>.{' '}
          {isSearch ? (
            <span>Want to park <strong>{target.searchQuery}</strong> for later?</span>
          ) : (
            <span>Want to park <strong>{siteName}</strong> for later?</span>
          )}
        </p>

        <div className="nudge__actions">
          <ChunkyButton color="ink" onClick={onPark}>
            Park it for later
          </ChunkyButton>
          <button className="btn-ghost" onClick={onAllow}>
            {"It's actually related"}
          </button>
        </div>
      </div>
    </div>
  );
}
