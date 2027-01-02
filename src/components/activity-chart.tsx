import { format, isSameDay, parseISO, subDays } from 'date-fns';
import { useState } from 'react';
import type { Todo } from '../lib/todos';

export function ActivityChart({ todos }: { todos: Todo[] }) {
  const [range, setRange] = useState(7);
  const days = Array.from({ length: range }, (_, index) => subDays(new Date(), range - 1 - index));
  const counts = days.map((day) => todos.filter((todo) => isSameDay(parseISO(todo.createdAt), day)).length);
  const max = Math.max(1, ...counts);
  const points = counts.map((count, index) => ({
    x: 36 + index * 610 / (range - 1), y: 170 - count / max * 145,
  }));
  const line = points.reduce((path, point, index) => {
    if (!index) return 'M ' + point.x + ' ' + point.y;
    const previous = points[index - 1];
    const middle = (previous.x + point.x) / 2;
    return path + ' C ' + middle + ' ' + previous.y + ', ' + middle + ' ' + point.y + ', ' + point.x + ' ' + point.y;
  }, '');
  const total = counts.reduce((sum, count) => sum + count, 0);
  const peak = Math.max(...counts);
  const peakDay = days[counts.indexOf(peak)];
  return <section className="panel p-4 sm:p-5" aria-label="Task activity">
    <div className="panel-heading">
      <div className="flex items-center gap-3"><span className="metric-icon"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 19h18M5 15l5-5 4 3 6-8" /></svg></span>
        <div><h2 className="font-bold">Task activity</h2><p className="muted text-xs">Tasks created per day</p></div></div>
      <div className="join" aria-label="Activity range">
        {[7, 30, 90].map((value) => <button type="button" key={value} className={'btn btn-xs join-item ' + (range === value ? 'btn-primary' : 'btn-ghost')}
          aria-pressed={range === value} onClick={() => setRange(value)}>{value}D</button>)}
      </div>
    </div>
    <div className="mt-4 grid grid-cols-3 gap-2">
      {[['Total', String(total)], ['Best day', peak ? format(peakDay, 'MMM d') + ' · ' + peak : '—'], ['Avg / day', (total / range).toFixed(1)]].map(([label, value]) =>
        <div key={label} className="rounded-lg border border-base-300 bg-base-200 p-2 sm:p-3">
          <p className="muted text-xs">{label}</p><p className="mt-1 font-bold">{value}</p>
        </div>)}
    </div>
    <svg className="chart mt-4" viewBox="0 0 660 205" role="img" aria-label={'Tasks created over the last ' + range + ' days: ' + total}>
      <defs><linearGradient id="activity-fill" x1="0" x2="0" y1="0" y2="1"><stop stopColor="var(--color-primary)" stopOpacity=".3" /><stop offset="1" stopColor="var(--color-primary)" stopOpacity=".02" /></linearGradient></defs>
      {[0, .25, .5, .75, 1].map((fraction) => <g key={fraction}>
        <line className="chart-grid" x1="36" x2="646" y1={170 - fraction * 145} y2={170 - fraction * 145} />
        <text className="chart-label" x="29" y={174 - fraction * 145} textAnchor="end">{Number((max * fraction).toFixed(1))}</text>
      </g>)}
      <path d={line + ' L 646 170 L 36 170 Z'} fill="url(#activity-fill)" />
      <path d={line} fill="none" stroke="var(--color-primary)" strokeWidth="2.5" />
      {range === 7 && points.map((point, index) => <circle key={index} cx={point.x} cy={point.y} r="3.5" fill="var(--color-primary)" />)}
      {days.map((day, index) => (index === 0 || index === range - 1 || (range === 7 ? true : index % Math.ceil((range - 1) / 4) === 0 && index < range - 4)) &&
        <text key={index} className="chart-label" x={36 + index * 610 / (range - 1)} y="193" textAnchor={index === 0 ? 'start' : index === range - 1 ? 'end' : 'middle'}>{format(day, 'MMM d')}</text>)}
    </svg>
  </section>;
}
