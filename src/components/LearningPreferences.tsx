import { GOAL_IDS, LEARNING_GOALS, type LearningGoal } from '../lib/preferences';

export function LearningPreferences({ value, onChange }: { value: LearningGoal; onChange: (goal: LearningGoal) => void }) {
  return (
    <div className="grid gap-3" role="group" aria-label="Learning goal">
      {GOAL_IDS.map((goal) => (
        <label key={goal} className="flex cursor-pointer items-start gap-2">
          <input
            type="radio"
            name="learning-goal"
            checked={value === goal}
            onChange={() => onChange(goal)}
            className="mt-1 h-4 w-4 shrink-0 accent-[var(--accent)]"
          />
          <span>
            <span className="block">{LEARNING_GOALS[goal].label}</span>
            <span className="block text-sm text-ink-2">{LEARNING_GOALS[goal].description}</span>
          </span>
        </label>
      ))}
    </div>
  );
}
