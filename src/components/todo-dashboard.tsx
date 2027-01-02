import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, isToday, parseISO, startOfMonth, startOfWeek } from 'date-fns';
import { CalendarClock, CalendarDays, Check, ChevronLeft, ChevronRight, FileText, ListTodo, Palette, Plus, Trash2 } from 'lucide-react';

type Todo = {
  id: string; title: string; completed: boolean; notes: string; createdAt: string;
  scheduledDate: string | null; scheduledTime: string | null;
};
type Filter = 'all' | 'active' | 'done';
type Action = 'schedule' | 'notes' | 'delete';
type Layout = 'workspace' | 'focus' | 'planner';
const themes = ['light', 'dark', 'cupcake', 'emerald', 'corporate', 'nord', 'sunset', 'synthwave', 'forest'] as const;
type Theme = typeof themes[number];
const layouts: { id: Layout; name: string; description: string }[] = [
  { id: 'workspace', name: 'Workspace', description: 'Task form and list side by side.' },
  { id: 'focus', name: 'Focus', description: 'A centered, single-column task list.' },
  { id: 'planner', name: 'Planner', description: 'Calendar and daily agenda side by side.' },
];
const dateKey = (date: Date) => format(date, 'yyyy-MM-dd');
const dateLabel = (date: string) => format(parseISO(date), 'EEE, MMM d, yyyy');
const timeLabel = (time: string) => {
  const [hours, minutes] = time.split(':').map(Number);
  return format(new Date(2000, 0, 1, hours, minutes), 'h:mm a');
};

