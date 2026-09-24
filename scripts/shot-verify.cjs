// 1.0.0 视觉验收截图：欢迎页 / 主会话 / 设置市场（新 logo + 官方主题）
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const OUT = 'D:/Users/ex_xiejr5/Desktop/foxland/zcode-jetbrains-plugin/docs/screenshots';
const BASE = 'http://localhost:5173/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.on('window-all-closed', () => {});

async function shot(win, name, hash, wait) {
  for (let a = 1; a <= 3; a++) {
    try { await win.loadURL(`${BASE}?v=${Date.now()}${hash}`); break; }
    catch (e) { console.log(`retry ${a} ${name}`); await sleep(1200); }
  }
  await sleep(wait);
  // 关闭 changelog 弹窗（若有）
  await win.webContents.executeJavaScript(`document.querySelector('.changelog-dialog__overlay')?.click(); 'ok'`).catch(() => {});
  await sleep(400);
  const img = await win.webContents.capturePage();
  fs.writeFileSync(path.join(OUT, name), img.toPNG());
  console.log('saved', name, img.getSize().width + 'x' + img.getSize().height);
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1440, height: 900, show: false, webPreferences: { offscreen: true } });
  // 预热窗口：预置 changelog 已读，规避版本弹窗
  try { await win.loadURL(BASE); await sleep(4500);
    await win.webContents.executeJavaScript(`localStorage.setItem('zcode.lastSeenChangelogVersion','1.0.0'); 'ok'`);
  } catch (e) { console.log('warmup retry'); }
  win.destroy();
  const win2 = new BrowserWindow({ width: 1440, height: 900, show: false, webPreferences: { offscreen: true } });
  await shot(win2, 'zaigui-welcome.png', '', 4500);
  await shot(win2, 'zaigui-main.png', '', 4500);
  await shot(win2, 'zaigui-settings-market.png', '#market', 2500);
  win2.destroy();
  app.quit();
}).catch((e) => { console.error(e); app.exit(1); });
