const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  accounts: () => ipcRenderer.invoke('accounts'),
  spawn: (opts) => ipcRenderer.invoke('spawn', opts),
  write: (id, d) => ipcRenderer.send('write', id, d),
  resize: (id, c, r) => ipcRenderer.send('resize', id, c, r),
  kill: (id) => ipcRenderer.send('kill', id),
  pickDir: (start) => ipcRenderer.invoke('pickDir', start),
  notify: (t, b) => ipcRenderer.send('notify', t, b),
  open: (u) => ipcRenderer.send('open', u),
  openPath: (p) => ipcRenderer.send('openPath', p),
  clipRead: () => ipcRenderer.invoke('clip:read'),
  clipWrite: (t) => ipcRenderer.send('clip:write', t),
  home: () => ipcRenderer.invoke('home'),
  onData: (cb) => ipcRenderer.on('pty:data', (_e, id, d) => cb(id, d)),
  onExit: (cb) => ipcRenderer.on('pty:exit', (_e, id) => cb(id)),
});
