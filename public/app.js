let tasks = [];
let docs = [];
let activeDocId = null;
let currentUser = null;
let authMode = 'login';
let currentView = 'list';
let currentSpace = 'All';

const statuses = [
  { name: 'TO DO', dot: 'dot-todo' },
  { name: 'IN PROGRESS', dot: 'dot-progress' },
  { name: 'COMPLETE', dot: 'dot-complete' }
];

const priorityIcons = { 'Urgent': '🔴 Urgent', 'High': '🟡 High', 'Normal': '🔵 Normal', 'Low': '⚪ Low' };

function setAuthMode(mode) {
  authMode = mode;
  document.getElementById('tabLogin').classList.toggle('active', mode === 'login');
  document.getElementById('tabRegister').classList.toggle('active', mode === 'register');
  document.getElementById('nameGroup').classList.toggle('hidden', mode === 'login');
  document.getElementById('authName').required = mode === 'register';
  document.getElementById('authSubmitBtn').innerText = mode === 'login' ? 'Log In' : 'Create Account';
  document.getElementById('authError').classList.add('hidden');
}

document.getElementById('authForm').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const endpoint = authMode === 'login' ? '/api/login' : '/api/register';
  const payload = {
    name: document.getElementById('authName').value,
    email: document.getElementById('authEmail').value,
    password: document.getElementById('authPassword').value
  };
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) {
      const errEl = document.getElementById('authError');
      errEl.innerText = data.error || 'Authentication failed';
      errEl.classList.remove('hidden');
      return;
    }
    document.getElementById('authForm').reset();
    enterWorkspace(data.user);
  } catch (err) {
    alert('Cannot reach server. Make sure node server.js is running.');
  }
});

document.getElementById('logoutBtn').addEventListener('click', async () => {
  await fetch('/api/logout', { method: 'POST' });
  currentUser = null;
  document.getElementById('authScreen').classList.remove('hidden');
});

async function enterWorkspace(user) {
  currentUser = user;
  document.getElementById('currentUserName').innerText = '👤 ' + user.name;
  document.getElementById('authScreen').classList.add('hidden');
  await loadTeamMembers();
  await loadTasks();
}

async function enterWorkspace(user) {
  currentUser = user;
  document.getElementById('currentUserName').innerText = '👤 ' + user.name;
  document.getElementById('authScreen').classList.add('hidden');
  await loadTeamMembers();
  await loadTasks();
  await loadDocs();
}


async function loadTeamMembers() {
  const res = await fetch('/api/users');
  if (!res.ok) return;
  const users = await res.json();
  const select = document.getElementById('taskAssignee');
  select.innerHTML = `<option value="Unassigned">Unassigned</option>` +
    users.map(u => `<option value="${u.name}">${u.name}</option>`).join('');
}

document.getElementById('addTaskBtn').addEventListener('click', () => {
  document.getElementById('taskModal').classList.remove('hidden');
  document.getElementById('taskTitle').focus();
});

document.getElementById('cancelModalBtn').addEventListener('click', () => {
  document.getElementById('taskModal').classList.add('hidden');
  document.getElementById('taskForm').reset();
});
document.getElementById('taskForm').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const payload = {
    title: document.getElementById('taskTitle').value,
    space: document.getElementById('taskSpace').value,
    assignee: document.getElementById('taskAssignee').value,
    status: document.getElementById('taskStatus').value,
    priority: document.getElementById('taskPriority').value,
    due: document.getElementById('taskDue').value
  };
  const res = await fetch('/api/tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (res.status === 401) {
    alert('Session expired. Please log in again.');
    document.getElementById('taskModal').classList.add('hidden');
    document.getElementById('authScreen').classList.remove('hidden');
    return;
  }
  if (res.ok) {
    document.getElementById('taskModal').classList.add('hidden');
    document.getElementById('taskForm').reset();
    await loadTasks();
  } else {
    alert('Failed to save task.');
  }
});

async function loadTasks() {
  const res = await fetch('/api/tasks');
  if (res.status === 401) {
    document.getElementById('authScreen').classList.remove('hidden');
    return;
  }
  tasks = await res.json();
  updateCounts();
  render();
}

