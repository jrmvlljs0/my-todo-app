import { useEffect, useRef, useState, type FormEvent } from 'react';
import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, isToday, parseISO, startOfMonth, startOfWeek } from 'date-fns';
import { CalendarClock, CalendarDays, Check, ChevronLeft, ChevronRight, Clock, FileText, ListTodo, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Calendar } from '@/components/ui/calendar';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

type Todo = {
  id: string; title: string; completed: boolean; notes: string; createdAt: string;
  scheduledDate: string | null; scheduledTime: string | null;
};
type Filter = 'all' | 'active' | 'done';
type DialogState = { type: 'schedule' | 'notes' | 'delete'; todo: Todo } | null;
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
function readDraft(key: string) {
  try { return localStorage.getItem(key) ?? ''; } catch { return ''; }
}

function TaskCard({ todo, onAction, onComplete, busy }: {
  todo: Todo; onAction: (type: NonNullable<DialogState>['type'], todo: Todo) => void;
  onComplete: (todo: Todo, completed: boolean) => void; busy: boolean;
}) {
  return (
    <Card className="gap-0 py-0 shadow-none">
      <CardContent className="flex flex-wrap items-start gap-3 p-4">
        <Checkbox checked={todo.completed} disabled={busy} onCheckedChange={(value) => onComplete(todo, value === true)}
          aria-label={'Mark ' + todo.title + (todo.completed ? ' active' : ' complete')} className="mt-1" />
        <div className="min-w-0 flex-1 space-y-2">
          <h3 className={cn('break-words text-sm font-semibold leading-5', todo.completed && 'text-muted-foreground line-through')}>{todo.title}</h3>
          {todo.notes?.trim() && <p className="line-clamp-3 whitespace-pre-wrap break-words text-sm leading-5 text-muted-foreground">{todo.notes}</p>}
          <div className="flex flex-wrap items-center gap-2">
            {todo.scheduledDate ? (
              <Badge variant="secondary" className="gap-1.5 font-normal">
                <CalendarDays className="size-3" />{dateLabel(todo.scheduledDate)}
                {todo.scheduledTime && <><span>·</span><Clock className="size-3" />{timeLabel(todo.scheduledTime)}</>}
              </Badge>
            ) : <span className="text-xs text-muted-foreground">Unscheduled</span>}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-1">
          <Button type="button" variant="ghost" size="icon-sm" disabled={busy} title="Schedule task" aria-label={'Schedule ' + todo.title} onClick={() => onAction('schedule', todo)}><CalendarClock /></Button>
          <Button type="button" variant="ghost" size="icon-sm" disabled={busy} title="Edit notes" aria-label={'Edit notes for ' + todo.title} onClick={() => onAction('notes', todo)}><FileText /></Button>
          <Button type="button" variant="ghost" size="icon-sm" disabled={busy} title="Delete task" aria-label={'Delete ' + todo.title} onClick={() => onAction('delete', todo)}><Trash2 /></Button>
        </div>
      </CardContent>
    </Card>
  );
}

