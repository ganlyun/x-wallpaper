const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const axios = require('axios');
const { exec } = require('child_process');

// Improve stability on Windows by disabling hardware acceleration (must be before ready)
if (process.platform === 'win32') {
  try { app.disableHardwareAcceleration(); } catch (e) { /* ignore */ }
}

// Append Windows-specific Chromium switches to improve stability on some systems.
if (process.platform === 'win32') {
  try {
    app.commandLine.appendSwitch('disable-gpu');
    app.commandLine.appendSwitch('disable-software-rasterizer');
    app.commandLine.appendSwitch('disable-gpu-compositing');
    app.commandLine.appendSwitch('no-sandbox');
    app.commandLine.appendSwitch('disable-dev-shm-usage');
  } catch (e) {
    // ignore if appendSwitch not available
  }
}

// Global unhandled rejection logging to avoid silent crashes
process.on('unhandledRejection', (reason, p) => {
  console.warn('Unhandled Rejection at:', p, 'reason:', reason);
});

const DATA_FILE = path.join(app.getPath('userData'), 'data.json');
const IMAGES_DIR = path.join(app.getPath('userData'), 'images');

if (!fs.existsSync(IMAGES_DIR)) {
  try { fs.mkdirSync(IMAGES_DIR, { recursive: true }); } catch (e) { /* ignore */ }
}

function loadData() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch (e) {
    return { history: [], prefs: { query: '' }, lastDate: '' };
  }
}

function saveData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
}

async function downloadImage(url, attempts = 3) {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await axios.get(url, { responseType: 'arraybuffer', maxRedirects: 5, timeout: 15000 });
      // choose extension from content-type if possible
      const ct = (res.headers && res.headers['content-type']) || '';
      const ext = ct.includes('svg') ? '.svg' : (ct.includes('png') ? '.png' : '.jpg');
      const filename = `x-wallpaper-${Date.now()}${ext}`;
      const target = path.join(IMAGES_DIR, filename);
      fs.writeFileSync(target, res.data);
      return target;
    } catch (e) {
      console.warn(`downloadImage attempt ${i + 1} failed:`, e.message || e);
      if (i < attempts - 1) await new Promise(r => setTimeout(r, 1200 * (i + 1)));
      else throw e;
    }
  }
}

// List of source builders (tried in order). Each returns a URL string.
const SOURCE_BUILDERS = [
  // Unsplash: supports query
  (q) => {
    const qq = q && q.trim() ? q.trim() : 'nature';
    return `https://source.unsplash.com/1920x1080/?${encodeURIComponent(qq)}`;
  },
  // Picsum.photos: random image fallback
  (q) => `https://picsum.photos/1920/1080?random=${Date.now()}`,
  // Placekitten: last-resort fallback
  (q) => `https://placekitten.com/1920/1080`
];

async function fetchImageFromSources(query) {
  let lastErr = null;
  for (const builder of SOURCE_BUILDERS) {
    const url = builder(query);
    try {
      const file = await downloadImage(url);
      return { file, src: url };
    } catch (e) {
      lastErr = e;
      console.warn('fetchImageFromSources failed for', url, e && e.message ? e.message : e);
    }
  }
  // Try local fallback images in assets/fallback
  try {
    const FALLBACK_DIR = path.join(__dirname, 'assets', 'fallback');
    if (fs.existsSync(FALLBACK_DIR)) {
      const files = fs.readdirSync(FALLBACK_DIR).filter(f => !f.startsWith('.'));
      if (files.length) {
        const pick = files[Math.floor(Math.random() * files.length)];
        const filePath = path.join(FALLBACK_DIR, pick);
        console.warn('Using local fallback image:', filePath);
        return { file: filePath, src: `local:${pick}` };
      }
    }
  } catch (e) {
    console.warn('Local fallback check failed:', e && e.message ? e.message : e);
  }
  throw lastErr || new Error('No image source succeeded');
}

