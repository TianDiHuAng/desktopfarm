// 桌面农场 · 主进程
// 窗口可自由拖拽缩放；三档形态只是"预设尺寸"，不再是硬性限制
const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, globalShortcut, screen, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

// 预设尺寸（用户仍可自由拖拽改变）
const PRESETS = {
  mini: { w: 88, h: 88, resizable: false },
  compact: { w: 340, h: 168, resizable: true },
  full: { w: 460, h: 700, resizable: true },
};

const MIN_SIZE = { w: 260, h: 120 };
const MAX_SIZE = { w: 900, h: 1000 };

let win = null;
let tray = null;
let quitting = false;

// ---------- 状态持久化 ----------
function statePath() {
  return path.join(app.getPath('userData'), 'window-state.json');
}
function readState() {
  try { return JSON.parse(fs.readFileSync(statePath(), 'utf8')); } catch (e) { return {}; }
}
function writeState(patch) {
  const next = Object.assign(readState(), patch);
  try {
    fs.mkdirSync(path.dirname(statePath()), { recursive: true });
    fs.writeFileSync(statePath(), JSON.stringify(next));
  } catch (e) { /* ignore */ }
}

function clampToScreen(bounds) {
  const area = screen.getDisplayMatching(bounds).workArea;
  const x = Math.min(Math.max(bounds.x, area.x - 8), area.x + area.width - bounds.width + 8);
  const y = Math.min(Math.max(bounds.y, area.y - 8), area.y + area.height - bounds.height + 8);
  return { x: Math.round(x), y: Math.round(y) };
}

// ---------- 窗口 ----------
function createWindow() {
  const st = readState();
  const mode = PRESETS[st.mode] ? st.mode : 'compact';
  const preset = PRESETS[mode];

  // 记住的尺寸优先于预设
  let w = Number(st.w) || preset.w;
  let h = Number(st.h) || preset.h;
  w = Math.max(MIN_SIZE.w, Math.min(MAX_SIZE.w, w));
  h = Math.max(MIN_SIZE.h, Math.min(MAX_SIZE.h, h));

  const options = {
    width: w,
    height: h,
    useContentSize: true,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    roundedCorners: true,
    // 让窗口内容按圆角裁剪，避免透明窗口露出直角
    thickFrame: false,
    resizable: preset.resizable,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      additionalArguments: ['--farm-mode=' + mode],
    },
  };

  if (typeof st.x === 'number' && typeof st.y === 'number') {
    const c = clampToScreen({ x: st.x, y: st.y, width: w, height: h });
    options.x = c.x;
    options.y = c.y;
  } else {
    const area = screen.getPrimaryDisplay().workArea;
    options.x = area.x + area.width - w - 24;
    options.y = area.y + area.height - h - 60;
  }

  win = new BrowserWindow(options);
  win.setAlwaysOnTop(true, 'floating');
  try { win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch (e) { /* ignore */ }
  win.loadFile(path.join(__dirname, 'game', 'index.html'));

  win.once('ready-to-show', () => win.showInactive());

  win.on('close', (e) => {
    if (!quitting) { e.preventDefault(); win.hide(); }
  });

  // 拖动和缩放都要记住
  win.on('moved', saveBounds);
  win.on('resized', saveBounds);
}

function saveBounds() {
  if (!win || win.isDestroyed()) return;
  const b = win.getBounds();
  writeState({ x: b.x, y: b.y, w: b.width, h: b.height });
}

// ---------- 形态切换（只改预设尺寸，仍可继续拖拽） ----------
function applyMode(mode) {
  if (!win || win.isDestroyed()) return;
  const preset = PRESETS[mode] || PRESETS.compact;
  const b = win.getBounds();
  const target = clampToScreen({ x: b.x, y: b.y, width: preset.w, height: preset.h });

  win.setResizable(preset.resizable);
  win.setBounds({ x: target.x, y: target.y, width: preset.w, height: preset.h });
  writeState({ mode: mode, x: target.x, y: target.y, w: preset.w, h: preset.h });
  updateTrayMenu(mode);
}

function toggleWindow() {
  if (!win || win.isDestroyed()) return;
  if (win.isVisible()) win.hide();
  else win.showInactive();
}

// ---------- 托盘 ----------
function updateTrayMenu(mode) {
  if (!tray) return;
  const cur = mode || readState().mode || 'compact';
  const items = [
    { label: win && win.isVisible() ? '隐藏挂件' : '显示挂件', click: toggleWindow },
    { type: 'separator' },
    { label: '迷你图标', type: 'radio', checked: cur === 'mini', click: () => { applyMode('mini'); win.showInactive(); } },
    { label: '桌面挂件', type: 'radio', checked: cur === 'compact', click: () => { applyMode('compact'); win.showInactive(); } },
    { label: '完整面板', type: 'radio', checked: cur === 'full', click: () => { applyMode('full'); win.showInactive(); } },
    { type: 'separator' },
    { label: '回到屏幕右下角', click: resetPosition },
    {
      label: '总在最前',
      type: 'checkbox',
      checked: win ? win.isAlwaysOnTop() : true,
      click: (item) => { if (win) win.setAlwaysOnTop(item.checked, 'floating'); },
    },
    { type: 'separator' },
    { label: '退出桌面农场', click: () => { quitting = true; app.quit(); } },
  ];
  tray.setContextMenu(Menu.buildFromTemplate(items));
}

