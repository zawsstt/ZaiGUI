// F 组：工作流运行富卡截图（消息流内嵌 CreateWorkflow 卡片，2.2.12 官方样式复刻）
// 用法：cd foxland/eisland-shell && ./node_modules/electron/dist/electron.exe <本脚本>
const { capture, js } = require('./capture-lib.cjs');

const DESKTOP = { w: 1440, height: 900, h: 900 };

const proofText = (selectors) => `(() => {
  const sels = ${JSON.stringify(selectors)};
  for (const s of sels) {
    const el = document.querySelector(s);
    if (el && el.textContent && el.textContent.trim()) {
      return el.textContent.replace(/\\s+/g, ' ').trim().slice(0, 80);
    }
  }
  return 'NOT_FOUND';
})()`;

async function main() {
  const { app } = require('electron');
  app.on('window-all-closed', () => {});
  await app.whenReady();

  // 进入 mock 会话（点会话列表第一项），滚动到工作流卡
  await capture(app, {
    name: 'zaigui-workflow-card.png',
    hash: '',
    size: DESKTOP,
    waitMs: 4500,
    setup: async (wc) => {
      // 已知坑：changelog 弹窗遮挡画面——预置 localStorage 已见标记后重载
      await js(wc, `(() => { try { localStorage.setItem('zcode.lastSeenChangelogVersion', '2.2.12'); } catch {} return 'set'; })()`);
      await wc.reload();
      await js(wc, `new Promise(r => setTimeout(r, 4200))`);
      // 兜底：若仍存在弹窗，点「知道了」关掉
      await js(wc, `(() => {
        const btns = [...document.querySelectorAll('.changelog-dialog button, [role=dialog] button')];
        const ok = btns.find(b => b.textContent && b.textContent.includes('知道了'));
        if (ok) { ok.click(); return 'closed-changelog'; }
        return 'no-changelog';
      })()`);
      await js(wc, `new Promise(r => setTimeout(r, 600))`);
      // 点第一项 mock 会话
      await js(wc, `(() => {
        const row = document.querySelector('[data-session-id]');
        if (row) { row.click(); return 'session-clicked'; }
        return 'no-session-row';
      })()`);
      await js(wc, `new Promise(r => setTimeout(r, 2500))`);
      // 滚到工作流卡（wf-motion）
      await js(wc, `(() => {
        const card = document.querySelector('.wf-motion');
        if (card) { card.scrollIntoView({ block: 'center' }); return 'scrolled'; }
        return 'card-not-found';
      })()`);
      await js(wc, `new Promise(r => setTimeout(r, 1200))`);
    },
    assert: async (wc) => js(wc, proofText(['.wf-motion', '.wf-agent-pill', '[data-station-status]'])),
  });

  console.log('group F done');
  app.quit();
}

main();
