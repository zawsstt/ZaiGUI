// 截图 B 组：核心会话流 + 输入增强（zaigui-main / welcome / history / input-at / input-slash / subagent）
// 运行：cd eisland-shell && ./node_modules/electron/dist/electron.exe <本脚本>
// 依赖：webview dev server（http://localhost:5173/，bridge.ts dev mock 提供会话/消息/补全数据）
const { app, BrowserWindow } = require('electron');
const { capture, js, sleep } = require('./capture-lib.cjs');

// Electron 下无 JCEF 桥：store init 轮询 40×50ms 超时后才落 mock（≈2s），
// 再叠加 listSessions/messages 200ms 响应与欢迎页打字机动效，统一预热 4.2s
const BOOT_WAIT = 4200;

/** 若「版本更新」弹窗意外弹出（changelog），点遮罩关闭（onClose 会写已读标记） */
async function dismissChangelogIfAny(wc) {
  const r = await js(wc, `(() => {
    const ov = document.querySelector('.changelog-dialog__overlay');
    if (!ov) return 'none';
    ov.click();
    return 'closed';
  })()`);
  if (r === 'closed') await sleep(500);
  return r;
}

/** 一次性引导：预置 changelog 已读标记（zcode.lastSeenChangelogVersion=APP_VERSION），
 *  后续每个新窗口挂载时 KV_DISABLED → check() 比对相等 → 不再弹「版本更新」遮挡画面 */
async function seedChangelogSeen() {
  const win = new BrowserWindow({ width: 1000, height: 700, show: false, webPreferences: { offscreen: true } });
  try {
    await win.loadURL('http://localhost:5173/');
  } catch (e) {
    console.log('  [seed] load fail:', e.code || e.message);
  }
  await sleep(1200);
  try {
    await win.webContents.executeJavaScript(
      `window.localStorage.setItem('zcode.lastSeenChangelogVersion', '0.4.0'); 'ok'`, true);
  } catch (e) {
    console.log('  [seed] set fail:', e.message);
  }
  win.destroy();
}

/** 页面活性兜底：偶发 load ERR_FAILED（capture-lib 3 次重试仍失败时页面空白），
 *  setup 内自查 .app/.header，缺失则重载并等 mock 桥超时（BOOT_WAIT）重新就绪 */
async function ensureAppLive(wc) {
  const alive = () => js(wc, `!!(document.querySelector('.app') && document.querySelector('.header'))`).catch(() => false);
  if (await alive()) return true;
  for (let a = 1; a <= 2; a++) {
    console.log(`  [ensureAppLive] 页面失活，重载 ${a}…`);
    try { await wc.loadURL('http://localhost:5173/?shot=reb' + Date.now() + '_' + a); } catch (e) { console.log('  [ensureAppLive] reload fail:', e.code || e.message); }
    await sleep(BOOT_WAIT);
    if (await alive()) return true;
  }
  return false;
}

/** 点击顶栏历史按钮（ChatHeader：.icon-button 内 .codicon-history）切到 history 视图 */
async function openHistoryView(wc) {
  const r = await js(wc, `(() => {
    const icon = document.querySelector('.header .icon-button .codicon-history');
    const btn = icon && icon.closest('button');
    if (!btn) return 'NO_HISTORY_BTN';
    btn.click();
    return 'ok';
  })()`);
  await sleep(700); // listSessions mock 已在预热期返回，视图切换即时
  return r;
}

/** 待命态 → 历史 → 点第一个 mock 会话条目 → 回聊天视图（handleItemClick：无当前会话直接 onSelect+onBack） */
async function openFirstSession(wc) {
  const h = await openHistoryView(wc);
  const r = await js(wc, `(() => {
    const item = document.querySelector('.history-list .session-item');
    if (!item) return 'NO_SESSION_ITEM';
    const title = (item.querySelector('.session-item__title-text') || {}).textContent || '';
    item.click();
    return 'ok:' + title.trim();
  })()`);
  // locateSession(mock 200ms) → onSelect + onBack → subscribe/messages(mock 100/200ms) → 渲染
  await sleep(1400);
  return h + '/' + r;
}