function updateCounts() {
  document.getElementById('count-All').innerText = tasks.length;
  ['Development', 'Operations', 'Personal'].forEach(sp => {
    document.getElementById('count-' + sp).innerText = tasks.filter(t => t.space === sp).length;
  });
}

function filterSpace(space, btnEl) {
  currentSpace = space;
  document.getElementById('currentSpaceTitle').innerText = space === 'All' ? 'All Tasks' : space;
  document.querySelectorAll('.space-btn').forEach(btn => btn.classList.remove('active'));
  if (btnEl) btnEl.classList.add('active');
  render();
}

function switchView(view) {
  currentView = view;
  ['list', 'board', 'dashboard', 'docs'].forEach(v => {
    const viewEl = document.getElementById(v + 'View');
    const btnEl = document.getElementById('btn-' + v);
    if (viewEl) viewEl.classList.toggle('hidden', v !== view);
    if (btnEl) btnEl.classList.toggle('active', v === view);
  });
  render();
}

function render() {
  const filtered = currentSpace === 'All' ? tasks : tasks.filter(t => t.space === currentSpace);
  if (currentView === 'list') renderList(filtered);
  else if (currentView === 'board') renderBoard(filtered);
  else if (currentView === 'dashboard') renderDashboard(filtered);
  else if (currentView === 'docs') renderDocsList();
}

function renderList(filtered) {
  const container = document.getElementById('listView');
  container.innerHTML = statuses.map(st => {
    const group = filtered.filter(t => t.status === st.name);
    return `
      <div class="list-group">
        <div class="list-header">
          <span class="dot ${st.dot}"></span>
          <span>${st.name} (${group.length})</span>
        </div>
        <div>
          ${group.length === 0 ? `<div class="task-row" style="color:#94a3b8;font-style:italic;">No tasks in ${st.name}</div>` : group.map(t => `
            <div class="task-row">
              <div class="task-left">
                <select class="status-select" onchange="changeStatus(${t.id}, this.value)">
                  ${statuses.map(s => `<option value="${s.name}" ${s.name === t.status ? 'selected' : ''}>${s.name}</option>`).join('')}
                </select>
                <span class="${t.status === 'COMPLETE' ? 'completed-text' : ''}">${t.title}</span>
                <span class="space-tag">${t.space}</span>
                <span class="assignee-pill">👤 ${t.assignee || 'Unassigned'}</span>
              </div>
              <div class="task-right">
                <span>by ${t.created_by || 'Team'}</span>
                <span>${priorityIcons[t.priority] || t.priority}</span>
                <span>${t.due || 'No due date'}</span>
                <button type="button" class="btn-delete" onclick="deleteTask(${t.id})">✕</button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }).join('');
}

function renderBoard(filtered) {
  const container = document.getElementById('boardView');
  container.innerHTML = statuses.map(st => {
    const group = filtered.filter(t => t.status === st.name);
    return `
      <div class="board-col" ondragover="allowDrop(event)" ondragleave="leaveDrop(event)" ondrop="dropTask(event, '${st.name}')">
        <div class="board-col-header">
          <div><span class="dot ${st.dot}"></span> ${st.name}</div>
          <span>${group.length}</span>
        </div>
        ${group.map(t => `
          <div class="board-card" draggable="true" ondragstart="dragTask(event, ${t.id})">
            <div class="board-card-top">
              <span class="space-tag">${t.space}</span>
              <button type="button" class="btn-delete" onclick="deleteTask(${t.id})">✕</button>
            </div>
            <div class="board-card-title">${t.title}</div>
            <div style="margin-bottom:8px;"><span class="assignee-pill">👤 ${t.assignee || 'Unassigned'}</span></div>
            <div class="board-card-footer">
              <span>${priorityIcons[t.priority] || t.priority}</span>
              <span>${t.due || 'No date'}</span>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  }).join('');
}

function dragTask(ev, id) { ev.dataTransfer.setData('text/plain', id); }
function allowDrop(ev) { ev.preventDefault(); ev.currentTarget.classList.add('drag-over'); }
function leaveDrop(ev) { ev.currentTarget.classList.remove('drag-over'); }
function dropTask(ev, newStatus) {
  ev.preventDefault();
  ev.currentTarget.classList.remove('drag-over');
  changeStatus(Number(ev.dataTransfer.getData('text/plain')), newStatus);
}

