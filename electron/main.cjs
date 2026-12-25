// Istaka 3D masaüstü penceresi. Oyunun tamamı dist/index.html içinde, internet gerekmez.
const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('path'), fs = require('fs');

app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (!app.requestSingleInstanceLock()) app.quit();

let win;
const stateFile = () => path.join(app.getPath('userData'), 'pencere.json');
const load = () => { try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')); } catch { return { full: true }; } };
const save = () => { try { fs.writeFileSync(stateFile(), JSON.stringify({ full: win.isFullScreen() })); } catch { /* yazılamıyorsa sorun değil */ } };

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({
    width: 1440, height: 860, minWidth: 720, minHeight: 440, show: false, backgroundColor: '#07090b', title: 'Istaka 3D', fullscreen: load().full, fullscreenable: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: true, spellcheck: false },
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.on('before-input-event', (e, k) => {
    if (k.type !== 'keyDown') return;
    if (k.key === 'F11' || (k.alt && k.key === 'Enter')) { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    if (k.alt && k.key === 'F4') { win.close(); e.preventDefault(); }
  });
  win.on('enter-full-screen', save); win.on('leave-full-screen', save);
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.on('render-process-gone', () => win.reload());
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), { query: { masaustu: '1' } });
});
app.on('window-all-closed', () => app.quit());
