const { contextBridge, ipcRenderer } = require('electron');

// 主进程通过 additionalArguments 传入初始形态，避免首帧尺寸跳变
const arg = process.argv.find((a) => a.startsWith('--farm-mode='));
const initialMode = arg ? arg.split('=')[1] : 'compact';

contextBridge.exposeInMainWorld('farmWindow', {
  initialMode,
  setMode: (mode) => ipcRenderer.send('win:mode', mode),
  // 挂件形态：把内容真实高度告诉主进程，让窗口高度贴合内容
  fitHeight: (h) => ipcRenderer.send('win:fit-height', h),
  hide: () => ipcRenderer.send('win:hide'),
  minimize: () => ipcRenderer.send('win:minimize'),
  close: () => ipcRenderer.send('win:close'),
  togglePin: () => ipcRenderer.send('win:toggle-pin'),

  // 音乐文件夹：Electron 里能记住真实路径，下次启动自动恢复
  pickMusicFolder: () => ipcRenderer.invoke('music:pick-folder'),
  loadSavedMusic: () => ipcRenderer.invoke('music:load-saved'),
  clearSavedMusic: () => ipcRenderer.invoke('music:clear-saved'),
});
