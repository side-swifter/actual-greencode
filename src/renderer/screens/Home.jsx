import React, { useState } from 'react';
import CognifyLogo from '../components/CognifyLogo.jsx';
import CognifyBloom from '../components/CognifyBloom.jsx';

function formatDate(value) {
  if (!value) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    }).format(new Date(value));
  } catch {
    return '';
  }
}

export default function Home({ sessions, onStartFocus, onStartRegular, onReopen, onSettings }) {
  const [task, setTask] = useState('');
  const canStart = task.trim().length > 0;

  function submit(event) {
    event.preventDefault();
    if (canStart) onStartFocus(task.trim());
  }

  return (
    <div className="home">
      <div className="home__topbar">
        <span />
        <CognifyLogo size={16} withText className="home__wordmark" />
        <button className="home__link" type="button" onClick={onSettings}>
          Settings
        </button>
      </div>

      <main className="home__main">
        <section className="home__start">
          <CognifyBloom size="md" mode="idle" />
          <h1>What are you focusing on?</h1>
          <form className="home__form" onSubmit={submit}>
            <input
              className="home__input"
              value={task}
              onChange={(event) => setTask(event.target.value)}
              placeholder="Review AP Chemistry, fix an Electron shortcut..."
              autoFocus
            />
            <div className="home__actions">
              <button className="home__primary" type="submit" disabled={!canStart}>
                Build workspace
              </button>
              <button className="btn-ghost" type="button" onClick={onStartRegular}>
                Regular browser
              </button>
            </div>
          </form>
        </section>

        <section className="home__recent">
          <div className="home__sectionhead">
            <h2>Recent sessions</h2>
          </div>
          <div className="sessions-list">
            {sessions.length === 0 && (
              <p className="sessions-list__empty">No sessions yet. Start a focus workspace or open regular browsing.</p>
            )}
            {sessions.map((session) => (
              <button
                key={session.id}
                className="session-row"
                type="button"
                onClick={() => onReopen(session)}
              >
                <span className="session-row__mode">{session.mode === 'regular' ? 'Regular' : 'Focus'}</span>
                <span className="session-row__title">
                  {session.task || 'Regular browsing'}
                </span>
                <span className="session-row__meta">{formatDate(session.updatedAt || session.createdAt)}</span>
                <span className="session-row__meta">{session.tabs?.length || 0} tabs</span>
                <span className="session-row__meta">
                  {session.mode === 'regular' ? '' : `${session.parked?.length || 0} parked`}
                </span>
                <span className="session-row__action">Reopen</span>
              </button>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