async function changeStatus(id, newStatus) {
  await fetch(`/api/tasks/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: newStatus })
  });
  loadTasks();
}

async function deleteTask(id) {
  await fetch(`/api/tasks/${id}`, { method: 'DELETE' });
  loadTasks();
}

(async function init() {
  const res = await fetch('/api/me');
  if (res.ok) {
    const data = await res.json();
    enterWorkspace(data.user);
  }
})();
function renderDashboard(filtered) {
  const total = filtered.length;
  const todo = filtered.filter(t => t.status === 'TO DO').length;
  const inProgress = filtered.filter(t => t.status === 'IN PROGRESS').length;
  const completed = filtered.filter(t => t.status === 'COMPLETE').length;
  const rate = total ? Math.round((completed / total) * 100) : 0;

  document.getElementById('kpiWidgets').innerHTML = `
    <div class="kpi-card"><div class="kpi-label">Total Tasks</div><div class="kpi-value">${total}</div></div>
    <div class="kpi-card"><div class="kpi-label">To Do</div><div class="kpi-value" style="color:#64748b;">${todo}</div></div>
    <div class="kpi-card"><div class="kpi-label">In Progress</div><div class="kpi-value" style="color:#3b82f6;">${inProgress}</div></div>
    <div class="kpi-card"><div class="kpi-label">Completed</div><div class="kpi-value" style="color:#10b981;">${completed}</div></div>
    <div class="kpi-card"><div class="kpi-label">Completion Rate</div><div class="kpi-value" style="color:#7c3aed;">${rate}%</div></div>
  `;

  const statusItems = [
    { label: 'TO DO', count: todo, color: '#94a3b8' },
    { label: 'IN PROGRESS', count: inProgress, color: '#3b82f6' },
    { label: 'COMPLETE', count: completed, color: '#10b981' }
  ];

  const pTodo = total ? (todo / total) * 100 : 0;
  const pProg = total ? (inProgress / total) * 100 : 0;
  const gradient = total === 0
    ? '#e2e8f0 0% 100%'
    : `#94a3b8 0% ${pTodo}%, #3b82f6 ${pTodo}% ${pTodo + pProg}%, #10b981 ${pTodo + pProg}% 100%`;

  document.getElementById('statusChart').innerHTML = `
    <div class="donut-wrap">
      <div class="donut-chart" style="background: conic-gradient(${gradient});">
        <div class="donut-hole">${total}<span>Tasks</span></div>
      </div>
      <div class="legend-list">
        ${statusItems.map(item => {
          const pct = total ? Math.round((item.count / total) * 100) : 0;
          return `
            <div class="legend-item">
              <span class="legend-name"><i class="legend-swatch" style="background:${item.color};"></i>${item.label}</span>
              <span><strong>${item.count}</strong> (${pct}%)</span>
            </div>`;
        }).join('')}
      </div>
    </div>
  `;

  const byUser = {};
  filtered.forEach(t => {
    const name = t.assignee || 'Unassigned';
    byUser[name] = (byUser[name] || 0) + 1;
  });

  const barColors = ['#7c3aed', '#3b82f6', '#ec4899', '#10b981', '#f59e0b'];
  const entries = Object.entries(byUser);

  document.getElementById('assigneeChart').innerHTML = entries.length === 0
    ? `<p style="color:#94a3b8;font-size:13px;">No tasks in this space yet.</p>`
    : entries.map(([name, count], idx) => {
        const pct = total ? Math.round((count / total) * 100) : 0;
        const color = barColors[idx % barColors.length];
        return `
          <div class="bar-row">
            <div class="bar-label">
              <span>👤 ${name}</span>
              <span>${count} ${count === 1 ? 'task' : 'tasks'} (${pct}%)</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill" style="width:${pct}%; background:${color};"></div>
            </div>
          </div>`;
      }).join('');
}

async function loadDocs() {
  try {
    const res = await fetch('/api/docs');
    if (!res.ok) return;
    docs = await res.json();
    if (docs.length > 0 && !activeDocId) {
      selectDoc(docs[0].id);
    } else {
      renderDocsList();
    }
  } catch (err) {
    console.error('Failed to load docs:', err);
  }
}

function renderDocsList() {
  const listEl = document.getElementById('docsList');
  if (!listEl) return;
  const visibleDocs = currentSpace === 'All'
    ? docs
    : docs.filter(d => d.space === currentSpace || d.space === 'All');

  listEl.innerHTML = visibleDocs.length === 0
    ? `<div style="font-size:12px;color:#94a3b8;padding:8px;">No docs yet. Click "+ New Workdoc".</div>`
    : visibleDocs.map(d => `
        <div class="doc-item ${d.id === activeDocId ? 'active' : ''}" onclick="selectDoc(${d.id})">
          <div>📄 ${d.title}</div>
          <div style="font-size:10px;color:#94a3b8;margin-top:2px;">${d.space}</div>
        </div>
      `).join('');
}

function selectDoc(id) {
  const doc = docs.find(d => d.id === id);
  if (!doc) return;
  activeDocId = id;
  document.getElementById('docTitleInput').value = doc.title;
  document.getElementById('docEditor').innerHTML = doc.content || '';
  document.getElementById('docMeta').innerText =
    `Space: ${doc.space} • Last updated by ${doc.updated_by || 'Team'} (${doc.updated_at || 'Just now'})`;
  renderDocsList();
}

document.getElementById('newDocBtn')?.addEventListener('click', async () => {
  const res = await fetch('/api/docs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Untitled Spec / Notes',
      space: currentSpace,
      content: '<p>Start typing your meeting notes or project specs here...</p>'
    })
  });
  if (res.ok) {
    const data = await res.json();
    await loadDocs();
    selectDoc(data.id);
  }
});

