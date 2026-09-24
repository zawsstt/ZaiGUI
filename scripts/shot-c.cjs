// ZaiGUI 截图 C 组：交互弹窗（后台任务 / 计划审批 / 权限审批）+ 设置 browser tab
// 机制：Electron 离屏 + capture-lib（每 shot 全新窗口 + 唯一 query 保证 hash 路由生效），
// DOM 驱动全部用组件源码里的稳定 class（不猜选择器）：
//   - 后台任务入口：ChatHeader 的 BackgroundTasksHeaderButton（.header-right 内唯一 .codicon-stack）
//   - 计划审批：dev mock 魔法指令——InputBox 输入 "#plan" 发送（bridge.ts mockRespond），
//     走真实懒建会话链路（sendMessage → createSession → 自动补发 → mock 推 exitPlanApproval）
//   - 权限审批：window.zcodeBridge.onMessage 注入 permissionRequest（生产 Java 推送同一入口；
//     dev mock 未内置该 op 的魔法指令，见 scripts 注释）
//   - 设置 browser：#browser hash 不在 App.tsx settingsHashes 白名单 → 落 chat 视图后点
//     设置齿轮，SettingsView 挂载时读 hash 直达 browser tab；browserConfig 响应 mock 缺失，
//     同样经 onMessage 注入（生产同通道），控制卡展示"已启用"
const { app } = require('electron');
const { capture, js, sleep } = require('./capture-lib.cjs');

// capture-lib 每 shot 销毁旧窗再开新窗：Windows 上 Electron 默认"全部窗口关闭即退出"，
// 两个 shot 之间会触发 window-all-closed → app 退出（第二个窗口 loadURL ERR_FAILED 后
// 进程消失）。挂空 handler 阻止默认退出，由脚本末尾 app.quit() 收尾。
app.on('window-all-closed', () => {});

/** 点 .header-right 里含指定 codicon 的 icon-button（ChatHeader 稳定结构）*/
const clickHeaderIcon = (icon) => `(() => {
  const btns = [...document.querySelectorAll('.header-right .icon-button')];
  const hit = btns.find((b) => b.querySelector('.${icon}'));
  if (!hit) return 'MISS:' + icons().join(',');
  hit.click();
  function icons() { return btns.map((b) => b.querySelector('[class*=codicon-]')?.className || '?'); }
  return 'OK';
})()`;

