'use strict';
const KEY = 'studentos.v1';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysTo = date => Math.round((new Date(date) - new Date(day())) / 864e5);
const mins = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
const blank = () => ({ profile: null, tasks: [], sessions: [], exams: [], prefs: { theme: 'dark', focus: 25, goal: 10 }, timer: null });

/* ---------- storage ---------- */
function valid(d) {
  const list = (a, ok) => Array.isArray(a) && a.every(x => x && /^\w+$/.test(x.id) && ok(x));
  const date = v => /^\d{4}-\d{2}-\d{2}$/.test(v);
  return !!d && !!d.prefs && ['dark', 'light'].includes(d.prefs.theme) && d.prefs.focus > 0 && d.prefs.goal > 0 &&
    (d.profile === null || Array.isArray(d.profile?.subjects) && d.profile.subjects.every(v => /^[\w +-]+$/.test(v))) &&
    list(d.tasks, t => typeof t.title === 'string' && (t.due === '' || date(t.due))) &&
    list(d.sessions, s => Number.isFinite(s.minutes) && date(s.date)) &&
    list(d.exams, e => typeof e.name === 'string' && date(e.date));
}
let db = blank();
try {
  const raw = localStorage.getItem(KEY);
  if (raw) {
    try {
      const d = JSON.parse(raw);
      if (!valid(d)) throw 0;
      db = d;
    } catch {
      localStorage.setItem(KEY + '.backup', raw);
      setTimeout(() => toast('Saved data was damaged. A backup copy was kept.'));
    }
  }
} catch { setTimeout(() => toast('Storage is blocked, so changes will not be saved.')); }

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch { toast('Could not save. Export your data from Settings.'); }
}
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.id);
  toast.id = setTimeout(() => t.classList.remove('show'), 2800);
}

/* ---------- onboarding ---------- */
let step = 0, draft = {};
function subjectsFor(p) {
  if (p.level === 'see') return ['Science', 'Mathematics', 'English', 'Nepali', 'Social Studies', p.opt1, p.opt2];
  if (p.stream === 'cs') return ['Physics', 'Chemistry', 'Mathematics', 'Computer Science', 'English', 'Nepali'];
  return ['Physics', 'Chemistry', 'Biology', p.bio, 'English', 'Nepali'];
}
const radios = (name, options) => options.map(([v, text]) =>
  `<label class="choice"><input type="radio" name="${name}" value="${v}" required ${draft[name] === v ? 'checked' : ''}>${text}</label>`).join('');
const same = list => list.map(v => [v, v]);

function wizard(start = 0) {
  step = start;
  draft = { name: '', ...db.profile };
  drawStep();
  $('#modal').showModal();
}
function drawStep() {
  let body;
  if (step === 0) body = `<h1>Welcome to StudentOS</h1><p class="mute">Your academic journey, organized in one place.</p><br>
    <label>Your name (optional)<input name="name" maxlength="30" value="${esc(draft.name)}"></label>`;
  if (step === 1) body = `<h2>Choose your academic level</h2>${radios('level', [['see', 'Class 10 (SEE)'], ['plus2', '+2 Science (Class 11 or 12)']])}`;
  if (step === 2) body = draft.level === 'see'
    ? `<h2>Your subjects</h2><p class="mute">Compulsory: Science, Mathematics, English, Nepali, Social Studies (Samajik)</p><br>
       <fieldset><legend>Choose one</legend>${radios('opt1', same(['Computer Science', 'Accountancy']))}</fieldset>
       <fieldset><legend>And one more</legend>${radios('opt2', same(['Optional Mathematics', 'Economics']))}</fieldset>`
    : `<h2>Choose your stream</h2>${radios('stream', [['cs', 'Computer Science'], ['bio', 'Biology']])}
       ${draft.stream === 'bio' ? `<fieldset><legend>Choose your optional subject</legend>${radios('bio', same(['Mathematics', 'Social Studies']))}</fieldset>` : ''}`;
  if (step === 3) body = `<h2>Review</h2><p>${esc(draft.name || 'Student')}<br>${draft.level === 'see' ? 'Class 10 (SEE)' : '+2 Science, ' + (draft.stream === 'cs' ? 'Computer Science' : 'Biology')}</p>
    <ul style="margin:12px 0 16px 20px">${subjectsFor(draft).map(s => `<li>${s}</li>`).join('')}</ul>`;
  $('#modal').innerHTML = `<form data-form="wizard"><progress max="4" value="${step + 1}" aria-label="Setup progress"></progress><br><br>${body}
    <div class="row">${step ? '<button type="button" data-a="back">Back</button>' : ''}${db.profile ? '<button type="button" data-a="close">Cancel</button>' : ''}
    <button class="primary">${step === 3 ? 'Finish setup' : 'Continue'}</button></div></form>`;
}
function finish() {
  const subjects = subjectsFor(draft);
  const lost = (db.profile?.subjects || []).filter(s => !subjects.includes(s) && [...db.tasks, ...db.sessions].some(r => r.subject === s));
  if (lost.length && !confirm(`${lost.join(', ')} has saved tasks or study time. Remove from your subjects? The records are kept.`)) return;
  db.profile = { ...draft, subjects };
  save();
  $('#modal').close();
  go('dashboard');
  toast(`Welcome, ${draft.name || 'student'}. Your dashboard is ready.`);
}