export default function TodoDashboard() {
  const [todos, setTodos] = useState<Todo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState('tasks');
  const [filter, setFilter] = useState<Filter>('all');
  const [title, setTitle] = useState(() => readDraft('daylight-todo-draft'));
  const [draftDate, setDraftDate] = useState(() => readDraft('daylight-todo-draft-date'));
  const [draftTime, setDraftTime] = useState(() => readDraft('daylight-todo-draft-time'));
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [selectedDate, setSelectedDate] = useState(() => dateKey(new Date()));
  const [dialog, setDialog] = useState<DialogState>(null);
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editMonth, setEditMonth] = useState(() => startOfMonth(new Date()));
  const [editNotes, setEditNotes] = useState('');
  const [dialogError, setDialogError] = useState('');
  const titleInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    request<Todo[]>().then((data) => { if (active) setTodos(data); })
      .catch((err: Error) => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    try {
      for (const [key, value] of [['daylight-todo-draft', title], ['daylight-todo-draft-date', draftDate], ['daylight-todo-draft-time', draftTime]]) {
        if (value) localStorage.setItem(key, value); else localStorage.removeItem(key);
      }
    } catch { /* Draft storage is optional. */ }
  }, [title, draftDate, draftTime]);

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
  function openDialog(type: NonNullable<DialogState>['type'], todo: Todo) {
    setEditDate(todo.scheduledDate ?? ''); setEditTime(todo.scheduledTime ?? '');
    setEditMonth(startOfMonth(todo.scheduledDate ? parseISO(todo.scheduledDate) : new Date()));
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
  const remaining = todos.filter((todo) => !todo.completed).length;
  const visible = todos.filter((todo) => filter === 'all' || (filter === 'done' ? todo.completed : !todo.completed));
  const days = eachDayOfInterval({ start: startOfWeek(startOfMonth(month)), end: endOfWeek(endOfMonth(month)) });
  const tasksOn = (key: string) => todos.filter((todo) => todo.scheduledDate === key)
    .sort((a, b) => (a.scheduledTime ?? '99:99').localeCompare(b.scheduledTime ?? '99:99'));
  const selectedTasks = tasksOn(selectedDate);
  const renderTask = (todo: Todo) => <TaskCard key={todo.id} todo={todo} busy={busy} onAction={openDialog} onComplete={completeTask} />;

  return (
    <div className="min-h-screen bg-muted/30">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-8">
          <div className="flex items-center gap-3">
            <div className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground"><Check className="size-5" /></div>
            <div><div className="text-base font-semibold tracking-tight">Daylight</div><div className="text-xs text-muted-foreground">Task workspace</div></div>
          </div>
          <div className="hidden text-sm text-muted-foreground sm:block">{format(new Date(), 'EEEE, MMMM d')}</div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-8 sm:py-10">
        <div className="space-y-1">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Task workspace</h1>
          <p className="text-sm text-muted-foreground">Organize your tasks, keep notes, and plan your schedule.</p>
        </div>
        {error && <div role="alert" className="rounded-lg border border-destructive/30 bg-background px-4 py-3 text-sm text-destructive">{error} <Button variant="link" size="sm" onClick={() => { setError(''); setLoading(true); request<Todo[]>().then(setTodos).catch((err: Error) => setError(err.message)).finally(() => setLoading(false)); }}>Reload</Button></div>}
        <Tabs value={view} onValueChange={setView} className="gap-5">
          <TabsList>
            <TabsTrigger value="tasks"><ListTodo />Tasks</TabsTrigger>
            <TabsTrigger value="calendar"><CalendarDays />Calendar</TabsTrigger>
          </TabsList>
          <TabsContent value="tasks" className="space-y-6">
            <Card>
              <CardHeader><CardTitle>New task</CardTitle><CardDescription>Add a task and optionally choose when to do it.</CardDescription></CardHeader>
              <CardContent>
                <form onSubmit={addTask} className="space-y-4">
                  <div className="space-y-2"><Label htmlFor="task-title">Task title</Label><Input id="task-title" ref={titleInput} placeholder="What needs doing?" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} required /></div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2"><Label htmlFor="task-date">Date</Label><Input id="task-date" type="date" value={draftDate} onChange={(event) => { setDraftDate(event.target.value); if (!event.target.value) setDraftTime(''); }} /></div>
                    <div className="space-y-2"><Label htmlFor="task-time">Time (optional)</Label><Input id="task-time" type="time" value={draftTime} disabled={!draftDate} onChange={(event) => setDraftTime(event.target.value)} /></div>
                  </div>
                  <Button type="submit" disabled={busy || !title.trim()}><Plus />Add task</Button>
                </form>
              </CardContent>
            </Card>
            <section className="space-y-3" aria-label="Task list">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><h2 className="text-xl font-semibold tracking-tight">Tasks</h2><p className="text-sm text-muted-foreground">{remaining} remaining</p></div>
                <div className="flex gap-1" aria-label="Filter tasks">
                  {(['all', 'active', 'done'] as Filter[]).map((item) => <Button key={item} type="button" size="sm" variant={filter === item ? 'secondary' : 'ghost'} aria-pressed={filter === item} onClick={() => setFilter(item)}>{item === 'all' ? 'All' : item === 'active' ? 'To do' : 'Done'}</Button>)}
                </div>
              </div>
              {loading ? <p className="text-sm text-muted-foreground">Loading tasks…</p> : visible.length ? <div className="space-y-2">{visible.map(renderTask)}</div> : <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">No tasks in this view yet.</CardContent></Card>}
            </section>
          </TabsContent>
          <TabsContent value="calendar" className="space-y-5">
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div><CardTitle>{format(month, 'MMMM yyyy')}</CardTitle><CardDescription>Select a day to see its tasks.</CardDescription></div>
                  <div className="flex items-center gap-1">
                    <Button type="button" variant="outline" size="sm" onClick={() => { const now = new Date(); setMonth(startOfMonth(now)); setSelectedDate(dateKey(now)); }}>Today</Button>
                    <Button type="button" variant="ghost" size="icon-sm" aria-label="Previous month" onClick={() => changeMonth(addMonths(month, -1))}><ChevronLeft /></Button>
                    <Button type="button" variant="ghost" size="icon-sm" aria-label="Next month" onClick={() => changeMonth(addMonths(month, 1))}><ChevronRight /></Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="overflow-hidden">
                <div className="grid grid-cols-7 border-l border-t">
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <div key={day} className="border-b border-r bg-muted/50 px-1 py-2 text-center text-xs font-medium text-muted-foreground">{day}</div>)}
                  {days.map((day) => {
                    const key = dateKey(day); const items = tasksOn(key); const selected = key === selectedDate;
                    return <button key={key} type="button" aria-label={dateLabel(key) + ', ' + items.length + ' tasks'} aria-pressed={selected}
                      onClick={() => { setSelectedDate(key); if (!isSameMonth(day, month)) setMonth(startOfMonth(day)); }}
                      className={cn('min-h-16 min-w-0 border-b border-r p-1 text-left align-top transition-colors hover:bg-accent sm:min-h-24 sm:p-2', !isSameMonth(day, month) && 'bg-muted/40 text-muted-foreground', selected && 'bg-accent ring-1 ring-inset ring-ring')}>
                      <span className={cn('inline-grid size-6 place-items-center rounded-full text-xs font-medium', isToday(day) && 'bg-primary text-primary-foreground')}>{format(day, 'd')}</span>
                      <span className="mt-1 hidden space-y-1 sm:block">
                        {items.slice(0, 2).map((item) => <span key={item.id} className={cn('block truncate rounded bg-secondary px-1.5 py-0.5 text-xs', item.completed && 'text-muted-foreground line-through')}>{item.title}</span>)}
                        {items.length > 2 && <span className="block text-xs text-muted-foreground">+{items.length - 2} more</span>}
                      </span>
                      {items.length > 0 && <span className="mt-1 flex items-center gap-1 text-xs text-muted-foreground sm:hidden"><span className="size-1.5 rounded-full bg-primary" />{items.length}</span>}
                    </button>;
                  })}
                </div>
              </CardContent>
            </Card>
            <section className="space-y-3" aria-label="Selected day tasks">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><h2 className="text-xl font-semibold tracking-tight">{dateLabel(selectedDate)}</h2><p className="text-sm text-muted-foreground">{selectedTasks.length} scheduled {selectedTasks.length === 1 ? 'task' : 'tasks'}</p></div>
                <Button type="button" variant="outline" size="sm" onClick={scheduleOnDay}><Plus />Add for this day</Button>
              </div>
              {loading ? <p className="text-sm text-muted-foreground">Loading tasks…</p> : selectedTasks.length ? <div className="space-y-2">{selectedTasks.map(renderTask)}</div> : <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">No tasks scheduled for this day.</CardContent></Card>}
            </section>
          </TabsContent>
        </Tabs>
      </main>
      <Dialog open={Boolean(dialog)} onOpenChange={(open) => { if (!open && !busy) setDialog(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          {dialog && <>
            <DialogHeader>
              <DialogTitle>{dialog.type === 'schedule' ? 'Schedule task' : dialog.type === 'notes' ? 'Task notes' : 'Delete task'}</DialogTitle>
              <DialogDescription>{dialog.type === 'delete' ? 'Delete “' + dialog.todo.title + '”? This cannot be undone.' : dialog.todo.title}</DialogDescription>
            </DialogHeader>
            {dialog.type === 'schedule' && <div className="space-y-4">
              <div className="space-y-2"><Label htmlFor="edit-date">Date</Label><Input id="edit-date" type="date" value={editDate} onChange={(event) => { setEditDate(event.target.value); if (event.target.value) setEditMonth(startOfMonth(parseISO(event.target.value))); else setEditTime(''); }} /></div>
              <div className="flex justify-center rounded-lg border"><Calendar mode="single" selected={editDate ? parseISO(editDate) : undefined} month={editMonth} onMonthChange={setEditMonth} onSelect={(date) => { setEditDate(date ? dateKey(date) : ''); if (!date) setEditTime(''); }} /></div>
              <div className="space-y-2"><Label htmlFor="edit-time">Time (optional)</Label><Input id="edit-time" type="time" value={editTime} disabled={!editDate} onChange={(event) => setEditTime(event.target.value)} /></div>
            </div>}
            {dialog.type === 'notes' && <div className="space-y-2"><Label htmlFor="edit-notes">Notes</Label><Textarea id="edit-notes" className="min-h-36" maxLength={10000} placeholder="Write notes for this task…" value={editNotes} onChange={(event) => setEditNotes(event.target.value)} /></div>}
            {dialogError && <p role="alert" className="text-sm text-destructive">{dialogError}</p>}
            <DialogFooter>
              {dialog.type === 'schedule' && <Button type="button" variant="ghost" disabled={busy} onClick={() => { setEditDate(''); setEditTime(''); }}>Clear date</Button>}
              <Button type="button" variant="outline" disabled={busy} onClick={() => setDialog(null)}>Cancel</Button>
              <Button type="button" variant={dialog.type === 'delete' ? 'destructive' : 'default'} disabled={busy} onClick={saveDialog}>{busy ? 'Saving…' : dialog.type === 'delete' ? 'Delete task' : 'Save changes'}</Button>
            </DialogFooter>
          </>}
        </DialogContent>
      </Dialog>
    </div>
  );
}
