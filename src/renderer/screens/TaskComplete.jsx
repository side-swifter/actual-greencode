import React from 'react';
import CognifyBloom from '../components/CognifyBloom.jsx';
import ChunkyButton from '../components/ChunkyButton.jsx';

// Calm close. No score, no streak, no charts — just the thread, held.
export default function TaskComplete({ task, parked, onRestart }) {
  return (
    <div className="complete">
      <CognifyBloom size="lg" mode="idle" />

      <h1 className="complete__title">Nice focusing.</h1>
      <p className="complete__sub">One task, zero drift. You stayed with it.</p>

      <div className="complete__card">
        <span className="complete__label">You focused on</span>
        <p className="complete__focus">{task}</p>

        <div className="complete__stats">
          <div className="stat">
            <span className="stat__num">4</span>
            <span className="stat__lbl">sources opened</span>
          </div>
          <div className="stat">
            <span className="stat__num">{parked.length}</span>
            <span className="stat__lbl">
              {parked.length === 1 ? 'thing parked' : 'things parked'}
            </span>
          </div>
        </div>

        {parked.length > 0 && (
          <p className="complete__parkednote">
            {parked.map((p) => p.host).join(', ')} {parked.length === 1 ? 'is' : 'are'}{' '}
            waiting in your parked list — pick it up whenever you’re ready.
          </p>
        )}
      </div>

      <ChunkyButton color="ink" onClick={onRestart}>
        Start a new focus
      </ChunkyButton>
    </div>
  );
}
