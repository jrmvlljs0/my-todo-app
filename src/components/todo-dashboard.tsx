import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { addDays, addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, isToday, parseISO, startOfMonth, startOfWeek } from 'date-fns';
import { AlertCircle, ArrowRight, CalendarClock, CalendarDays, Check, CheckCheck, ChevronLeft, ChevronRight, Clock3, FileText, Flag, Layers3, ListTodo, Palette, Plus, RefreshCw, Scissors, Timer, Trash2, Archive, Activity } from 'lucide-react';
import type { Todo } from '../lib/todos';
import { ActivityChart } from './activity-chart';

type View = 'overview' | 'tasks' | 'calendar' | 'someday';
type Filter = 'all' | 'active' | 'done' | 'scheduled' | 'urgent';
type Layout = 'workspace' | 'focus' | 'planner';
type Action = 'schedule' | 'notes' | 'delete' | 'review' | 'breakdown';
type Dialog = { type: Action; todo: Todo } | { type: 'new' | 'appearance' } | null;
const themes = ['dark', 'light', 'cupcake', 'emerald', 'corporate', 'nord', 'sunset', 'synthwave', 'forest'] as const;
type Theme = typeof themes[number];
const dateKey = (date: Date) => format(date, 'yyyy-MM-dd');
const dateLabel = (date: string) => format(parseISO(date), 'MMM d, yyyy');
const needsReview = (todo: Todo) => !todo.completed && !todo.urgent && !todo.someday && todo.snoozeCount >= 5;
function read(key: string) { try { return localStorage.getItem(key) ?? ''; } catch { return ''; } }
function write(key: string, value: string) {
  try { if (value) localStorage.setItem(key, value); else localStorage.removeItem(key); } catch { /* Optional storage. */ }
}
async function request<T>(options?: RequestInit, url = '/api/todos'): Promise<T> {
  const response = await fetch(url, options);
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error ?? 'Could not access tasks. Please try again.');
  }
  return response.status === 204 ? undefined as T : response.json();
}
const json = (method: string, body: unknown): RequestInit => ({
  method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

function Modal({ title, description, onClose, children }: {
  title: string; description?: string; onClose: () => void; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = ref.current;
    element?.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);
  return <dialog ref={ref} className="modal" aria-labelledby="dialog-title"
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="modal-box max-w-lg">
      <h2 id="dialog-title" className="text-xl font-bold">{title}</h2>
      {description && <p className="muted mt-1 mb-4 text-sm">{description}</p>}
      {children}
    </div>
  </dialog>;
}

function TaskRow({ todo, busy, onAction, onComplete, onSnooze, onSomeday, onUrgent }: {
  todo: Todo; busy: boolean; onAction: (type: Action, todo: Todo) => void;
  onComplete: (todo: Todo, completed: boolean) => void; onSnooze: (todo: Todo) => void; onSomeday: (todo: Todo) => void;
  onUrgent: (todo: Todo) => void;
}) {
  return <article className="task-row">
    <input type="checkbox" className="checkbox checkbox-primary checkbox-sm" checked={todo.completed} disabled={busy}
      aria-label={'Mark ' + todo.title + (todo.completed ? ' active' : ' complete')}
      onChange={(event) => onComplete(todo, event.target.checked)} />
    <div className="task-copy">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className={'font-semibold ' + (todo.completed ? 'line-through muted' : '')}>{todo.title}</h3>
        {todo.urgent && <span className="badge badge-warning badge-sm">Urgent</span>}
        {todo.someday && <span className="badge badge-ghost badge-sm">Someday</span>}
      </div>
      {todo.notes?.trim() && <p className="muted mt-1 whitespace-pre-wrap text-sm line-clamp-3">{todo.notes}</p>}
      <div className="muted mt-2 flex flex-wrap items-center gap-2 text-xs">
        {todo.scheduledDate ? <span className="flex items-center gap-1"><CalendarDays size={13} />{dateLabel(todo.scheduledDate)}
          {todo.scheduledTime && <span>· {todo.scheduledTime}</span>}</span> : <span>{todo.someday ? 'No date' : 'Unscheduled'}</span>}
        {todo.snoozeCount > 0 && <span>· {todo.snoozeCount} reschedules</span>}
      </div>
      {needsReview(todo) && <button type="button" className="btn btn-warning btn-xs mt-2" disabled={busy}
        onClick={() => onAction('review', todo)}><AlertCircle size={14} />Review task</button>}
    </div>
    <div className="task-actions">
      <button type="button" className={'btn btn-ghost btn-xs btn-square ' + (todo.urgent ? 'text-warning' : '')}
        disabled={busy} title={todo.urgent ? 'Remove urgent priority' : 'Mark urgent'} aria-pressed={todo.urgent}
        aria-label={'Urgent priority for ' + todo.title} onClick={() => onUrgent(todo)}><Flag size={16} /></button>
      {!todo.completed && !todo.someday && <button type="button" className="btn btn-ghost btn-xs btn-square" disabled={busy}
        title="Snooze one day" aria-label={'Snooze ' + todo.title} onClick={() => onSnooze(todo)}><Timer size={16} /></button>}
      <button type="button" className="btn btn-ghost btn-xs btn-square" disabled={busy} title="Schedule"
        aria-label={'Schedule ' + todo.title} onClick={() => onAction('schedule', todo)}><CalendarClock size={16} /></button>
      <button type="button" className="btn btn-ghost btn-xs btn-square" disabled={busy} title="Edit notes"
        aria-label={'Edit notes for ' + todo.title} onClick={() => onAction('notes', todo)}><FileText size={16} /></button>
      {todo.someday ? <button type="button" className="btn btn-ghost btn-xs" disabled={busy}
        onClick={() => onSomeday(todo)}>Restore</button> : <button type="button" className="btn btn-ghost btn-xs btn-square" disabled={busy}
        title="Move to Someday" aria-label={'Move ' + todo.title + ' to Someday'} onClick={() => onSomeday(todo)}><Archive size={16} /></button>}
      <button type="button" className="btn btn-ghost btn-xs btn-square" disabled={busy} title="Delete task"
        aria-label={'Delete ' + todo.title} onClick={() => onAction('delete', todo)}><Trash2 size={16} /></button>
    </div>
  </article>;
}

export default function TodoDashboard() {
  const [todos, setTodos] = useState<Todo[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [view, setView] = useState<View>(() => read('daylight-layout') === 'focus' ? 'tasks' : read('daylight-layout') === 'planner' ? 'calendar' : 'overview');
  const [layout, setLayout] = useState<Layout>(() => {
    const saved = read('daylight-layout');
    return saved === 'focus' || saved === 'planner' ? saved : 'workspace';
  });
  const [filter, setFilter] = useState<Filter>('all');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [dialogError, setDialogError] = useState('');
  const [title, setTitle] = useState(() => read('daylight-todo-draft'));
  const [draftDate, setDraftDate] = useState(() => read('daylight-todo-draft-date'));
  const [draftTime, setDraftTime] = useState(() => read('daylight-todo-draft-time'));
  const [draftUrgent, setDraftUrgent] = useState(() => read('daylight-todo-draft-urgent') === 'true');
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editUrgent, setEditUrgent] = useState(false);
  const [editNotes, setEditNotes] = useState('');
  const [parts, setParts] = useState('');
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [selectedDate, setSelectedDate] = useState(() => dateKey(new Date()));
  const [theme, setTheme] = useState<Theme>(() => themes.find((item) => item === read('daylight-dashboard-theme')) ?? 'dark');

  async function loadTasks(prompt = false) {
    setLoading(true); setError('');
    try {
      const data = await request<Todo[]>();
      setTodos(data); setLastSync(new Date());
      const review = data.find(needsReview);
      if (prompt && review) { setDialogError(''); setDialog({ type: 'review', todo: review }); }
    } catch (err) { setError((err as Error).message); } finally { setLoading(false); }
  }
  useEffect(() => { void loadTasks(true); }, []);
  useEffect(() => {
    write('daylight-todo-draft', title); write('daylight-todo-draft-date', draftDate);
    write('daylight-todo-draft-time', draftTime); write('daylight-todo-draft-urgent', draftUrgent ? 'true' : '');
  }, [title, draftDate, draftTime, draftUrgent]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme; write('daylight-dashboard-theme', theme);
  }, [theme]);
  useEffect(() => { write('daylight-layout', layout); }, [layout]);

  function openAction(type: Action, todo: Todo) {
    setEditDate(todo.scheduledDate ?? ''); setEditTime(todo.scheduledTime ?? '');
    setEditUrgent(todo.urgent); setEditNotes(todo.notes ?? ''); setParts('');
    setDialogError(''); setDialog({ type, todo });
  }
  function closeDialog() { if (!busy) { setDialog(null); setDialogError(''); } }
  function syncTodo(updated: Todo) {
    setTodos((items) => items.map((item) => item.id === updated.id ? updated : item));
    setLastSync(new Date());
  }
  async function patchTodo(todo: Todo, changes: Record<string, unknown>, close = false) {
    setBusy(true); setError(''); setDialogError('');
    try {
      const updated = await request<Todo>(json('PATCH', { id: todo.id, ...changes }));
      syncTodo(updated);
      if (needsReview(updated) && (!needsReview(todo) || updated.snoozeCount > todo.snoozeCount)) {
        setDialog({ type: 'review', todo: updated });
      } else if (close) setDialog(null);
    } catch (err) {
      if (dialog) setDialogError((err as Error).message); else setError((err as Error).message);
    } finally { setBusy(false); }
  }
  async function addTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim()) return;
    setBusy(true); setDialogError('');
    try {
      const todo = await request<Todo>(json('POST', { title: title.trim(), urgent: draftUrgent,
        scheduledDate: draftDate || null, scheduledTime: draftDate ? draftTime || null : null }));
      setTodos((items) => [todo, ...items]); setLastSync(new Date());
      setTitle(''); setDraftDate(''); setDraftTime(''); setDraftUrgent(false);
      setDialog(null); setFilter('all'); if (view === 'someday' || view === 'calendar') setView('tasks');
    } catch (err) { setDialogError((err as Error).message); } finally { setBusy(false); }
  }
  async function removeTask(todo: Todo) {
    setBusy(true); setDialogError('');
    try {
      await request<void>({ method: 'DELETE' }, '/api/todos?id=' + encodeURIComponent(todo.id));
      setTodos((items) => items.filter((item) => item.id !== todo.id)); setDialog(null); setLastSync(new Date());
    } catch (err) { setDialogError((err as Error).message); } finally { setBusy(false); }
  }
  async function splitTask(todo: Todo) {
    const titles = parts.split('\n').map((part) => part.trim()).filter(Boolean);
    if (titles.length < 2 || titles.length > 10 || titles.some((part) => part.length > 200)) {
      setDialogError('Enter 2–10 titles, one per line, up to 200 characters each.'); return;
    }
    setBusy(true); setDialogError('');
    try {
      await request(json('POST', { action: 'breakdown', id: todo.id, titles }));
      setDialog(null); await loadTasks(); setFilter('all'); setView('tasks');
    } catch (err) {
      setDialogError((err as Error).message + ' Refresh the task list before retrying if the request was interrupted.');
    } finally { setBusy(false); }
  }
  function snooze(todo: Todo) {
    const next = addDays(todo.scheduledDate ? parseISO(todo.scheduledDate) : new Date(), 1);
    void patchTodo(todo, { scheduledDate: dateKey(next), scheduledTime: todo.scheduledTime });
  }
  function somedify(todo: Todo) { void patchTodo(todo, { someday: !todo.someday }, true); }
  function navigate(next: View, nextFilter: Filter = 'all') { setView(next); setFilter(nextFilter); }
  const active = todos.filter((todo) => !todo.completed && !todo.someday);
  const scheduled = active.filter((todo) => todo.scheduledDate);
  const urgent = active.filter((todo) => todo.urgent);
  const someday = todos.filter((todo) => todo.someday && !todo.completed);
  const completed = todos.filter((todo) => todo.completed);
  const today = scheduled.filter((todo) => todo.scheduledDate === dateKey(new Date()));
  const upcoming = [...scheduled].sort((a, b) =>
    ((a.scheduledDate ?? '') + (a.scheduledTime ?? '')).localeCompare((b.scheduledDate ?? '') + (b.scheduledTime ?? '')));
  const visible = todos.filter((todo) => {
    if (view === 'someday') return todo.someday && !todo.completed;
    if (filter === 'done') return todo.completed;
    if (todo.someday) return false;
    if (filter === 'active') return !todo.completed;
    if (filter === 'scheduled') return !todo.completed && Boolean(todo.scheduledDate);
    if (filter === 'urgent') return !todo.completed && todo.urgent;
    return true;
  });
  const row = (todo: Todo) => <TaskRow key={todo.id} todo={todo} busy={busy} onAction={openAction}
    onComplete={(item, value) => void patchTodo(item, { completed: value })} onSnooze={snooze} onSomeday={somedify}
    onUrgent={(item) => void patchTodo(item, { urgent: !item.urgent })} />;
  const days = eachDayOfInterval({ start: startOfWeek(startOfMonth(month)), end: endOfWeek(endOfMonth(month)) });
  const tasksOn = (key: string) => todos.filter((todo) => !todo.someday && todo.scheduledDate === key);
  const selectedTasks = tasksOn(selectedDate);
  const metrics = [
    { label: 'Open tasks', value: active.length, caption: 'Ready to work on', icon: ListTodo, view: 'tasks' as View, filter: 'active' as Filter },
    { label: 'Scheduled', value: scheduled.length, caption: 'With a date', icon: CalendarDays, view: 'tasks' as View, filter: 'scheduled' as Filter },
    { label: 'Completed', value: completed.length, caption: 'Finished tasks', icon: CheckCheck, view: 'tasks' as View, filter: 'done' as Filter },
    { label: 'Urgent', value: urgent.length, caption: 'Priority tasks', icon: Flag, view: 'tasks' as View, filter: 'urgent' as Filter },
    { label: 'Someday', value: someday.length, caption: 'Parked for later', icon: Archive, view: 'someday' as View, filter: 'all' as Filter },
  ];

  return <div className="min-h-screen pb-10">
    <header className="dashboard-header">
      <div className="shell flex min-h-14 flex-wrap items-center justify-between gap-2 py-2">
        <div className="flex items-center gap-2 font-bold"><span className="metric-icon"><Check size={19} /></span>Daylight</div>
        <div className="flex items-center gap-2">
          <span className="badge badge-outline gap-1.5 text-xs"><span className={'status ' + (error ? 'status-error' : lastSync ? 'status-success' : 'status-warning')} />
            {error ? 'Sync failed' : lastSync ? 'Synced ' + format(lastSync, 'h:mm a') : 'Connecting'}</span>
          <button type="button" className="btn btn-ghost btn-sm btn-square" title="Refresh tasks" aria-label="Refresh tasks"
            disabled={loading || busy} onClick={() => void loadTasks()}><RefreshCw size={16} /></button>
          <button type="button" className="btn btn-ghost btn-sm btn-square" title="Appearance" aria-label="Appearance"
            onClick={() => { setDialogError(''); setDialog({ type: 'appearance' }); }}><Palette size={17} /></button>
        </div>
      </div>
    </header>
    <main className={'shell pt-6 ' + (layout === 'focus' ? 'focus-layout' : '')}>
      <div className="panel-heading mb-5">
        <div><p className="eyebrow">Task workspace</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
            {view === 'overview' ? 'Overview' : view === 'tasks' ? 'Tasks' : view === 'calendar' ? 'Calendar' : 'Someday'}
          </h1>
          <p className="muted mt-1 text-sm">{format(new Date(), 'EEEE, MMMM d, yyyy')}</p>
        </div>
        <button type="button" className="btn btn-primary btn-sm sm:btn-md" onClick={() => { setDialogError(''); setDialog({ type: 'new' }); }}>
          <Plus size={18} />New task</button>
      </div>
      <nav className="tabs tabs-box mb-5 w-fit" aria-label="Workspace views">
        {(['overview', 'tasks', 'calendar', 'someday'] as View[]).map((item) => <button type="button" key={item}
          className={'tab capitalize ' + (view === item ? 'tab-active' : '')} aria-pressed={view === item}
          onClick={() => navigate(item)}>{item}</button>)}
      </nav>
      {error && <div role="alert" className="alert alert-error mb-4"><span>{error}</span>
        <button type="button" className="btn btn-sm" onClick={() => void loadTasks()}>Retry</button></div>}
      {view === 'overview' && <>
        <section className="hero-banner mb-4 flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6" aria-label="Workspace summary">
          <div><p className="eyebrow flex items-center gap-2"><Activity size={15} />Task overview</p>
            <p className="mt-2 text-3xl font-bold sm:text-4xl">{loading ? '—' : active.length} <span className="text-xl font-semibold">open tasks</span></p>
            <p className="hero-muted mt-1 text-sm">Today <strong className="text-white">{today.length}</strong> · Scheduled <strong className="text-white">{scheduled.length}</strong> · Needs review <strong className="text-white">{todos.filter(needsReview).length}</strong></p>
          </div>
          <div className="flex flex-wrap gap-2">
            {[['Urgent', urgent.length], ['Someday', someday.length], ['Completed', completed.length]].map(([label, value]) =>
              <div key={label} className="hero-stat min-w-20 px-3 py-2"><p className="hero-muted text-xs">{label}</p><p className="text-lg font-bold">{value}</p></div>)}
          </div>
        </section>
        <div className="metric-grid mb-4">
          {metrics.map(({ label, value, caption, icon: Icon, view: target, filter: next }) => <button type="button" key={label}
            className="panel metric" onClick={() => navigate(target, next)}>
            <div className="flex items-center justify-between gap-1"><span className="muted text-xs font-semibold uppercase tracking-wide">{label}</span><span className="metric-icon"><Icon size={16} /></span></div>
            <p className="mt-2 text-2xl font-bold">{loading ? '—' : value}</p><p className="muted text-xs">{caption}</p>
          </button>)}
        </div>
        <div className="analytics-grid mb-5">
          <ActivityChart todos={todos} />
          <section className="panel p-4 sm:p-5" aria-label="Upcoming tasks">
            <div className="panel-heading"><div className="flex items-center gap-3"><span className="metric-icon"><Clock3 size={18} /></span>
              <div><h2 className="font-bold">Scheduled queue</h2><p className="muted text-xs">Earliest scheduled tasks</p></div></div></div>
            <div className="mt-2">
              {upcoming.length ? upcoming.slice(0, 5).map((todo) => <button type="button" key={todo.id} className="agenda-row w-full text-left"
                onClick={() => openAction('schedule', todo)}>
                <span className="metric-icon shrink-0"><CalendarDays size={15} /></span>
                <span className="min-w-0"><span className="block truncate font-medium">{todo.title}</span>
                  <span className="muted text-xs">{dateLabel(todo.scheduledDate!)} {todo.scheduledTime ?? ''}</span></span>
              </button>) : <p className="muted py-5 text-sm">No scheduled tasks yet.</p>}
            </div>
            <button type="button" className="btn btn-ghost btn-xs mt-2" onClick={() => navigate('calendar')}>View calendar <ArrowRight size={14} /></button>
          </section>
        </div>
      </>}
      {(view === 'overview' || view === 'tasks' || view === 'someday') && <section className="panel overflow-hidden" aria-label="Task list">
        <div className="panel-heading border-b border-base-300 p-4 sm:p-5">
          <div className="flex items-center gap-3"><span className="metric-icon">{view === 'someday' ? <Archive size={18} /> : <Layers3 size={18} />}</span>
            <div><h2 className="font-bold">{view === 'someday' ? 'Someday bucket' : 'Task list'}</h2>
              <p className="muted text-xs">{visible.length} {visible.length === 1 ? 'task' : 'tasks'}</p></div></div>
          {view !== 'someday' && <div className="join" aria-label="Filter tasks">
            {(['all', 'active', 'done', 'scheduled', 'urgent'] as Filter[]).map((item) => <button type="button" key={item}
              className={'btn btn-xs join-item capitalize ' + (filter === item ? 'btn-primary' : 'btn-ghost')}
              aria-pressed={filter === item} onClick={() => setFilter(item)}>{item === 'active' ? 'To do' : item}</button>)}
          </div>}
        </div>
        {loading ? <p className="muted p-5">Loading tasks…</p> : visible.length ? visible.map(row)
          : <p className="muted p-6 text-center text-sm">No tasks in this view yet.</p>}
      </section>}
      {view === 'calendar' && <div className="analytics-grid">
        <section className="panel p-4">
          <div className="panel-heading mb-4"><h2 className="text-lg font-bold">{format(month, 'MMMM yyyy')}</h2>
            <div className="flex gap-1">
              <button type="button" className="btn btn-outline btn-xs" onClick={() => { const now = new Date(); setMonth(startOfMonth(now)); setSelectedDate(dateKey(now)); }}>Today</button>
              {[-1, 1].map((offset) => <button type="button" key={offset} className="btn btn-ghost btn-xs btn-square"
                aria-label={offset < 0 ? 'Previous month' : 'Next month'} onClick={() => { const next = addMonths(month, offset); setMonth(next); setSelectedDate(dateKey(next)); }}>
                {offset < 0 ? <ChevronLeft size={17} /> : <ChevronRight size={17} />}</button>)}
            </div>
          </div>
          <div className="calendar-grid">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <div key={day} className="border-r border-b border-base-300 bg-base-200 py-2 text-center text-xs">{day}</div>)}
            {days.map((day) => {
              const key = dateKey(day); const items = tasksOn(key);
              return <button type="button" key={key} className={'calendar-cell ' + (!isSameMonth(day, month) ? 'calendar-outside' : '')}
                aria-pressed={selectedDate === key} aria-label={dateLabel(key) + ', ' + items.length + ' tasks'}
                onClick={() => { setSelectedDate(key); if (!isSameMonth(day, month)) setMonth(startOfMonth(day)); }}>
                <span className={isToday(day) ? 'badge badge-primary' : 'text-sm'}>{format(day, 'd')}</span>
                {items.slice(0, 2).map((item) => <span key={item.id} className="calendar-task-title mt-1 block truncate text-xs">{item.title}</span>)}
                {items.length > 0 && <span className="badge badge-primary badge-xs">{items.length}</span>}
              </button>;
            })}
          </div>
        </section>
        <section className="panel overflow-hidden"><div className="border-b border-base-300 p-4">
          <h2 className="font-bold">{dateLabel(selectedDate)}</h2>
          <button type="button" className="btn btn-outline btn-xs mt-2" onClick={() => { setDraftDate(selectedDate); setDialogError(''); setDialog({ type: 'new' }); }}>
            <Plus size={14} />Add for this day</button>
        </div>
          {selectedTasks.length ? selectedTasks.map(row) : <p className="muted p-4 text-sm">No tasks scheduled.</p>}
        </section>
      </div>}
    </main>
    {dialog?.type === 'new' && <Modal title="New task" description="Add a task and optionally schedule it." onClose={closeDialog}>
      <form onSubmit={addTask} className="flex flex-col gap-3">
        <label className="form-control gap-1"><span className="text-sm font-medium">Task title</span>
          <input className="input input-bordered w-full" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} required placeholder="What needs doing?" /></label>
        <label className="form-control gap-1"><span className="text-sm font-medium">Date (optional)</span>
          <input className="input input-bordered w-full" type="date" value={draftDate} onChange={(event) => { setDraftDate(event.target.value); if (!event.target.value) setDraftTime(''); }} /></label>
        <label className="form-control gap-1"><span className="text-sm font-medium">Time (optional)</span>
          <input className="input input-bordered w-full" type="time" disabled={!draftDate} value={draftTime} onChange={(event) => setDraftTime(event.target.value)} /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="checkbox checkbox-sm" checked={draftUrgent}
          onChange={(event) => setDraftUrgent(event.target.checked)} />Urgent task</label>
        {dialogError && <p role="alert" className="text-error text-sm">{dialogError}</p>}
        <div className="modal-action"><button type="button" className="btn btn-outline" onClick={closeDialog} disabled={busy}>Cancel</button>
          <button className="btn btn-primary" disabled={busy || !title.trim()}>Add task</button></div>
      </form>
    </Modal>}
    {dialog?.type === 'appearance' && <Modal title="Appearance" description="Choose a template and daisyUI theme for this browser." onClose={closeDialog}>
      <h3 className="mt-3 font-semibold">Templates</h3>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        {([['workspace', 'Dashboard', 'Overview and activity'], ['focus', 'Focus', 'Centered task list'], ['planner', 'Planner', 'Calendar first']] as const).map(([id, name, detail]) =>
          <button type="button" key={id} className={'theme-sample rounded-lg p-3 text-left ' + (layout === id ? 'ring-2 ring-primary' : '')}
            aria-pressed={layout === id} onClick={() => { setLayout(id); navigate(id === 'focus' ? 'tasks' : id === 'planner' ? 'calendar' : 'overview'); }}>
            <span className="block font-semibold">{name}</span><span className="muted text-xs">{detail}</span>
          </button>)}
      </div>
      <h3 className="mt-4 font-semibold">Themes</h3>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {themes.map((item) => <button key={item} type="button" data-theme={item}
          className={'theme-sample rounded-lg p-3 text-left capitalize ' + (theme === item ? 'ring-2 ring-primary' : '')}
          aria-pressed={theme === item} onClick={() => setTheme(item)}>
          <span className="mb-1 flex gap-1"><span className="size-4 rounded bg-primary" /><span className="size-4 rounded bg-secondary" /><span className="size-4 rounded bg-accent" /></span>{item}
        </button>)}
      </div>
      <div className="modal-action"><button type="button" className="btn btn-primary" onClick={closeDialog}>Done</button></div>
    </Modal>}
    {dialog && 'todo' in dialog && <Modal
      title={dialog.type === 'review' ? 'You’ve rescheduled this 5 times. Do you still care about it?' :
        dialog.type === 'schedule' ? 'Schedule task' : dialog.type === 'notes' ? 'Task notes' :
        dialog.type === 'breakdown' ? 'Break down task' : 'Delete task'}
      description={dialog.type === 'delete' ? 'Delete “' + dialog.todo.title + '”? This cannot be undone.' : dialog.todo.title}
      onClose={closeDialog}>
      {dialog.type === 'review' && <>
        <p className="muted text-sm">This non-urgent task has been pushed back {dialog.todo.snoozeCount} times in a row.</p>
        <div className="mt-4 flex flex-col gap-2">
          <button type="button" className="btn btn-error" disabled={busy} onClick={() => void removeTask(dialog.todo)}><Trash2 size={16} />Delete task</button>
          <button type="button" className="btn btn-outline" disabled={busy} onClick={() => openAction('breakdown', dialog.todo)}><Scissors size={16} />Break it down</button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => somedify(dialog.todo)}><Archive size={16} />Move to Someday</button>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={closeDialog}>Decide later</button>
        </div>
      </>}
      {dialog.type === 'schedule' && <div className="flex flex-col gap-3">
        <label className="form-control gap-1"><span className="text-sm font-medium">Date</span>
          <input type="date" className="input input-bordered w-full" value={editDate}
            onChange={(event) => { setEditDate(event.target.value); if (!event.target.value) setEditTime(''); }} /></label>
        <label className="form-control gap-1"><span className="text-sm font-medium">Time (optional)</span>
          <input type="time" className="input input-bordered w-full" disabled={!editDate} value={editTime} onChange={(event) => setEditTime(event.target.value)} /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="checkbox checkbox-sm" checked={editUrgent}
          onChange={(event) => setEditUrgent(event.target.checked)} />Urgent task</label>
      </div>}
      {dialog.type === 'notes' && <label className="form-control gap-1"><span className="text-sm font-medium">Notes</span>
        <textarea className="textarea textarea-bordered min-h-36 w-full" maxLength={10000} value={editNotes}
          placeholder="Write notes for this task…" onChange={(event) => setEditNotes(event.target.value)} /></label>}
      {dialog.type === 'breakdown' && <label className="form-control gap-1"><span className="text-sm font-medium">Smaller tasks, one per line</span>
        <textarea className="textarea textarea-bordered min-h-36 w-full" value={parts} onChange={(event) => setParts(event.target.value)}
          placeholder={'First step\nSecond step'} />
        <span className="muted text-xs">The original task will be marked complete. New tasks inherit its schedule and urgency.</span></label>}
      {dialog.type !== 'review' && <div className="modal-action flex-wrap">
        <button type="button" className="btn btn-outline" disabled={busy} onClick={closeDialog}>Cancel</button>
        {dialog.type === 'delete' ? <button type="button" className="btn btn-error" disabled={busy} onClick={() => void removeTask(dialog.todo)}>Delete task</button>
          : dialog.type === 'breakdown' ? <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void splitTask(dialog.todo)}>Create smaller tasks</button>
          : <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void patchTodo(dialog.todo,
            dialog.type === 'notes' ? { notes: editNotes } : { scheduledDate: editDate || null, scheduledTime: editDate ? editTime || null : null, urgent: editUrgent }, true)}>Save changes</button>}
      </div>}
      {dialogError && <p role="alert" className="text-error mt-3 text-sm">{dialogError}</p>}
    </Modal>}
  </div>;
}
