// 从 zaigui-z-3d.svg 生成 README 用 PNG（Edge headless 透明渲染）
// 用法：node logo/gen-logo-png.cjs
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const dir = __dirname.replace(/\\/g, '/');
const svg = fs.readFileSync(path.join(__dirname, 'zaigui-z-3d.svg'), 'utf8');
fs.mkdirSync(path.join(__dirname, '.tmp', 'profile'), { recursive: true });

const sizes = [240, 640];
for (const s of sizes) {
  // 透明底：去掉黑方底矩形（只渲染 Z 本体）？——README 用的品牌图保留黑底更醒目，这里保留整图
  const sized = svg.replace('<svg ', `<svg width="${s}" height="${s}" `);
  const html = path.join(__dirname, '.tmp', `logo${s}.html`);
  fs.writeFileSync(html, `<!doctype html><body style="margin:0;padding:0">${sized}</body>`);
  const out = s === 240 ? path.join(__dirname, 'zaigui-logo.png') : path.join(__dirname, 'zaigui-logo-640.png');
  try {
    execFileSync(edge, [
      '--headless', '--disable-gpu', '--hide-scrollbars',
      '--default-background-color=00000000',
      `--user-data-dir=${dir}/.tmp/profile`,
      `--screenshot=${out}`,
      `--window-size=${s},${s}`,
      'file:///' + dir + '/.tmp/' + path.basename(html),
    ], { stdio: 'pipe', timeout: 30000 });
    console.log('OK', path.basename(out));
  } catch (e) {
    console.log('FAIL', path.basename(out), String(e.message).slice(0, 120));
  }
}