/* ---------- views ---------- */
const pages = { dashboard: 'Home', tasks: 'Tasks', timer: 'Timer', exams: 'Exams', settings: 'Settings' };
let page = 'dashboard', filter = { show: 'all', subject: '', priority: '', q: '' };
const options = (list, sel) => list.map(v => `<option ${v === sel ? 'selected' : ''}>${esc(v)}</option>`).join('');
const studied = () => db.sessions.filter(s => s.type === 'Study');
const total = list => list.reduce((n, s) => n + s.minutes, 0);
const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999');

function taskRow(t) {
  const late = !t.done && t.due && daysTo(t.due) < 0;
  return `<div class="item ${t.done ? 'done' : ''}"><input type="checkbox" data-toggle="${t.id}" ${t.done ? 'checked' : ''} aria-label="Completed: ${esc(t.title)}">
    <div><span class="title">${esc(t.title)}</span><div class="mute ${late ? 'late' : ''}">${esc(t.subject)}, ${esc(t.priority)} priority${t.due ? ', ' + (late ? 'overdue since ' : 'due ') + t.due : ''}</div>
    <div class="mute">${esc(t.desc)}</div></div>
    <button data-a="task" data-id="${t.id}">Edit</button><button data-a="del" data-list="tasks" data-id="${t.id}">Delete</button></div>`;
}
function examRow(e) {
  const d = daysTo(e.date);
  const when = e.done ? 'Completed' : d < 0 ? 'Date passed' : d === 0 ? 'Today' : `${d} day${d > 1 ? 's' : ''} left`;
  return `<div class="item ${e.done ? 'done' : ''}"><div><span class="title">${esc(e.name)}</span><div class="mute">${e.date}, ${when}</div></div>
    <button data-a="examDone" data-id="${e.id}">${e.done ? 'Reopen' : 'Mark completed'}</button>
    <button data-a="exam" data-id="${e.id}">Edit</button><button data-a="del" data-list="exams" data-id="${e.id}">Delete</button></div>`;
}

