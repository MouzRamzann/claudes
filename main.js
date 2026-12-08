// Claudes — one terminal window for several Claude Code accounts.
const { app, BrowserWindow, ipcMain, dialog, Notification, shell, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

let pty = null;
try { pty = require('node-pty'); } catch (e) { console.warn('node-pty unavailable, using script(1) fallback:', e.message); }

const ROOT = path.join(os.homedir(), '.claude-profiles');
const CFG = path.join(ROOT, 'accounts.json');
const DEFAULT_ACCOUNTS = [
  { id: 'personal', label: 'Personal', email: 'you@example.com',     color: '#3794ff' },
  { id: 'work',     label: 'Work',     email: 'you@company.com',     color: '#d7ba7d' },
  { id: 'client',   label: 'Client',   email: 'you@client-site.com', color: '#c586c0' },
];

function loadAccounts() {
  fs.mkdirSync(ROOT, { recursive: true });
  if (!fs.existsSync(CFG)) fs.writeFileSync(CFG, JSON.stringify(DEFAULT_ACCOUNTS, null, 2));
  let list;
  try { list = JSON.parse(fs.readFileSync(CFG, 'utf8')); } catch { list = DEFAULT_ACCOUNTS; }
  for (const a of list) fs.mkdirSync(path.join(ROOT, a.id), { recursive: true });
  return list;
}
function readJSON(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }
function signedInAs(id) {
  const j = readJSON(path.join(ROOT, id, '.claude.json'));
  return (j && j.oauthAccount && j.oauthAccount.emailAddress) || null;
}
function installedPlugins(id) {
  const j = readJSON(path.join(ROOT, id, 'plugins', 'installed_plugins.json'));
  if (!j) return [];
  const p = j.plugins && typeof j.plugins === 'object' ? j.plugins : j;
  return Object.keys(p).filter(k => k !== 'version');
}

const sessions = new Map();
let win = null;
let nextId = 1;

function send(...args) { if (win && !win.isDestroyed()) win.webContents.send(...args); }

function spawnSession({ accountId, cwd, mode, cols, rows }) {
  const id = nextId++;
  const userShell = process.env.SHELL || '/bin/bash';
  const env = { ...process.env,
    CLAUDE_CONFIG_DIR: path.join(ROOT, accountId),
    CLAUDES_PROFILE: accountId,
    TERM: 'xterm-256color', COLORTERM: 'truecolor' };
  delete env.ELECTRON_RUN_AS_NODE;
  const dir = cwd && fs.existsSync(cwd) ? cwd : os.homedir();

  // Run claude inside an interactive login shell (so nvm/PATH from your rc files load),
  // then drop back to that shell when claude exits.
  const startCmd = mode === 'claude' ? 'claude' : mode === 'resume' ? 'claude --continue' : null;
  const shellArgs = startCmd ? ['-l', '-i', '-c', `${startCmd}; exec "${userShell}" -l`] : ['-l'];
  let proc;
  if (pty) {
    const p = pty.spawn(userShell, shellArgs, { name: 'xterm-256color', cols: cols || 100, rows: rows || 30, cwd: dir, env });
    p.onData(d => send('pty:data', id, d));
    p.onExit(() => { sessions.delete(id); send('pty:exit', id); });
    proc = { write: d => p.write(d), resize: (c, r) => { try { p.resize(c, r); } catch {} }, kill: () => { try { p.kill(); } catch {} } };
  } else {
    // Fallback: util-linux script(1) gives a real pty without native modules (no resize).
    const { spawn } = require('child_process');
    env.COLUMNS = String(cols || 100); env.LINES = String(rows || 30);
    const p = spawn('script', ['-qfc', [userShell, ...shellArgs.map(a => `'${a.replace(/'/g, "'\\''")}'`)].join(' '), '/dev/null'], { cwd: dir, env });
    p.stdout.on('data', d => send('pty:data', id, d.toString('utf8')));
    p.stderr.on('data', d => send('pty:data', id, d.toString('utf8')));
    p.on('exit', () => { sessions.delete(id); send('pty:exit', id); });
    proc = { write: d => p.stdin.write(d), resize: () => {}, kill: () => p.kill() };
  }
  sessions.set(id, proc);

  if (mode === 'plugins') {
    proc.write("printf '\\n\\033[1mPlugins for this account only\\033[0m\\n" +
      "  claude plugin marketplace add OWNER/REPO\\n" +
      "  claude plugin install NAME@MARKETPLACE\\n" +
      "  claude plugin uninstall NAME@MARKETPLACE\\n" +
      "  or run claude and type /plugin\\n\\n'\r");
  }
  return { id, cwd: dir };
}

ipcMain.handle('accounts', () => loadAccounts().map(a => ({
  ...a, signedInAs: signedInAs(a.id), plugins: installedPlugins(a.id), dir: path.join(ROOT, a.id),
})));
ipcMain.handle('spawn', (_e, opts) => spawnSession(opts));
ipcMain.on('write', (_e, id, d) => sessions.get(id)?.write(d));
ipcMain.on('resize', (_e, id, c, r) => sessions.get(id)?.resize(c, r));
ipcMain.on('kill', (_e, id) => { sessions.get(id)?.kill(); sessions.delete(id); });
ipcMain.handle('pickDir', async (_e, start) => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Choose a project folder for this session', buttonLabel: 'Start session here',
    properties: ['openDirectory', 'createDirectory'],
    defaultPath: start && fs.existsSync(start) ? start : os.homedir(),
  });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.on('notify', (_e, title, body) => {
  if (win && !win.isFocused() && Notification.isSupported()) {
    const n = new Notification({ title, body, silent: false });
    n.on('click', () => { win.show(); win.focus(); });
    n.show();
  }
});
ipcMain.on('open', (_e, url) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); });
ipcMain.on('openPath', (_e, p) => shell.openPath(p));
ipcMain.handle('clip:read', () => clipboard.readText());
ipcMain.on('clip:write', (_e, t) => clipboard.writeText(t));
ipcMain.handle('home', () => os.homedir());

function createWindow() {
  win = new BrowserWindow({
    width: 1400, height: 880, minWidth: 820, minHeight: 500,
    backgroundColor: '#1f1f1f', title: 'Claudes', autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { for (const s of sessions.values()) s.kill(); app.quit(); });