function resetPosition() {
  if (!win || win.isDestroyed()) return;
  const area = screen.getPrimaryDisplay().workArea;
  const b = win.getBounds();
  const x = area.x + area.width - b.width - 24;
  const y = area.y + area.height - b.height - 60;
  win.setBounds({ x: Math.round(x), y: Math.round(y), width: b.width, height: b.height });
  saveBounds();
}

function createTray() {
  const iconPath = path.join(__dirname, 'assets', 'tray.png');
  if (!fs.existsSync(iconPath)) return;
  tray = new Tray(nativeImage.createFromPath(iconPath));
  tray.setToolTip('桌面农场 · 点击显示/隐藏');
  updateTrayMenu();
  tray.on('click', toggleWindow);
}

// ---------- 生命周期 ----------
app.whenReady().then(() => {
  createWindow();
  createTray();
  globalShortcut.register('CommandOrControl+Shift+F', toggleWindow);
});

app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => { /* 常驻托盘 */ });
app.on('activate', () => {
  if (!win || win.isDestroyed()) createWindow();
  else win.showInactive();
});

// ---------- IPC ----------
// ---------- 音乐文件夹（Electron 能记住真实路径，浏览器不行） ----------
const AUDIO_EXT = /\.(mp3|m4a|wav|ogg|flac|aac|opus)$/i;

function musicConfigPath() {
  return path.join(app.getPath('userData'), 'music-folder.json');
}

function readMusicConfig() {
  try { return JSON.parse(fs.readFileSync(musicConfigPath(), 'utf8')); } catch (e) { return {}; }
}

function writeMusicConfig(cfg) {
  try {
    fs.mkdirSync(path.dirname(musicConfigPath()), { recursive: true });
    fs.writeFileSync(musicConfigPath(), JSON.stringify(cfg));
  } catch (e) { /* ignore */ }
}

// 扫描文件夹里的音频，返回 file:// URL 列表
function scanMusicFolder(dir) {
  const out = [];
  function walk(d, depth) {
    if (depth > 3) return;   // 防止深层递归
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
    for (const ent of entries) {
      const full = path.join(d, ent.name);
      if (ent.isDirectory()) walk(full, depth + 1);
      else if (AUDIO_EXT.test(ent.name)) {
        // 转成 file:// URL，渲染进程的 <audio> 能直接播
        const url = 'file:///' + full.replace(/\\/g, '/').replace(/#/g, '%23').replace(/\?/g, '%3F');
        out.push({ name: ent.name, url: url, path: full });
      }
    }
  }
  walk(dir, 0);
  return out.sort((a, b) => a.name.localeCompare(b.name, 'zh'));
}

ipcMain.handle('music:pick-folder', async () => {
  const res = await dialog.showOpenDialog(win, {
    title: '选择音乐文件夹',
    properties: ['openDirectory'],
  });
  if (res.canceled || !res.filePaths.length) return { ok: false, files: [] };
  const dir = res.filePaths[0];
  const files = scanMusicFolder(dir);
  writeMusicConfig({ folder: dir });
  return { ok: true, folder: dir, files: files };
});

ipcMain.handle('music:load-saved', async () => {
  const cfg = readMusicConfig();
  if (!cfg.folder || !fs.existsSync(cfg.folder)) return { ok: false, files: [], folder: '' };
  const files = scanMusicFolder(cfg.folder);
  return { ok: true, folder: cfg.folder, files: files };
});

ipcMain.handle('music:clear-saved', async () => {
  writeMusicConfig({});
  return { ok: true };
});

ipcMain.on('win:mode', (e, mode) => applyMode(mode));

// 挂件形态高度自适应：渲染进程量出内容高度后回传，窗口贴着内容
ipcMain.on('win:fit-height', (e, height) => {
  if (!win || win.isDestroyed()) return;
  const cur = readState().mode || 'compact';
  if (cur !== 'compact') return;                 // 只有挂件形态自适应
  const h = Math.max(96, Math.min(720, Math.round(height)));
  const b = win.getBounds();
  if (Math.abs(b.height - h) < 2) return;        // 变化太小就跳过，避免抖动
  const target = clampToScreen({ x: b.x, y: b.y, width: b.width, height: h });
  win.setBounds({ x: target.x, y: target.y, width: b.width, height: h });
  writeState({ x: target.x, y: target.y, w: b.width, h: h });
});

ipcMain.on('win:hide', () => win && win.hide());
ipcMain.on('win:minimize', () => win && win.hide());
ipcMain.on('win:close', () => win && win.hide());
ipcMain.on('win:toggle-pin', () => {
  if (!win) return;
  win.setAlwaysOnTop(!win.isAlwaysOnTop(), 'floating');
  updateTrayMenu();
});