app.whenReady().then(async () => {
  const results = [];

  // ---------- 1. 设置 browser tab ----------
  results.push(await capture(app, {
    name: 'zaigui-settings-browser.png',
    hash: '#browser',
    waitMs: 2000,
    setup: async (wc) => {
      // #browser 不在 App settingsHashes 白名单 → 初始 chat 视图；点设置齿轮进设置，
      // SettingsView 挂载时读 location.hash('#browser') 直达 browser 页签
      let r = await js(wc, clickHeaderIcon('codicon-settings-gear'));
      console.log('  [settings-browser] gear:', r);
      await sleep(700);
      // 兜底：hash 直达未命中时点侧栏 globe 导航项
      r = await js(wc, `(() => {
        if (document.querySelector('.browser-settings')) return 'HASH-OK';
        const nav = [...document.querySelectorAll('.settings-view__nav-item')]
          .find((b) => b.querySelector('.codicon-globe'));
        if (nav) { nav.click(); return 'NAV-FALLBACK'; }
        return 'MISS';
      })()`);
      console.log('  [settings-browser] tab:', r);
      await sleep(500);
      // mock 缺 browserConfig op：经生产同通道 onMessage 注入响应（控制卡"已启用"，
      // 否则永显"加载中…"）。挂载时 loadBrowserConfig 的 mock error 不影响该 state
      await js(wc, `window.zcodeBridge.onMessage(${JSON.stringify({
        op: 'browserConfig', browserControlEnabled: true, pluginInstalled: true,
      })}); 'injected'`);
      await sleep(500);
    },
    assert: async (wc) => js(wc, `(() => {
      const titles = [...document.querySelectorAll('.browser-settings__section-title')].map((e) => e.textContent.trim());
      const card = document.querySelector('.browser-settings__action-name');
      const state = document.querySelector('.browser-settings__state');
      return titles.join('/') + ' | ' + (card ? card.textContent.trim() : '?') + '·' + (state ? state.textContent.trim() : '?');
    })()`),
  }));

  // ---------- 2. 后台任务面板 ----------
  results.push(await capture(app, {
    name: 'zaigui-bgtasks.png',
    hash: '',
    waitMs: 2000,
    setup: async (wc) => {
      // ChatHeader 入口：BackgroundTasksHeaderButton（.codicon-stack，DwfRuns 用 repo-forked 不冲突）
      const r = await js(wc, clickHeaderIcon('codicon-stack'));
      console.log('  [bgtasks] entry:', r);
      await sleep(1300); // 面板打开即拉 backgroundTasksSnapshot，mock 200ms 响应 + 渲染
    },
    assert: async (wc) => js(wc, `(() => {
      const title = document.querySelector('.bgt-panel__title');
      const rows = [...document.querySelectorAll('.bgt-row')];
      const first = rows[0]?.querySelector('.bgt-row__title');
      const groups = [...document.querySelectorAll('.bgt-panel__group')].map((e) => e.textContent.trim());
      return (title ? title.textContent.trim() : '?') + ' | ' + rows.length + '条 | ' +
        (first ? first.textContent.trim() : '?') + ' | ' + groups.join(',');
    })()`),
  }));

  // ---------- 3. 计划审批弹窗（#plan 魔法指令，真实发送链路）----------
  results.push(await capture(app, {
    name: 'zaigui-plan-approval.png',
    hash: '',
    waitMs: 3000, // 等 init（canSend 需 currentModel 就位）
    setup: async (wc) => {
      // contentEditable 输入（.input-editable，InputBox 源码 class）：execCommand 触发
      // 原生 input 事件 → React onInput；随后 Escape 关掉 "#会话引用"下拉（matchSessionRefTrigger
      // 会被行首 # 触发），再 Enter 走 useKeyboard IME 安全发送
      const pre = await js(wc, `(() => ({
        input: !!document.querySelector('.input-editable'),
        model: (document.querySelector('.button-area-left .selector-button') || {}).textContent || '',
      }))()`);
      console.log('  [plan] pre:', JSON.stringify(pre));
      let r = await js(wc, `(() => {
        const el = document.querySelector('.input-editable');
        if (!el) return 'MISS-INPUT';
        el.focus();
        document.execCommand('insertText', false, '#plan');
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        return 'TYPED:' + (el.textContent || '');
      })()`);
      console.log('  [plan] typed:', r);
      await sleep(250);
      // 链路：sendMessage 懒建会话 → mock createSession(200ms) → 自动补发 send '#plan'
      // → mock 300ms 后推 exitPlanApproval。轮询 5s，未出现则诊断 + 重试一次 Enter
      const state = () => js(wc, `(() => ({
        plan: !!document.querySelector('.plan-approval-dialog'),
        inputText: (document.querySelector('.input-editable') || {}).textContent || '',
        stop: !!document.querySelector('.button-area .codicon-debug-stop'),
        title: (document.querySelector('.session-title') || {}).textContent || '',
      }))()`);
      for (let i = 0; i < 10 && !(await state()).plan; i++) await sleep(500);
      let st = await state();
      if (!st.plan) {
        console.log('  [plan] retry enter, state:', JSON.stringify(st));
        await js(wc, `(() => {
          const el = document.querySelector('.input-editable');
          el.focus();
          el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
          return 'ENTER2';
        })()`);
        for (let i = 0; i < 8 && !(await state()).plan; i++) await sleep(500);
        st = await state();
      }
      // 兜底：真实链路仍未出弹窗时，经生产 Java→JS 同通道（window.zcodeBridge.onMessage，
      // mock '#plan' 分支的同一 payload）注入 exitPlanApproval——弹窗渲染路径与真实完全一致
      if (!st.plan) {
        console.log('  [plan] fallback inject, state:', JSON.stringify(st));
        await js(wc, `window.zcodeBridge.onMessage(${JSON.stringify({
          op: 'exitPlanApproval',
          requestId: `mock_plan_${Date.now()}`,
          plan: '## 实施计划（mock）\n\n1. 第一步：读取配置文件\n2. 第二步：修改 provider 节点\n3. 第三步：验证并提交',
        })}); 'injected'`);
        for (let i = 0; i < 6 && !(await state()).plan; i++) await sleep(500);
      }
      console.log('  [plan] final:', JSON.stringify(await state()));
      await sleep(400);
    },
    assert: async (wc) => js(wc, `(() => {
      const title = document.querySelector('.plan-approval-dialog__title');
      const badge = document.querySelector('.plan-approval-dialog__badge');
      const body = document.querySelector('.plan-approval-dialog__summary');
      const approve = document.querySelector('.plan-approval-dialog__btn--approve');
      return (title ? title.textContent.trim() : '?') + ' | ' + (badge ? badge.textContent.trim() : '?') +
        ' | ' + (body ? (body.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 40) : '?') +
        ' | ' + (approve ? approve.textContent.trim() : '?');
    })()`),
  }));

  // ---------- 4. 权限审批弹窗（permissionRequest，0.4.0 scope 三档）----------
  results.push(await capture(app, {
    name: 'zaigui-permission.png',
    hash: '',
    waitMs: 2200,
    setup: async (wc) => {
      // 生产链路同入口：Java executeJavaScript 调 window.zcodeBridge.onMessage 推
      // permissionRequest（PermissionApprovalDialog.tsx 头注释）。dev mock 无该 op 魔法
      // 指令，按 handleResponse case 'permissionRequest' 的消息形状注入（含 allow/deny
      // 选项 → 渲染 scope 三档 + 拒绝理由输入）
      const r = await js(wc, `window.zcodeBridge.onMessage(${JSON.stringify({
        op: 'permissionRequest',
        requestId: 'shot_c_perm_1',
        toolName: 'Write',
        reason: 'Tool has side effects and requires approval',
        riskLevel: 'high',
        options: [
          { optionId: 'allow_once', kind: 'allow_once', name: 'Allow once', description: 'Allow once' },
          { optionId: 'deny', kind: 'deny', name: 'Deny', description: 'Deny' },
        ],
        input: { file_path: 'src/demo/ConfigPanel.tsx', content: 'export const MODE = "demo"' },
      })}); 'injected'`);
      console.log('  [perm] inject:', r);
      await sleep(900);
    },
    assert: async (wc) => js(wc, `(() => {
      const title = document.querySelector('.perm-dialog__title');
      const tool = document.querySelector('.perm-dialog__tool');
      const scopes = [...document.querySelectorAll('.perm-dialog__scope-opt')].map((e) => e.textContent.trim());
      const deny = document.querySelector('.perm-dialog__deny-input');
      return (title ? title.textContent.trim() : '?') + ' | ' + (tool ? tool.textContent.trim() : '?') +
        ' | scope=' + scopes.join('/') + ' | denyInput=' + (deny ? 'yes' : 'no');
    })()`),
  }));

  console.log('---- C 组汇总 ----');
  for (const r of results) console.log(`${r.name} | proof=${r.proof}`);
  app.quit();
}).catch((e) => { console.error(e); app.exit(1); });