async function request<T>(options?: RequestInit, url = '/api/todos'): Promise<T> {
  const response = await fetch(url, options);
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error ?? 'Could not access tasks. Please try again.');
  }
  return response.status === 204 ? undefined as T : response.json();
}
const jsonRequest = (method: string, body: unknown): RequestInit => ({
  method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
function readStorage(key: string) {
  try { return localStorage.getItem(key) ?? ''; } catch { return ''; }
}
function writeStorage(key: string, value: string) {
  try {
    if (value) localStorage.setItem(key, value); else localStorage.removeItem(key);
  } catch { /* Browser storage is optional. */ }
}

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

function TaskCard({ todo, onAction, onComplete, busy }: {
  todo: Todo; onAction: (type: Action, todo: Todo) => void;
  onComplete: (todo: Todo, completed: boolean) => void; busy: boolean;
}) {
  return <article className="card surface">
    <div className="card-body p-4 task-row">
      <input type="checkbox" className="checkbox checkbox-primary" checked={todo.completed} disabled={busy}
        aria-label={'Mark ' + todo.title + (todo.completed ? ' active' : ' complete')}
        onChange={(event) => onComplete(todo, event.target.checked)} />
      <div className="task-copy">
        <h3 className={'font-semibold ' + (todo.completed ? 'line-through muted' : '')}>{todo.title}</h3>
        {todo.notes?.trim() && <p className="muted mt-1 whitespace-pre-wrap text-sm line-clamp-3">{todo.notes}</p>}
        <div className="mt-2">
          {todo.scheduledDate ? <span className="badge badge-outline gap-1.5 h-auto py-1">
            <CalendarDays size={13} />{dateLabel(todo.scheduledDate)}
            {todo.scheduledTime && <span>· {timeLabel(todo.scheduledTime)}</span>}
          </span> : <span className="muted text-xs">Unscheduled</span>}
        </div>
      </div>
      <div className="task-actions">
        <button type="button" className="btn btn-ghost btn-sm btn-square" disabled={busy} title="Schedule task"
          aria-label={'Schedule ' + todo.title} onClick={() => onAction('schedule', todo)}><CalendarClock size={17} /></button>
        <button type="button" className="btn btn-ghost btn-sm btn-square" disabled={busy} title="Edit notes"
          aria-label={'Edit notes for ' + todo.title} onClick={() => onAction('notes', todo)}><FileText size={17} /></button>
        <button type="button" className="btn btn-ghost btn-sm btn-square" disabled={busy} title="Delete task"
          aria-label={'Delete ' + todo.title} onClick={() => onAction('delete', todo)}><Trash2 size={17} /></button>
      </div>
    </div>
  </article>;
}

export default function TodoDashboard() {
  const [todos, setTodos] = useState<Todo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<'tasks' | 'calendar'>(() => readStorage('daylight-layout') === 'planner' ? 'calendar' : 'tasks');
  const [filter, setFilter] = useState<Filter>('all');
  const [title, setTitle] = useState(() => readStorage('daylight-todo-draft'));
  const [draftDate, setDraftDate] = useState(() => readStorage('daylight-todo-draft-date'));
  const [draftTime, setDraftTime] = useState(() => readStorage('daylight-todo-draft-time'));
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [selectedDate, setSelectedDate] = useState(() => dateKey(new Date()));
  const [dialog, setDialog] = useState<{ type: Action; todo: Todo } | null>(null);
  const [appearance, setAppearance] = useState(false);
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = readStorage('daylight-theme');
    return themes.find((item) => item === saved) ?? 'light';
  });
  const [layout, setLayout] = useState<Layout>(() => {
    const saved = readStorage('daylight-layout');
    return layouts.find((item) => item.id === saved)?.id ?? 'workspace';
  });
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [dialogError, setDialogError] = useState('');
  const titleInput = useRef<HTMLInputElement>(null);

  function loadTasks() {
    setLoading(true); setError('');
    request<Todo[]>().then(setTodos).catch((err: Error) => setError(err.message)).finally(() => setLoading(false));
  }
  useEffect(() => { loadTasks(); }, []);
  useEffect(() => {
    writeStorage('daylight-todo-draft', title);
    writeStorage('daylight-todo-draft-date', draftDate);
    writeStorage('daylight-todo-draft-time', draftTime);
  }, [title, draftDate, draftTime]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    writeStorage('daylight-theme', theme);
  }, [theme]);
  useEffect(() => { writeStorage('daylight-layout', layout); }, [layout]);

  const replaceTodo = (updated: Todo) => setTodos((items) => items.map((item) => item.id === updated.id ? updated : item));
  async function addTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim()) return;
    setBusy(true); setError('');
    try {
      const todo = await request<Todo>(jsonRequest('POST', { title: title.trim(), scheduledDate: draftDate || null, scheduledTime: draftDate ? draftTime || null : null }));
      setTodos((items) => [todo, ...items]); setTitle(''); setDraftDate(''); setDraftTime(''); setFilter('all');
      titleInput.current?.focus();
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }
  async function completeTask(todo: Todo, completed: boolean) {
    setBusy(true); setError('');
    try { replaceTodo(await request<Todo>(jsonRequest('PATCH', { id: todo.id, completed }))); }
    catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }
  function openDialog(type: Action, todo: Todo) {
    setEditDate(todo.scheduledDate ?? ''); setEditTime(todo.scheduledTime ?? '');
    setEditNotes(todo.notes ?? ''); setDialogError(''); setDialog({ type, todo });
  }
  async function saveDialog() {
    if (!dialog) return;
    setBusy(true); setDialogError('');
    try {
      if (dialog.type === 'delete') {
        await request<void>({ method: 'DELETE' }, '/api/todos?id=' + encodeURIComponent(dialog.todo.id));
        setTodos((items) => items.filter((item) => item.id !== dialog.todo.id));
      } else {
        const changes = dialog.type === 'notes' ? { notes: editNotes } : { scheduledDate: editDate || null, scheduledTime: editDate ? editTime || null : null };
        replaceTodo(await request<Todo>(jsonRequest('PATCH', { id: dialog.todo.id, ...changes })));
      }
      setDialog(null);
    } catch (err) { setDialogError((err as Error).message); } finally { setBusy(false); }
  }
  function changeMonth(next: Date) { setMonth(startOfMonth(next)); setSelectedDate(dateKey(startOfMonth(next))); }
  function scheduleOnDay() {
    setDraftDate(selectedDate); setView('tasks');
    setTimeout(() => titleInput.current?.focus(), 0);
  }
  function chooseLayout(next: Layout) {
    setLayout(next);
    setView(next === 'planner' ? 'calendar' : 'tasks');
  }
  const remaining = todos.filter((todo) => !todo.completed).length;
  const visible = todos.filter((todo) => filter === 'all' || (filter === 'done' ? todo.completed : !todo.completed));
  const days = eachDayOfInterval({ start: startOfWeek(startOfMonth(month)), end: endOfWeek(endOfMonth(month)) });
  const tasksOn = (key: string) => todos.filter((todo) => todo.scheduledDate === key)
    .sort((a, b) => (a.scheduledTime ?? '99:99').localeCompare(b.scheduledTime ?? '99:99'));
  const selectedTasks = tasksOn(selectedDate);
  const renderTask = (todo: Todo) => <TaskCard key={todo.id} todo={todo} busy={busy} onAction={openDialog} onComplete={completeTask} />;

  const composer = <section className="card surface">
    <div className="card-body gap-4">
      <div><h2 className="card-title">New task</h2><p className="muted text-sm">Add a task and optionally schedule it.</p></div>
      <form onSubmit={addTask} className="flex flex-col gap-3">
        <label className="form-control gap-1" htmlFor="task-title"><span className="text-sm font-medium">Task title</span>
          <input id="task-title" ref={titleInput} className="input input-bordered w-full" placeholder="What needs doing?"
            value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} required /></label>
        <label className="form-control gap-1" htmlFor="task-date"><span className="text-sm font-medium">Date (optional)</span>
          <input id="task-date" className="input input-bordered w-full" type="date" value={draftDate}
            onChange={(event) => { setDraftDate(event.target.value); if (!event.target.value) setDraftTime(''); }} /></label>
        <label className="form-control gap-1" htmlFor="task-time"><span className="text-sm font-medium">Time (optional)</span>
          <input id="task-time" className="input input-bordered w-full" type="time" value={draftTime}
            disabled={!draftDate} onChange={(event) => setDraftTime(event.target.value)} /></label>
        <button type="submit" className="btn btn-primary mt-1" disabled={busy || !title.trim()}><Plus size={17} />Add task</button>
      </form>
    </div>
  </section>;

  return <div className="min-h-screen">
    <header className="surface border-x-0 border-t-0">
      <div className="workspace-shell flex flex-wrap items-center justify-between gap-3 !py-3">
        <div className="flex items-center gap-3">
          <div className="btn btn-primary btn-square pointer-events-none"><Check size={20} /></div>
          <div><div className="font-bold">Daylight</div><div className="muted text-xs">Task workspace</div></div>
        </div>
        <div className="flex items-center gap-3">
          <span className="muted hidden text-sm sm:inline">{format(new Date(), 'EEEE, MMMM d')}</span>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setAppearance(true)}><Palette size={16} />Appearance</button>
        </div>
      </div>
    </header>
    <main className={'workspace-shell ' + (layout === 'focus' ? 'focus-layout' : layout === 'planner' ? 'planner-layout' : '')}>
      <div className="mb-6">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Task workspace</h1>
        <p className="muted mt-1">Organize your tasks, keep notes, and plan your schedule.</p>
      </div>
      {error && <div role="alert" className="alert alert-error mb-4"><span>{error}</span>
        <button type="button" className="btn btn-sm" onClick={loadTasks}>Reload</button></div>}
      <nav aria-label="Workspace views" className="tabs tabs-box mb-6 w-fit">
        <button type="button" aria-pressed={view === 'tasks'} className={'tab gap-2 ' + (view === 'tasks' ? 'tab-active' : '')}
          onClick={() => setView('tasks')}><ListTodo size={16} />Tasks</button>
        <button type="button" aria-pressed={view === 'calendar'} className={'tab gap-2 ' + (view === 'calendar' ? 'tab-active' : '')}
          onClick={() => setView('calendar')}><CalendarDays size={16} />Calendar</button>
      </nav>
      {view === 'tasks' ? <div className="workspace-grid">
        {composer}
        <section aria-label="Task list" className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="text-xl font-bold">Tasks</h2><p className="muted text-sm">{remaining} remaining</p></div>
            <div className="join" aria-label="Filter tasks">
              {(['all', 'active', 'done'] as Filter[]).map((item) => <button type="button" key={item}
                className={'btn btn-sm join-item ' + (filter === item ? 'btn-primary' : 'btn-ghost')}
                aria-pressed={filter === item} onClick={() => setFilter(item)}>{item === 'all' ? 'All' : item === 'active' ? 'To do' : 'Done'}</button>)}
            </div>
          </div>
          {loading ? <p className="muted">Loading tasks…</p> : visible.length ? <div className="flex flex-col gap-2">{visible.map(renderTask)}</div>
            : <div className="card surface"><div className="card-body muted text-center">No tasks in this view yet.</div></div>}
        </section>
      </div> : <div className="calendar-layout flex flex-col gap-5">
        <section className="card surface">
          <div className="card-body gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><h2 className="card-title">{format(month, 'MMMM yyyy')}</h2><p className="muted text-sm">Select a day to see its tasks.</p></div>
              <div className="flex items-center gap-1">
                <button type="button" className="btn btn-outline btn-sm" onClick={() => { const now = new Date(); setMonth(startOfMonth(now)); setSelectedDate(dateKey(now)); }}>Today</button>
                <button type="button" className="btn btn-ghost btn-sm btn-square" aria-label="Previous month" onClick={() => changeMonth(addMonths(month, -1))}><ChevronLeft size={18} /></button>
                <button type="button" className="btn btn-ghost btn-sm btn-square" aria-label="Next month" onClick={() => changeMonth(addMonths(month, 1))}><ChevronRight size={18} /></button>
              </div>
            </div>
            <div className="calendar-grid">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <div key={day}
                className="border-r border-b border-base-300 bg-base-200 py-2 text-center text-xs font-medium">{day}</div>)}
              {days.map((day) => {
                const key = dateKey(day); const items = tasksOn(key);
                return <button key={key} type="button" className={'calendar-cell ' + (!isSameMonth(day, month) ? 'calendar-outside' : '')}
                  aria-label={dateLabel(key) + ', ' + items.length + ' tasks'} aria-pressed={key === selectedDate}
                  onClick={() => { setSelectedDate(key); if (!isSameMonth(day, month)) setMonth(startOfMonth(day)); }}>
                  <span className={isToday(day) ? 'badge badge-primary' : 'text-sm font-medium'}>{format(day, 'd')}</span>
                  {items.slice(0, 2).map((item) => <span key={item.id} className={'calendar-task-title mt-1 block truncate text-xs ' + (item.completed ? 'line-through muted' : '')}>{item.title}</span>)}
                  {items.length > 0 && <span className="badge badge-primary badge-xs mt-1">{items.length}</span>}
                </button>;
              })}
            </div>
          </div>
        </section>
        <section aria-label="Selected day tasks">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div><h2 className="text-xl font-bold">{dateLabel(selectedDate)}</h2><p className="muted text-sm">{selectedTasks.length} scheduled tasks</p></div>
            <button type="button" className="btn btn-outline btn-sm" onClick={scheduleOnDay}><Plus size={16} />Add for this day</button>
          </div>
          {loading ? <p className="muted">Loading tasks…</p> : selectedTasks.length ? <div className="flex flex-col gap-2">{selectedTasks.map(renderTask)}</div>
            : <div className="card surface"><div className="card-body muted text-center">No tasks scheduled for this day.</div></div>}
        </section>
      </div>}
    </main>
    {appearance && <Modal title="Appearance" description="Choose a layout and daisyUI theme for this browser." onClose={() => setAppearance(false)}>
      <div className="mt-4">
        <h3 className="mb-2 font-semibold">Templates</h3>
        <div className="grid gap-2 sm:grid-cols-3">
          {layouts.map((item) => <button key={item.id} type="button"
            className={'card surface p-2 text-left ' + (layout === item.id ? 'ring-2 ring-primary' : '')}
            aria-pressed={layout === item.id} onClick={() => chooseLayout(item.id)}>
            <div className={'template-preview ' + item.id}><span /><span /><span className={item.id === 'workspace' ? 'hidden' : ''} /></div>
            <span className="mt-2 font-semibold">{item.name}</span><span className="muted text-xs">{item.description}</span>
          </button>)}
        </div>
        <h3 className="mt-5 mb-2 font-semibold">Themes</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {themes.map((item) => <button key={item} type="button" data-theme={item}
            className={'theme-sample rounded-lg p-2 text-left ' + (theme === item ? 'ring-2 ring-primary' : '')}
            aria-pressed={theme === item} onClick={() => setTheme(item)}>
            <span className="flex gap-1"><span className="bg-primary size-4 rounded" /><span className="bg-secondary size-4 rounded" />
              <span className="bg-accent size-4 rounded" /><span className="bg-neutral size-4 rounded" /></span>
            <span className="mt-1 block text-sm capitalize">{item}</span>
          </button>)}
        </div>
      </div>
      <div className="modal-action"><button type="button" className="btn btn-primary" onClick={() => setAppearance(false)}>Done</button></div>
    </Modal>}
    {dialog && <Modal title={dialog.type === 'schedule' ? 'Schedule task' : dialog.type === 'notes' ? 'Task notes' : 'Delete task'}
      description={dialog.type === 'delete' ? 'Delete “' + dialog.todo.title + '”? This cannot be undone.' : dialog.todo.title}
      onClose={() => { if (!busy) setDialog(null); }}>
      {dialog.type === 'schedule' && <div className="flex flex-col gap-3">
        <label className="form-control gap-1" htmlFor="edit-date"><span className="text-sm font-medium">Date</span>
          <input id="edit-date" type="date" className="input input-bordered w-full" value={editDate}
            onChange={(event) => { setEditDate(event.target.value); if (!event.target.value) setEditTime(''); }} /></label>
        <label className="form-control gap-1" htmlFor="edit-time"><span className="text-sm font-medium">Time (optional)</span>
          <input id="edit-time" type="time" className="input input-bordered w-full" value={editTime} disabled={!editDate}
            onChange={(event) => setEditTime(event.target.value)} /></label>
      </div>}
      {dialog.type === 'notes' && <label className="form-control gap-1" htmlFor="edit-notes"><span className="text-sm font-medium">Notes</span>
        <textarea id="edit-notes" className="textarea textarea-bordered min-h-36 w-full" maxLength={10000}
          placeholder="Write notes for this task…" value={editNotes} onChange={(event) => setEditNotes(event.target.value)} /></label>}
      {dialogError && <p role="alert" className="text-error mt-3 text-sm">{dialogError}</p>}
      <div className="modal-action flex-wrap">
        {dialog.type === 'schedule' && <button type="button" className="btn btn-ghost" disabled={busy}
          onClick={() => { setEditDate(''); setEditTime(''); }}>Clear date</button>}
        <button type="button" className="btn btn-outline" disabled={busy} onClick={() => setDialog(null)}>Cancel</button>
        <button type="button" className={'btn ' + (dialog.type === 'delete' ? 'btn-error' : 'btn-primary')} disabled={busy}
          onClick={saveDialog}>{busy ? 'Saving…' : dialog.type === 'delete' ? 'Delete task' : 'Save changes'}</button>
      </div>
    </Modal>}
  </div>;
}
