// E 组：2.2.12 桌面端新功能截图（手机远控弹窗 / 已连接卡片 / 工作流运行面板）
// 用法：cd foxland/eisland-shell && ./node_modules/electron/dist/electron.exe <本脚本>
const { capture, js } = require('./capture-lib.cjs');

const DESKTOP = { w: 1440, h: 900 };

const proofText = (selectors) => `(() => {
  const sels = ${JSON.stringify(selectors)};
  for (const s of sels) {
    const el = document.querySelector(s);
    if (el && el.textContent && el.textContent.trim()) {
      return el.textContent.replace(/\\s+/g, ' ').trim().slice(0, 60);
    }
  }
  return 'NOT_FOUND';
})()`;

/** 点顶栏手机图标打开远控弹窗（mock 会回 url → 画二维码） */
const openRemoteDialog = `(() => {
  const btn = [...document.querySelectorAll('button')]
    .find(b => (b.getAttribute('data-tooltip') || '').includes('remoteView') || (b.getAttribute('data-tooltip') || '').includes('远控'));
  if (!btn) return 'phone-btn-not-found';
  btn.click();
  return 'clicked';
})()`;

async function main() {
  const { app } = require('electron');
  app.on('window-all-closed', () => {});
  await app.whenReady();

  // ---- 桌面：手机远控弹窗（二维码 + URL）----
  await capture(app, {
    name: 'zaigui-remote-dialog.png',
    hash: '',
    size: DESKTOP,
    waitMs: 4200,
    setup: async (wc) => { await js(wc, openRemoteDialog); },
    assert: async (wc) => js(wc, proofText(['.remote-view-dialog__title', '.remote-view-dialog'])),
  });

  // ---- 桌面：动态工作流运行面板（右栏 tab；顶栏工作流图标开）----
  await capture(app, {
    name: 'zaigui-workflow-runs.png',
    hash: '',
    size: DESKTOP,
    waitMs: 4200,
    setup: async (wc) => {
      await js(wc, `(() => {
        const btn = [...document.querySelectorAll('button')]
          .find(b => (b.getAttribute('data-tooltip') || '').includes('动态工作流'));
        if (!btn) return 'dwf-btn-not-found';
        btn.click();
        return 'clicked';
      })()`);
    },
    assert: async (wc) => js(wc, proofText(['.dwf-panel', '.dwf-run', '[data-testid*="dwf"]'])),
  });

  console.log('group E shots done');
  app.quit();
}

main();