async function setWallpaper(file) {
  const platform = process.platform;
  // normalize file path: strip file:// if present
  if (typeof file === 'string' && file.startsWith('file://')) file = file.replace('file://', '');
  if (platform === 'linux') {
    // Try GNOME gsettings first
    try {
      await execPromise(`gsettings set org.gnome.desktop.background picture-uri 'file://${file}'`);
      return;
    } catch (e) {
      // fallback to feh
    }
    try {
      await execPromise(`feh --bg-scale '${file}'`);
      return;
    } catch (e) {
      console.warn('Failed to set wallpaper via gsettings/feh:', e.message);
    }
  } else if (platform === 'darwin') {
    // macOS AppleScript
    const script = `osascript -e 'tell application "System Events" to tell every desktop to set picture to "${file}"'`;
    await execPromise(script);
    return;
  } else if (platform === 'win32') {
    // Windows: use SystemParametersInfo via PowerShell to set desktop wallpaper
    try {
      // ensure file is a local path
      let winPath = file;
      if (winPath.startsWith('file://')) winPath = winPath.replace('file://', '');
      winPath = winPath.replace(/\\/g, '\\\\');
      const ps = `Add-Type -Namespace Win32 -Name NativeMethods -MemberDefinition '\n[System.Runtime.InteropServices.DllImport("user32.dll", SetLastError = true)]\npublic static extern bool SystemParametersInfo(int uAction, int uParam, string lpvParam, int fuWinIni);\n' ; [Win32.NativeMethods]::SystemParametersInfo(20,0,\"${winPath}\",3)`;
      await execPromise(`powershell -NoProfile -NonInteractive -Command ${quoteArg(ps)}`);
      return;
    } catch (e) {
      console.warn('Failed to set wallpaper on Windows:', e && e.message ? e.message : e);
    }
  }
}

async function setDailyWallpaper(query) {
  const result = await fetchImageFromSources(query);
  await setWallpaper(result.file);
  return { file: result.file, src: result.src };
}

function execPromise(cmd) {
  return new Promise((resolve, reject) => {
    exec(cmd, (err, stdout, stderr) => {
      if (err) return reject(err);
      resolve({ stdout, stderr });
    });
  });
}

function quoteArg(s) {
  return '"' + s.replace(/"/g, '\\"') + '"';
}

async function ensureDaily() {
  const data = loadData();
  const today = new Date().toISOString().slice(0, 10);
  if (data.lastDate === today && data.history && data.history.length) return data;

  const prefs = data.prefs || { query: '' };
  const result = await setDailyWallpaper(prefs.query);

  const entry = { date: today, src: result.src, file: result.file };
  data.history = [entry].concat(data.history || []).slice(0, 7);
  data.lastDate = today;
  saveData(data);
  return data;
}

function createWindow() {
  const win = new BrowserWindow({
    width: 900,
    height: 650,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      backgroundThrottling: false
    },
    show: false
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());
}

app.whenReady().then(() => {
  createWindow();
  // Run daily update in background; don't let network failures stop the app
  ensureDaily().catch(e => {
    console.warn('ensureDaily failed:', e && e.message ? e.message : e);
  });
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

ipcMain.handle('get-state', async () => {
  return loadData();
});

ipcMain.handle('fetch-new', async (event, { force }) => {
  try {
    const data = loadData();
    const prefs = data.prefs || { query: '' };
    const result = await setDailyWallpaper(prefs.query);
    const today = new Date().toISOString().slice(0, 10);
    const entry = { date: today, src: result.src, file: result.file };
    if (force) {
      data.history = [entry].concat(data.history || []);
    } else {
      if (data.lastDate === today) data.history[0] = entry; else data.history = [entry].concat(data.history || []);
    }
    data.history = (data.history || []).slice(0, 7);
    data.lastDate = today;
    saveData(data);
    return { data };
  } catch (e) {
    console.warn('fetch-new failed:', e && e.message ? e.message : e);
    return { error: e && e.message ? e.message : String(e), data: loadData() };
  }
});

ipcMain.handle('set-prefs', async (event, prefs) => {
  const data = loadData();
  data.prefs = prefs;
  saveData(data);
  return data;
});

ipcMain.handle('set-wallpaper', async (event, { file }) => {
  try {
    if (!file) throw new Error('no file provided');
    // file may be a remote URL or a local filesystem path. Prefer local path if present.
    let pathToUse = file;
    if (file.startsWith('http://') || file.startsWith('https://')) {
      // download remote image to temp and set
      const tmp = await downloadImage(file);
      pathToUse = tmp;
    }
    await setWallpaper(pathToUse);
    return { ok: true };
  } catch (e) {
    console.warn('set-wallpaper failed:', e && e.message ? e.message : e);
    return { error: e && e.message ? e.message : String(e) };
  }
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
