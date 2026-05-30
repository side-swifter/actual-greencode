import React, { useState } from 'react';
import CognifyLogo from '../components/CognifyLogo.jsx';
import ChunkyButton from '../components/ChunkyButton.jsx';

// Chips fill the input. The only color allowed here is the tiny bloom dot.
const EXAMPLES = [
  { label: 'Deep research', dot: 'var(--bloom-blue)' },
  { label: 'Project planning', dot: 'var(--bloom-amber)' },
  { label: 'Studying', dot: 'var(--bloom-pink)' }
];

export default function TaskIntake({ onStart }) {
  const [task, setTask] = useState('');
  const canStart = task.trim().length > 0;

  function submit(e) {
    e.preventDefault();
    if (canStart) onStart(task.trim());
  }

  return (
    <div className="intake">
      <div className="intake__bloom">
        <CognifyLogo size={136} />
      </div>

      <h1 className="intake__title">What are we focusing on today?</h1>
      <p className="intake__sub">
        Set one intention. We open what you need and keep the rest out.
      </p>

      <form className="intake__form" onSubmit={submit}>
        <input
          className="intake__input"
          type="text"
          value={task}
          autoFocus
          onChange={(e) => setTask(e.target.value)}
          placeholder="I’m working on…"
        />

        <div className="chips">
          {EXAMPLES.map((ex) => (
            <button
              key={ex.label}
              type="button"
              className="chip"
              onClick={() => setTask(ex.label)}
            >
              <span className="chip__dot" style={{ background: ex.dot }} />
              {ex.label}
            </button>
          ))}
        </div>

        <ChunkyButton color="ink" type="submit" disabled={!canStart}>
          Start focusing
        </ChunkyButton>
      </form>
    </div>
  );
}
