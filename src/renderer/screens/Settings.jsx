import React from 'react';
import CognifyLogo from '../components/CognifyLogo.jsx';
import CognifyBloom from '../components/CognifyBloom.jsx';

export default function Settings({ settings, onChange, onHome }) {
  function update(key, value) {
    onChange({ ...settings, [key]: value });
  }

  return (
    <div className="settings">
      <div className="settings__topbar">
        <button className="home__link" type="button" onClick={onHome}>
          Home
        </button>
        <CognifyLogo size={16} withText className="home__wordmark" />
        <span />
      </div>

      <main className="settings__main">
        <h1>Settings</h1>
        <div className="settings__list">
          <label className="setting-row">
            <span>
              <strong>Focus guard</strong>
              <small>Show nudges during Focus Mode.</small>
            </span>
            <input
              type="checkbox"
              checked={settings.focusGuard}
              onChange={(event) => update('focusGuard', event.target.checked)}
            />
          </label>
          <label className="setting-row">
            <span>
              <strong>Auto-generate tabs</strong>
              <small>Build a starter workspace from the focus task.</small>
            </span>
            <input
              type="checkbox"
              checked={settings.autoGenerateTabs}
              onChange={(event) => update('autoGenerateTabs', event.target.checked)}
            />
          </label>
          <label className="setting-row">
            <span>
              <strong>Parked list default</strong>
              <small>Open parked items by default in Focus Mode.</small>
            </span>
            <input
              type="checkbox"
              checked={settings.parkedDefaultOpen}
              onChange={(event) => update('parkedDefaultOpen', event.target.checked)}
            />
          </label>
          <div className="setting-row">
            <span>
              <strong>Theme</strong>
              <small>Light workspace theme.</small>
            </span>
            <span className="setting-row__value">Current</span>
          </div>
          <div className="settings__about">
            <CognifyBloom size="sm" mode="idle" />
            <p>Cognify is a focus browser for building a small workspace, browsing normally, and gently parking drift for later.</p>
          </div>
        </div>
      </main>
    </div>
  );
}