document.getElementById('saveDocBtn')?.addEventListener('click', async () => {
  if (!activeDocId) return alert('Click "+ New Workdoc" first.');
  const title = document.getElementById('docTitleInput').value.trim() || 'Untitled Doc';
  const content = document.getElementById('docEditor').innerHTML;
  const res = await fetch(`/api/docs/${activeDocId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, content })
  });
  if (res.ok) {
    await loadDocs();
    selectDoc(activeDocId);
    alert('Workdoc saved!');
  }
});

document.getElementById('deleteDocBtn')?.addEventListener('click', async () => {
  if (!activeDocId) return;
  const res = await fetch(`/api/docs/${activeDocId}`, { method: 'DELETE' });
  if (res.ok) {
    activeDocId = null;
    document.getElementById('docTitleInput').value = '';
    document.getElementById('docEditor').innerHTML = '';
    document.getElementById('docMeta').innerText = 'Select or create a document';
    await loadDocs();
  }
});

document.getElementById('insertSummaryBtn')?.addEventListener('click', () => {
  if (!activeDocId) return alert('Click "+ New Workdoc" first.');
  const editor = document.getElementById('docEditor');
  const filtered = currentSpace === 'All' ? tasks : tasks.filter(t => t.space === currentSpace);
  const activeCount = filtered.filter(t => t.status !== 'COMPLETE').length;
  const doneCount = filtered.filter(t => t.status === 'COMPLETE').length;
  editor.innerHTML += `
    <div class="embedded-widget" contenteditable="false">
      <strong>📊 Live Board Snapshot (${currentSpace} • ${new Date().toLocaleDateString()}):</strong>
      ${activeCount} active tasks • ${doneCount} completed tasks
    </div><p><br></p>`;
});

function dragTask(ev, id) { ev.dataTransfer.setData('text/plain', id); }
function allowDrop(ev) { ev.preventDefault(); ev.currentTarget.classList.add('drag-over'); }
function leaveDrop(ev) { ev.currentTarget.classList.remove('drag-over'); }

async function dropTask(ev, newStatus) {
  ev.preventDefault();
  ev.currentTarget.classList.remove('drag-over');
  const id = ev.dataTransfer.getData('text/plain');
  if (id) await changeStatus(id, newStatus);
}

async function changeStatus(id, status) {
  await fetch(`/api/tasks/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status })
  });
  await loadTasks();
}

async function deleteTask(id) {
  await fetch(`/api/tasks/${id}`, { method: 'DELETE' });
  await loadTasks();
}

(async function init() {
  try {
    const res = await fetch('/api/me');
    if (res.ok) {
      const data = await res.json();
      enterWorkspace(data.user);
    }
  } catch {}
})();