const views = {
  dashboard() {
    const h = new Date().getHours(), done = db.tasks.filter(t => t.done).length;
    const week = [...Array(7)].map((_, i) => {
      const d = new Date(); d.setDate(d.getDate() - 6 + i);
      return { label: d.toLocaleDateString('en', { weekday: 'short' }), m: total(studied().filter(s => s.date === day(d))) };
    });
    const sum = week.reduce((n, d) => n + d.m, 0), max = Math.max(...week.map(d => d.m), 1);
    const due = db.tasks.filter(t => !t.done && t.due && daysTo(t.due) <= 0).sort(byDue);
    const today = db.tasks.filter(t => t.due === day());
    const exams = db.exams.filter(e => !e.done && daysTo(e.date) >= 0).sort((a, b) => a.date.localeCompare(b.date));
    const recent = [
      ...db.tasks.filter(t => t.done).map(t => ({ at: t.doneAt, text: `Completed “${t.title}”` })),
      ...studied().map(s => ({ at: s.at, text: `Studied ${s.subject} for ${mins(s.minutes)}` }))
    ].sort((a, b) => b.at - a.at).slice(0, 5);
    return `<header><h1>Good ${h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'}${db.profile.name ? ', ' + esc(db.profile.name) : ''}</h1>
      <p class="mute">${new Date().toDateString()}. Ready to make progress today?</p></header>
      ${due.length ? `<button class="late" data-a="nav" data-page="tasks">${due.length} task(s) due today or overdue</button>` : ''}
      <div class="grid">${[['Tasks completed', done], ['Pending tasks', db.tasks.length - done], ['Studied, last 7 days', mins(sum)], ['Completion rate', db.tasks.length ? Math.round(done / db.tasks.length * 100) + '%' : 'No tasks']]
        .map(([k, v]) => `<div class="card stat"><span class="mute">${k}</span><strong>${v}</strong></div>`).join('')}</div>
      <section class="card"><h2>Today’s tasks</h2>${today.map(taskRow).join('') || '<p class="mute">Nothing due today.</p>'}<br><button class="primary" data-a="task">Add task</button></section>
      <section class="card"><h2>Study time this week</h2>${sum ? `<div class="bars">${week.map(d => `<div title="${mins(d.m)}">${d.m || ''}<i style="height:${d.m / max * 85}px"></i>${d.label}</div>`).join('')}</div>` : '<p class="mute">Finish a study session to see your chart.</p>'}
        <p class="mute">Weekly goal: ${db.prefs.goal} h</p><progress max="${db.prefs.goal * 60}" value="${sum}" aria-label="Weekly goal progress"></progress></section>
      <section class="card"><h2>Subjects</h2>${db.profile.subjects.map(s => {
        const all = db.tasks.filter(t => t.subject === s), ok = all.filter(t => t.done).length;
        const pct = all.length ? Math.round(ok / all.length * 100) : 0;
        return `<div class="item"><div>${s}<div class="mute">${ok} completed, ${all.length - ok} pending, ${mins(total(studied().filter(x => x.subject === s)))} studied, ${pct}%</div><progress max="100" value="${pct}" aria-label="${s} progress"></progress></div></div>`;
      }).join('')}</section>
      <section class="card"><h2>Upcoming exams</h2>${exams.map(examRow).join('') || '<p class="mute">No upcoming exams. Add one under Exams.</p>'}</section>
      <section class="card"><h2>Recent activity</h2>${recent.map(r => `<div class="item">${esc(r.text)}</div>`).join('') || '<p class="mute">Your completed work will appear here.</p>'}</section>`;
  },
  tasks() {
    const subjects = [...new Set([...db.profile.subjects, ...db.tasks.map(t => t.subject)])];
    const select = (key, first, list) => `<select data-filter="${key}" aria-label="${first}"><option value="">${first}</option>${options(list, filter[key])}</select>`;
    return `<div class="row"><h1>Tasks</h1><button class="primary" data-a="task">Add task</button></div>
      <div class="row"><input type="search" data-filter="q" placeholder="Search tasks" aria-label="Search tasks" value="${esc(filter.q)}">
      <select data-filter="show" aria-label="Status">${['all', 'today', 'upcoming', 'overdue', 'completed'].map(v => `<option ${filter.show === v ? 'selected' : ''}>${v}</option>`).join('')}</select>
      ${select('subject', 'All subjects', subjects)}${select('priority', 'All priorities', ['Low', 'Medium', 'High'])}</div>
      <section class="card" id="list">${taskList()}</section>`;
  },
  timer() {
    const t = timer();
    return `<h1>Study timer</h1><section class="card">
      <div class="row center">${[['Study', db.prefs.focus], ['Short break', 5], ['Long break', 15]].map(([m, n]) => `<button data-a="mode" data-mode="${m}" data-min="${n}" class="${t.mode === m ? 'primary' : ''}">${m}</button>`).join('')}</div>
      <div class="clock" id="clock">${clock()}</div>
      <p class="mute row center">${t.mode}, ${mins(t.total / 60)}, ${esc(t.subject)}, ${t.endsAt ? 'running' : t.left < t.total ? 'paused' : 'ready'}</p><br>
      <div class="row center"><select id="subject" aria-label="Subject">${options(db.profile.subjects, t.subject)}</select>
      <input id="custom" type="number" min="1" max="240" value="${t.total / 60}" aria-label="Duration in minutes" style="width:90px">
      <button class="primary" data-a="startPause">${t.endsAt ? 'Pause' : t.left < t.total ? 'Resume' : 'Start'}</button><button data-a="reset">Reset</button></div></section>
      <section class="card"><h2>History</h2>${[...db.sessions].reverse().map(s => `<div class="item"><div>${esc(s.subject)}<div class="mute">${s.date}, ${mins(s.minutes)}, ${esc(s.type)}</div></div></div>`).join('') || '<p class="mute">No sessions yet. Start your first one above.</p>'}</section>`;
  },
  exams() {
    const list = [...db.exams].sort((a, b) => !!a.done - !!b.done || a.date.localeCompare(b.date));
    return `<div class="row"><h1>Examinations</h1><button class="primary" data-a="exam">Add exam</button></div>
      <section class="card">${list.map(examRow).join('') || '<p class="mute">Add your first exam to start a countdown.</p>'}</section>`;
  },
  settings() {
    return `<h1>Settings</h1><form class="card" data-form="prefs">
      <label>Display name<input name="name" maxlength="30" value="${esc(db.profile.name)}"></label>
      <label>Theme<select name="theme">${options(['dark', 'light'], db.prefs.theme)}</select></label>
      <label>Study timer (minutes)<input name="focus" type="number" min="1" max="240" required value="${db.prefs.focus}"></label>
      <label>Weekly study goal (hours)<input name="goal" type="number" min="1" max="100" required value="${db.prefs.goal}"></label>
      <button class="primary">Save settings</button></form>
      <section class="card"><h2>Academic setup</h2><p>${db.profile.subjects.join(', ')}</p><br><button data-a="config">Change level or subjects</button></section>
      <section class="card"><h2>Your data</h2><div class="row"><button data-a="export">Export JSON</button><button data-a="clear" class="late">Clear all data</button></div><br>
      <label>Import a StudentOS JSON file<input type="file" id="import" accept=".json"></label></section>`;
  }
};
function taskList() {
  const f = filter, today = day();
  const tests = { all: () => true, today: t => t.due === today, upcoming: t => !t.done && t.due > today, overdue: t => !t.done && t.due && t.due < today, completed: t => t.done };
  return db.tasks.filter(t => tests[f.show](t) && (!f.subject || t.subject === f.subject) && (!f.priority || t.priority === f.priority) &&
    `${t.title} ${t.desc}`.toLowerCase().includes(f.q.toLowerCase())).sort(byDue).map(taskRow).join('') ||
    `<p class="mute">${db.tasks.length ? 'No tasks match these filters.' : 'No tasks yet. Add your first one.'}</p>`;
}
function render() {
  document.documentElement.dataset.theme = db.prefs.theme;
  if (!db.profile) return;
  $('#nav').innerHTML = '<b>StudentOS Nepal</b>' + Object.entries(pages).map(([k, v]) =>
    `<button data-a="nav" data-page="${k}" ${k === page ? 'aria-current="page"' : ''}>${v}</button>`).join('');
  $('#view').innerHTML = views[page]();
}
function go(p) { page = p; render(); scrollTo(0, 0); }

