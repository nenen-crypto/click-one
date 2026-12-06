const express = require('express');
const cors = require('cors');
const path = require('path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const app = express();
const PORT = process.env.PORT || 3000;
const isProd = process.env.NODE_ENV === 'production';
const sessions = new Map();

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const dbPath = process.env.DB_PATH || path.join(__dirname, 'tasks.db');
const db = new DatabaseSync(dbPath);

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    space TEXT NOT NULL,
    status TEXT NOT NULL,
    priority TEXT NOT NULL,
    due TEXT,
    assignee TEXT DEFAULT 'Unassigned',
    created_by TEXT DEFAULT 'Team'
  );

  CREATE TABLE IF NOT EXISTS docs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    space TEXT NOT NULL,
    content TEXT DEFAULT '',
    updated_by TEXT,
    updated_at TEXT
  );
`);

try { db.exec(`ALTER TABLE tasks ADD COLUMN assignee TEXT DEFAULT 'Unassigned'`); } catch {}
try { db.exec(`ALTER TABLE tasks ADD COLUMN created_by TEXT DEFAULT 'Team'`); } catch {}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, key] = stored.split(':');
  const hashBuffer = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(Buffer.from(key, 'hex'), hashBuffer);
}

function getSessionUser(req) {
  const cookie = req.headers.cookie || '';
  const match = cookie.match(/tf_session=([^;]+)/);
  if (!match) return null;
  return sessions.get(match[1]) || null;
}

function requireAuth(req, res, next) {
  const user = getSessionUser(req);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  req.user = user;
  next();
}

app.post('/api/register', (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password) return res.status(400).json({ error: 'All fields required' });
  try {
    const stmt = db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)');
    const info = stmt.run(name.trim(), email.trim().toLowerCase(), hashPassword(password));
    const user = { id: Number(info.lastInsertRowid), name: name.trim(), email: email.trim().toLowerCase() };
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token, user);
    res.setHeader('Set-Cookie', `tf_session=${token}; HttpOnly; Path=/; SameSite=Lax${isProd ? '; Secure' : ''}`);
    res.json({ user });
  } catch (err) {
    res.status(400).json({ error: 'Email is already registered.' });
  }
});

app.post('/api/login', (req, res) => {
  const { email, password } = req.body;
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get((email || '').trim().toLowerCase());
  if (!row || !verifyPassword(password || '', row.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  const user = { id: row.id, name: row.name, email: row.email };
  const token = crypto.randomBytes(24).toString('hex');
  sessions.set(token, user);
  res.setHeader('Set-Cookie', `tf_session=${token}; HttpOnly; Path=/; SameSite=Lax${isProd ? '; Secure' : ''}`);
  res.json({ user });
});

app.post('/api/logout', (req, res) => {
  const cookie = req.headers.cookie || '';
  const match = cookie.match(/tf_session=([^;]+)/);
  if (match) sessions.delete(match[1]);
  res.setHeader('Set-Cookie', 'tf_session=; HttpOnly; Path=/; Max-Age=0');
  res.json({ ok: true });
});

app.get('/api/me', (req, res) => {
  const user = getSessionUser(req);
  if (!user) return res.status(401).json({ error: 'Not logged in' });
  res.json({ user });
});

app.get('/api/users', requireAuth, (req, res) => {
  const users = db.prepare('SELECT id, name, email FROM users ORDER BY name ASC').all();
  res.json(users);
});

app.get('/api/tasks', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM tasks ORDER BY id DESC').all();
  res.json(rows);
});

app.post('/api/tasks', requireAuth, (req, res) => {
  const { title, space, status, priority, due, assignee } = req.body;
  const stmt = db.prepare(
    'INSERT INTO tasks (title, space, status, priority, due, assignee, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  const info = stmt.run(title, space, status, priority, due || '', assignee || 'Unassigned', req.user.name);
  res.json({ id: Number(info.lastInsertRowid) });
});

app.put('/api/tasks/:id', requireAuth, (req, res) => {
  const { status } = req.body;
  const stmt = db.prepare('UPDATE tasks SET status = ? WHERE id = ?');
  const info = stmt.run(status, req.params.id);
  res.json({ updated: info.changes });
});

app.delete('/api/tasks/:id', requireAuth, (req, res) => {
  const stmt = db.prepare('DELETE FROM tasks WHERE id = ?');
  const info = stmt.run(req.params.id);
  res.json({ deleted: info.changes });
});

app.get('/api/docs', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM docs ORDER BY id DESC').all();
  res.json(rows);
});

app.post('/api/docs', requireAuth, (req, res) => {
  const { title, space, content } = req.body;
  const now = new Date().toLocaleString();
  const stmt = db.prepare(
    'INSERT INTO docs (title, space, content, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)'
  );
  const info = stmt.run(title || 'Untitled Doc', space || 'General', content || '', req.user.name, now);
  res.json({ id: Number(info.lastInsertRowid) });
});

app.put('/api/docs/:id', requireAuth, (req, res) => {
  const { title, content } = req.body;
  const now = new Date().toLocaleString();
  const stmt = db.prepare('UPDATE docs SET title = ?, content = ?, updated_by = ?, updated_at = ? WHERE id = ?');
  const info = stmt.run(title, content, req.user.name, now, req.params.id);
  res.json({ updated: info.changes });
});

app.delete('/api/docs/:id', requireAuth, (req, res) => {
  const info = db.prepare('DELETE FROM docs WHERE id = ?').run(req.params.id);
  res.json({ deleted: info.changes });
});

app.listen(PORT, () => {
  console.log(`TaskFlow running with Auth at http://localhost:${PORT}`);
});
