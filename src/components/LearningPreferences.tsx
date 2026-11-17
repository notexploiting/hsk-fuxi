import { GOAL_IDS, LEARNING_GOALS, type LearningGoal } from '../lib/preferences';

export function LearningPreferences({ value, onChange }: { value: LearningGoal; onChange: (goal: LearningGoal) => void }) {
  return (
    <div className="grid gap-2.5 sm:grid-cols-2" role="group" aria-label="Learning goal">
      {GOAL_IDS.map((goal) => (
        <button key={goal} type="button" aria-pressed={value === goal} onClick={() => onChange(goal)}
          className={`rounded-xl border p-4 text-left transition ${value === goal ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:bg-surface-2'}`}>
          <span className={`block font-semibold ${value === goal ? 'text-accent' : ''}`}>{LEARNING_GOALS[goal].label}</span>
          <span className="mt-1 block text-sm text-ink-2">{LEARNING_GOALS[goal].description}</span>
        </button>
      ))}
    </div>
  );
}