/* ---------- forms ---------- */
function edit(kind, id) {
  const isTask = kind === 'task';
  const x = (isTask ? db.tasks : db.exams).find(i => i.id === id) || {};
  const fields = isTask
    ? `<label>Title<input name="title" required maxlength="100" pattern=".*\\S.*" value="${esc(x.title)}"></label>
       <label>Description<textarea name="desc" maxlength="500">${esc(x.desc)}</textarea></label>
       <label>Subject<select name="subject">${options([...new Set([...db.profile.subjects, ...(x.subject ? [x.subject] : [])])], x.subject)}</select></label>
       <label>Due date<input type="date" name="due" value="${x.due || ''}"></label>
       <label>Priority<select name="priority">${options(['Low', 'Medium', 'High'], x.priority || 'Medium')}</select></label>`
    : `<label>Exam name<input name="name" required maxlength="80" pattern=".*\\S.*" value="${esc(x.name)}"></label>
       <label>Date<input type="date" name="date" required value="${x.date || ''}"></label>`;
  $('#modal').innerHTML = `<form data-form="${kind}" data-id="${x.id || ''}"><h2>${x.id ? 'Edit' : 'Add'} ${kind}</h2>${fields}
    <div class="row"><button type="button" data-a="close">Cancel</button><button class="primary">Save ${kind}</button></div></form>`;
  $('#modal').showModal();
}