/** 向 contenteditable 编辑器（.input-editable）注入文本并把光标放末尾后派发 input 事件，
 *  触发 InputBox 的 @ 文件补全 / 行首 / 技能补全检测（checkMentionTrigger/checkSlashTrigger） */
async function typeEditorText(wc, text) {
  return js(wc, `(() => {
    const el = document.querySelector('.input-editable');
    if (!el) return 'NO_EDITOR';
    el.focus();
    el.textContent = ${JSON.stringify(text)};
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    el.dispatchEvent(new InputEvent('input', {
      bubbles: true, cancelable: true,
      data: ${JSON.stringify(text)}, inputType: 'insertText',
    }));
    return 'ok';
  })()`);
}

// capture-lib 每个 shot 独立开/关窗口：注册 handler 覆盖默认行为，
// 否则 seed 窗口 destroy 的瞬间窗口数归零 → window-all-closed → 应用自动退出
app.on('window-all-closed', () => { /* 保活，由脚本末尾 app.quit() 显式退出 */ });

app.whenReady().then(async () => {
  console.log('[shot-b] 预置 changelog 已读标记…');
  await seedChangelogSeen();

  const results = [];

  // 1) 主界面：打开有内容的 mock 会话（用户消息 + 工具卡组 + 通知卡 + 状态面板 + 输入区）
  results.push(await capture(app, {
    name: 'zaigui-main.png',
    hash: '',
    waitMs: BOOT_WAIT,
    setup: async (wc) => { await ensureAppLive(wc); await openFirstSession(wc); await dismissChangelogIfAny(wc); },
    assert: (wc) => js(wc, `(() => {
      const c = document.querySelector('.messages-container');
      if (!c) return 'ASSERT_FAIL: no .messages-container';
      const t = c.textContent || '';
      const hit = ['请分析这个项目的结构', '早上好'].find((s) => t.includes(s));
      return hit ? '聊天区消息: （mock）…' + hit : 'ASSERT_FAIL: ' + t.replace(/\\s+/g, ' ').slice(0, 60);
    })()`),
  }));

  // 2) 欢迎页：默认待命态（无会话），Logo + 版本角标 + 打字机提示语
  results.push(await capture(app, {
    name: 'zaigui-welcome.png',
    hash: '',
    waitMs: BOOT_WAIT,
    setup: async (wc) => { await ensureAppLive(wc); await dismissChangelogIfAny(wc); },
    assert: (wc) => js(wc, `(() => {
      const hint = document.querySelector('.welcome__hint');
      if (!hint) return 'ASSERT_FAIL: no .welcome__hint';
      const text = hint.textContent.replace(/\\u00A0/g, ' ').replace(/\\s+/g, ' ').trim();
      return text.indexOf('ZCode') >= 0 ? '欢迎语: ' + text : 'ASSERT_FAIL: ' + text;
    })()`),
  }));

  // 3) 历史会话面板：顶栏历史按钮 → 会话/已归档/自动归档 tab + 会话条目列表
  results.push(await capture(app, {
    name: 'zaigui-history.png',
    hash: '',
    waitMs: BOOT_WAIT,
    setup: async (wc) => { await ensureAppLive(wc); await openHistoryView(wc); await dismissChangelogIfAny(wc); },
    assert: (wc) => js(wc, `(() => {
      const info = document.querySelector('.history-info');
      const first = document.querySelector('.session-item__title-text');
      if (!info || !first) return 'ASSERT_FAIL: info=' + (info && info.textContent) + ' first=' + (first && first.textContent);
      return '历史面板: ' + info.textContent.trim() + ' | ' + first.textContent.trim();
    })()`),
  }));

  // 4) 输入框敲 "@"：文件补全弹层（.input-box__mention，mock listFiles 返回 3 个文件）
  results.push(await capture(app, {
    name: 'zaigui-input-at.png',
    hash: '',
    waitMs: BOOT_WAIT,
    setup: async (wc) => {
      await ensureAppLive(wc);
      await dismissChangelogIfAny(wc);
      await typeEditorText(wc, '@');
      await sleep(900); // requestFiles 防抖 200ms + mock 响应 200ms + 渲染
    },
    assert: (wc) => js(wc, `(() => {
      const paths = document.querySelectorAll('.input-box__mention-item .input-box__mention-path');
      if (!paths.length) return 'ASSERT_FAIL: no mention items';
      return '@补全条目: ' + Array.from(paths).slice(0, 3).map((e) => e.textContent).join(' , ');
    })()`),
  }));

  // 5) 输入框敲 "/"：技能/命令补全弹层（.input-box__slash，mock listCommands 含技能+命令）
  results.push(await capture(app, {
    name: 'zaigui-input-slash.png',
    hash: '',
    waitMs: BOOT_WAIT,
    setup: async (wc) => {
      await ensureAppLive(wc);
      await dismissChangelogIfAny(wc);
      await typeEditorText(wc, '/');
      await sleep(900); // requestCommands 防抖 150ms + mock 响应 200ms + 渲染
    },
    assert: (wc) => js(wc, `(() => {
      const items = document.querySelectorAll('.input-box__slash-item');
      if (!items.length) return 'ASSERT_FAIL: no slash items';
      const skill = Array.from(items).find((e) => {
        const n = e.querySelector('.input-box__slash-name');
        return n && n.textContent === '/code-review';
      });
      const first = items[0].querySelector('.input-box__slash-name');
      if (skill) {
        const desc = skill.querySelector('.input-box__slash-desc');
        return '技能条目: /code-review ' + ((desc && desc.textContent) || '');
      }
      return 'ASSERT_FAIL: 无技能条目，首项=' + ((first && first.textContent) || '');
    })()`),
  }));

  // 6) 子代理详情弹窗：打开会话 → 底部状态面板「子代理」tab → 点已完成子代理条目
  //    （call_mock_agent1 无 output → handleAgentClick 走 openSubagentDetail 而非报告弹窗）
  results.push(await capture(app, {
    name: 'zaigui-subagent.png',
    hash: '',
    waitMs: BOOT_WAIT,
    setup: async (wc) => {
      await ensureAppLive(wc);
      const sess = await openFirstSession(wc);      // 消息（含 Agent 工具卡）+ subagents RPC 落账
      await sleep(600);
      await dismissChangelogIfAny(wc);
      // 打开底部状态面板「子代理」tab（StatusPanel 的 tab 是 div.onClick，不是 button）
      const tab = await js(wc, `(() => {
        const icon = document.querySelector('.status-panel-tab .codicon-hubot');
        const tabEl = icon && icon.closest('.status-panel-tab');
        if (!tabEl) return 'NO_AGENT_TAB';
        tabEl.click();
        return 'ok';
      })()`);
      await sleep(500);                    // popover 渲染
      const pick = await js(wc, `(() => {
        const items = document.querySelectorAll('.status-panel-agent-item');
        const done = Array.from(items).find((e) => e.className.indexOf('status-completed') >= 0) || items[0];
        if (!done) return 'NO_AGENT_ITEM(count=' + items.length + ')';
        const desc = done.querySelector('.status-panel-agent-desc');
        done.click();
        return 'ok:' + ((desc && desc.textContent) || '');
      })()`);
      await sleep(1700);                   // subagentMessages mock 200ms + 转录渲染
      console.log('  [subagent] sess=' + sess + ' tab=' + tab + ' pick=' + pick);
    },
    assert: (wc) => js(wc, `(() => {
      const dlg = document.querySelector('.subagent-detail-dialog');
      if (!dlg) return 'ASSERT_FAIL: no .subagent-detail-dialog';
      const title = (dlg.querySelector('.subagent-detail-header__title') || {}).textContent || '';
      const body = dlg.querySelector('.subagent-detail-msg-body');
      const bodyText = body ? body.textContent.replace(/\\s+/g, ' ').trim() : '';
      return '子代理详情: ' + title.trim().slice(0, 24) + ' | ' + bodyText.slice(0, 30);
    })()`),
  }));

  console.log('\n[shot-b] 结果汇总:');
  for (const r of results) console.log(`  ${r.name} | proof=${r.proof.slice(0, 90)}`);
  const empty = results.filter((r) => !r.proof || r.proof.startsWith('ASSERT_FAIL'));
  if (empty.length) console.log(`[shot-b] 警告: ${empty.length} 个断言失败`);
  app.quit();
}).catch((e) => { console.error(e); app.exit(1); });
