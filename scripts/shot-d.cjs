// D 组：2.2.12 新功能截图采集（手机视口：设置页两处 / 主界面 / 使用统计）
// 用法：cd foxland/eisland-shell && ./node_modules/electron/dist/electron.exe <本脚本>
// 手机视口 390x844 模拟真机（与 IAB 实测同宽）。
const { capture, js } = require('./capture-lib.cjs');

const MOBILE = { w: 390, h: 844 };

/** 断言：返回页面可见的关键文本（证明这张图拍到了目标界面） */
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

/** 在设置页里点某个导航项（hash 白名单外的页需要点击进入） */
const clickNav = (label) => `(() => {
  const item = [...document.querySelectorAll('.settings-view__nav-item')]
    .find(b => b.textContent && b.textContent.includes('${label}'));
  if (item) { item.click(); return 'clicked=${label}'; }
  return 'nav-not-found';
})()`;

async function main() {
  const { app } = require('electron');
  // 已知坑（capture 工装记忆）：每 shot 关窗触发 window-all-closed 默认退出，
  // 后续采集全被掐断——必须挂空 handler 保持进程存活
  app.on('window-all-closed', () => {});
  await app.whenReady();

  // ---- 手机视口：主界面（待命态问候 + 输入区，抽屉收起）----
  await capture(app, {
    name: 'zaigui-mobile-main.png',
    hash: '',
    size: MOBILE,
    waitMs: 4200,
    setup: async (wc) => {
      // 侧栏抽屉默认展开 → 点遮罩收起，露出主界面
      await js(wc, `(() => {
        const ov = document.querySelector('.bg-black\\\\/50') || [...document.querySelectorAll('div')].find(d => String(d.className).includes('bg-black'));
        if (ov) { ov.click(); return 'overlay-clicked'; }
        const side = document.getElementById('plugin-sidebar');
        return side ? 'sidebar-present-no-overlay' : 'already-clean';
      })()`);
    },
    assert: async (wc) => js(wc, proofText(['.welcome__greeting', 'h1', '.chat-header'])),
  });

  // ---- 手机视口：侧栏抽屉（窄屏浮层形态）----
  await capture(app, {
    name: 'zaigui-mobile-sidebar.png',
    hash: '',
    size: MOBILE,
    waitMs: 4200,
    setup: async (wc) => {
      // 确保侧栏抽屉展开（点击顶栏侧栏开关；窄屏下默认可能已收起）
      await js(wc, `(() => {
        const side = document.getElementById('plugin-sidebar');
        const drawerOpen = side && String(side.className).includes('absolute');
        if (drawerOpen) return 'drawer-already-open';
        const btn = [...document.querySelectorAll('button')].find(b => (b.getAttribute('aria-label') || b.getAttribute('data-tooltip') || '').includes('侧栏'));
        if (btn) { btn.click(); return 'toggle-clicked'; }
        return 'toggle-not-found';
      })()`);
      await js(wc, `new Promise(r => setTimeout(r, 800))`);
    },
    assert: async (wc) => js(wc, `(() => {
      const side = document.getElementById('plugin-sidebar');
      const open = side && String(side.className).includes('absolute');
      const rows = document.querySelectorAll('[data-session-id]').length;
      return 'drawer=' + (open ? 'open' : 'closed') + '|rows=' + rows;
    })()`),
  });

  // ---- 手机视口：设置·模型设置（单栏全宽卡片 + 横滑导航）----
  await capture(app, {
    name: 'zaigui-mobile-models.png',
    hash: '#models',
    size: MOBILE,
    waitMs: 4200,
    assert: async (wc) => js(wc, proofText(['.model-list-view__section-title', '.settings-view__title'])),
  });

  // ---- 手机视口：设置·使用统计（2×2 活动度网格 + 单行标题）----
  await capture(app, {
    name: 'zaigui-mobile-usage.png',
    hash: '#usage',
    size: MOBILE,
    waitMs: 4200,
    assert: async (wc) => js(wc, proofText(['.usage-view__page-title', '.usage-view__section-title'])),
  });

  // ---- 手机视口：设置·基础（导航无分组标签、统一高度）----
  await capture(app, {
    name: 'zaigui-mobile-settings-nav.png',
    hash: '#basic',
    size: MOBILE,
    waitMs: 4000,
    assert: async (wc) => js(wc, proofText(['.settings-view__title', '.settings-view__nav-item'])),
  });

  // ---- 手机视口：对话视图（mock 会话 + 工具卡 + 输入区，手机端真实对话形态）----
  await capture(app, {
    name: 'zaigui-mobile-chat.png',
    hash: '',
    size: MOBILE,
    waitMs: 4200,
    setup: async (wc) => {
      // 窄屏抽屉默认展开（实测 'drawer=open' 无需点击）——直接点会话行进入对话
      // （行点击的 handleSelect 会自动收起抽屉露出主区）
      await js(wc, `(() => {
        const row = document.querySelector('[data-session-id]');
        if (row) { row.click(); return 'session-clicked'; }
        return 'no-session';
      })()`);
      await js(wc, `new Promise(r => setTimeout(r, 3000))`);
    },
    assert: async (wc) => js(wc, `(() => {
      const msgs = document.querySelectorAll('.msg, [class*="message"]').length;
      const input = !!document.querySelector('.chat-input-box, [contenteditable]');
      const title = document.querySelector('h1, .session-title')?.textContent?.trim().slice(0,30) || '';
      return 'msgs=' + msgs + '|input=' + input + '|title=' + title;
    })()`),
  });

  console.log('group D shots done');
  app.quit();
}

main();