/* ---------- timer ---------- */
function timer() {
  return db.timer ||= { mode: 'Study', subject: db.profile.subjects[0], total: db.prefs.focus * 60, left: db.prefs.focus * 60, endsAt: null };
}
const remaining = () => timer().endsAt ? Math.max(0, Math.ceil((timer().endsAt - Date.now()) / 1000)) : timer().left;
const clock = () => `${String(Math.floor(remaining() / 60)).padStart(2, '0')}:${String(remaining() % 60).padStart(2, '0')}`;
function setTimer(mode, minutes) {
  if (timer().left < timer().total || timer().endsAt) {
    if (!confirm('Discard the current session?')) return;
  }
  db.timer = { ...timer(), mode, total: minutes * 60, left: minutes * 60, endsAt: null };
  save(); render();
}
function tick() {
  if (!db.profile || !db.timer?.endsAt) return;
  const t = db.timer;
  if (remaining() > 0) { if ($('#clock')) $('#clock').textContent = clock(); return; }
  db.sessions.push({ id: uid(), date: day(new Date(t.endsAt)), at: t.endsAt, subject: t.subject, minutes: t.total / 60, type: t.mode });
  t.endsAt = null; t.left = t.total;
  save(); toast(`${t.mode} session complete`);
  if (!$('#modal').open) render();
}
setInterval(tick, 500);

/* ---------- events ---------- */
const actions = {
  nav: b => go(b.dataset.page),
  close: () => $('#modal').close(),
  back: () => { step--; drawStep(); },
  config: () => wizard(1),
  task: b => edit('task', b.dataset.id),
  exam: b => edit('exam', b.dataset.id),
  examDone: b => { const e = db.exams.find(x => x.id === b.dataset.id); e.done = !e.done; save(); render(); },
  del: b => {
    if (!confirm('Delete this item? This cannot be undone.')) return;
    db[b.dataset.list] = db[b.dataset.list].filter(x => x.id !== b.dataset.id);
    save(); render(); toast('Deleted');
  },
  mode: b => setTimer(b.dataset.mode, +b.dataset.min),
  startPause: () => {
    const t = timer();
    if (t.endsAt) { t.left = remaining(); t.endsAt = null; }
    else t.endsAt = Date.now() + t.left * 1000;
    save(); render();
  },
  reset: () => { const t = timer(); t.endsAt = null; t.left = t.total; save(); render(); },
  export: () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' }));
    a.download = `studentos-${day()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('Data exported');
  },
  clear: () => {
    if (!confirm('Erase all StudentOS data on this device?')) return;
    db = blank(); save(); location.reload();
  }
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]');
  if (b) actions[b.dataset.a](b);
});
document.addEventListener('submit', e => {
  e.preventDefault();
  const form = e.target, kind = form.dataset.form, data = Object.fromEntries(new FormData(form));
  if (kind === 'wizard') {
    Object.assign(draft, data);
    // Biology needs one more choice before moving on
    if (step === 2 && draft.level === 'plus2' && draft.stream === 'bio' && !draft.bio) return drawStep();
    if (step === 3) return finish();
    step++; return drawStep();
  }
  if (kind === 'prefs') {
    db.profile.name = data.name.trim();
    db.prefs = { theme: data.theme, focus: +data.focus, goal: +data.goal };
    if (db.timer && !db.timer.endsAt && db.timer.left === db.timer.total) db.timer = null;
  } else {
    const list = kind === 'task' ? db.tasks : db.exams;
    const old = list.find(x => x.id === form.dataset.id);
    if (old) Object.assign(old, data);
    else list.push({ id: uid(), done: false, ...data });
    $('#modal').close();
  }
  save(); render(); toast('Saved');
});
document.addEventListener('change', async e => {
  const el = e.target;
  if (el.name === 'stream') { draft.stream = el.value; drawStep(); }
  if (el.dataset.toggle) {
    const t = db.tasks.find(x => x.id === el.dataset.toggle);
    t.done = el.checked; t.doneAt = Date.now(); save(); render();
  }
  if (el.id === 'subject') { timer().subject = el.value; save(); render(); }
  if (el.id === 'custom') {
    const n = Math.round(+el.value);
    if (n >= 1 && n <= 240) setTimer(timer().mode, n); else render();
  }
  if (el.id === 'import' && el.files[0]) {
    try {
      const d = JSON.parse(await el.files[0].text());
      if (!valid(d) || !d.profile) throw 0;
      if (!confirm('Replace your current data with this file?')) return;
      db = { ...d, timer: null }; save(); render(); toast('Data imported');
    } catch { toast('That file is not a valid StudentOS export.'); }
  }
});
document.addEventListener('input', e => {
  const key = e.target.dataset.filter;
  if (key) { filter[key] = e.target.value; $('#list').innerHTML = taskList(); }
});
$('#modal').addEventListener('cancel', e => { if (!db.profile) e.preventDefault(); });

render();
if (!db.profile) wizard();
