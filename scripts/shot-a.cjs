// A 组：设置中心 13 个 tab 全量截图（zaigui-settings-<tab>.png）
// 用法：cd eisland-shell && ./node_modules/electron/dist/electron.exe <本脚本>
//
// 路由事实（webview/src/App.tsx settingsHashes 白名单）：
//   #settings/#basic/#models/#other/#skills/#agents/#mcp/#market/#hooks/#offpeak/#usage 可直达；
//   #memory/#browser/#advanced/#workflows 不在白名单 → 需 #basic 进入后点击侧栏对应 nav。
// 激活态证明：SettingsView 侧栏 nav（.settings-view__nav-item.active，按 navItems 顺序），
// assert 返回 "active=<tab>|tip=<tooltip>|h=<面板标题>"。
const { capture, js } = require('./capture-lib.cjs');

const KEYS = [
  'basic', 'models', 'usage', 'memory', 'skills', 'agents', 'mcp', 'market',
  'browser', 'advanced', 'hooks', 'offpeak', 'workflows', 'other',
];
const HASH_OK = new Set([
  'settings', 'basic', 'models', 'other', 'skills', 'agents',
  'mcp', 'market', 'hooks', 'offpeak', 'usage',
]);
const TABS = KEYS.filter((k) => k !== 'other');

const ASSERT_JS = `(() => {
  const keys = ${JSON.stringify(KEYS)};
  const items = Array.from(document.querySelectorAll('.settings-view__nav-item'));
  const idx = items.findIndex((b) => b.classList.contains('active'));
  if (idx < 0) return 'active=NONE|navcount=' + items.length;
  const tip = items[idx].getAttribute('data-tooltip') || '';
  const h = document.querySelector('.settings-view__content h1, .settings-view__content h2, .settings-view__content h3');
  return 'active=' + keys[idx] + '|tip=' + tip + '|h=' + (h ? h.textContent.replace(/\\s+/g, ' ').trim().slice(0, 50) : '');
})()`;

function clickNavJs(tab) {
  const idx = KEYS.indexOf(tab);
  return `(() => {
    const items = document.querySelectorAll('.settings-view__nav-item');
    if (!items[${idx}]) return 'nav-missing:${idx}/' + items.length;
    items[${idx}].click();
    return 'clicked:${idx}';
  })()`;
}

async function main() {
  const { app } = require('electron');
  await app.whenReady();
  // capture() 每 shot 结束 destroy 窗口；不拦 window-all-closed 会触发默认 quit，
  // 与下一 shot 的全新窗口创建竞态（loadURL ERR_FAILED 后整个进程退出 0）
  app.on('window-all-closed', () => {});

  const results = [];
  for (const tab of TABS) {
    const direct = HASH_OK.has(tab);
    const spec = {
      name: `zaigui-settings-${tab}.png`,
      hash: direct ? `#${tab}` : '#basic',
      waitMs:
        tab === 'workflows' ? 3500 :
        (tab === 'market' || tab === 'hooks') ? 2500 :
        tab === 'usage' ? 2200 : 1600,
      assert: (wc) => js(wc, ASSERT_JS),
    };
    if (!direct) spec.setup = (wc) => js(wc, clickNavJs(tab));

    // 最多 2 次尝试：proof 必须含 active=<tab>，否则视为路由未生效重试
    let r = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      r = await capture(app, spec);
      if (r.proof.includes(`active=${tab}`)) break;
      console.log(`  [${tab}] proof mismatch (attempt ${attempt}): ${r.proof} -> retry`);
    }
    results.push(r);
  }

  console.log('\n=== PROOF LIST ===');
  for (const r of results) console.log(`${r.name} | ${r.proof}`);

  const bad = results.filter((r) => !r.proof.includes('active='));
  const dup = results.filter(
    (r, i) => results.findIndex((x) => x.proof === r.proof) !== i,
  );
  console.log('\n=== SELF-CHECK ===');
  console.log(`total=${results.length} mismatched=${bad.length} duplicateProofs=${dup.length}`);
  if (bad.length) for (const b of bad) console.log('MISMATCH: ' + b.name + ' | ' + b.proof);
  if (dup.length) for (const d of dup) console.log('DUP: ' + d.name + ' | ' + d.proof);
  app.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
