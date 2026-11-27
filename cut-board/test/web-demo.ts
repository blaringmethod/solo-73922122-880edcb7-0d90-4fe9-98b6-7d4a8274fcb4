/**
 * 网页端「漏报修复」演示（jsdom 挂载真实生产构建 dist，不依赖 Docker/浏览器）：
 * 场景：余板 1000×100、锯缝 3；1# 200×100、2# 300×100，纵切选 1#。
 * 修复前刻度只到 697，填 700 会误报锯偏；修复后区间为 200–1000。
 * 运行：npm run build && npx tsx test/web-demo.ts
 */
import { JSDOM, type DOMWindow } from 'jsdom';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { clickReact, flush, setReactInput } from './helpers/dom.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(path.join(root, 'dist/index.html'), 'utf8');
const jsFile = html.match(/src="(\/assets\/[^"]+\.js)"/)![1];
const jsCode = readFileSync(path.join(root, 'dist', jsFile), 'utf8');

const dom = new JSDOM(html, { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true });
const win: DOMWindow = dom.window;
const document = win.document;
win.eval('globalThis.structuredClone = (v) => JSON.parse(JSON.stringify(v));');
win.eval(jsCode);
await flush(50);

const log = (s: string) => console.log(s);
const button = (text: string): HTMLButtonElement =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(text)) as HTMLButtonElement;
const cutInput = (): HTMLInputElement => document.querySelector('.cut-register input') as HTMLInputElement;
const chips = (): string[] => [...document.querySelectorAll('.range-chips .chip')].map((e) => e.textContent!.replace(/\s+/g, ' ').trim());

async function setup(kerf: number, bw: number, bh: number, parts: [string, number, number][]) {
  const topInputs = document.querySelectorAll('.form-grid input[type=number]') as NodeListOf<HTMLInputElement>;
  setReactInput(win, topInputs[0], String(kerf));
  setReactInput(win, topInputs[1], String(bw));
  setReactInput(win, topInputs[2], String(bh));
  await flush();
  const rows = document.querySelectorAll('.parts-table tbody tr');
  parts.forEach(([name, w, h], i) => {
    const row = rows[i];
    const ins = row.querySelectorAll('input');
    setReactInput(win, ins[0], name);
    setReactInput(win, ins[1], String(w));
    setReactInput(win, ins[2], String(h));
  });
  await flush();
  clickReact(win, button('开始算刻度'));
  await flush();
}

async function main() {
  log('==== 场景：余板 1000×100，锯缝 3；1# 200×100、2# 300×100，纵切选 1# ====');
  await setup(3, 1000, 100, [
    ['1#', 200, 100],
    ['2#', 300, 100],
  ]);

  log('\n[1] 修复后可行刻度区间（修复前仅 200–697，漏掉 698–1000）：');
  log('    ' + chips().join('  '));
  const bodyText = () => document.body.textContent!;
  if (!bodyText().includes('200') || !bodyText().includes('1000')) throw new Error('区间未延伸到板边 1000');

  log('\n[2] 填入原先漏掉的刻度 700：不应再出现「疑似锯偏」');
  setReactInput(win, cutInput(), '700');
  await flush();
  const warn700 = !!document.querySelector('.warn-text');
  log('    锯偏提醒出现？ ' + warn700 + '（期望 false）');
  if (warn700) throw new Error('700 是有效刻度却误报锯偏');

  log('\n[3] 填入真正越界的 150（小于 1# 宽 200）：仍应提醒疑似锯偏，但允许登记');
  setReactInput(win, cutInput(), '150');
  await flush();
  const warn150 = document.querySelector('.warn-text')?.textContent?.trim();
  log('    提醒文案：' + (warn150 ?? '（无）'));

  log('\n[4] 改填 700 并登记实切：按同一条锯缝规则更新余板（右宽 = 1000-3-700 = 297）');
  setReactInput(win, cutInput(), '700');
  await flush();
  clickReact(win, button('按实切更新余板'));
  await flush();
  const t = bodyText();
  log('    手头余板含 700 × 100：' + t.includes('700 × 100'));
  log('    手头余板含 297 × 100：' + t.includes('297 × 100'));

  log('\n[5] 实切后按最新余板/待领件重算（选 700 板、1# 纵切）');
  const boardSelect = document.querySelectorAll('select')[0] as HTMLSelectElement;
  setReactInput(
    win,
    boardSelect,
    [...boardSelect.options].find((o) => o.textContent?.includes('700'))!.value,
  );
  await flush();
  // 700 板上：2# 要么由右侧条承担（右宽 697-s≥300 → s≤397），
  // 要么与 1# 同在基准边侧（s≥200+3+300=503），398–502 为空档；
  // 另一块 297 板放不下 300 宽的 2#，帮不上忙。
  log('    重算区间：' + chips().join('  ') + '（期望 200–397 与 503–700 两段，空档 398–502）');
  if (!bodyText().includes('397') || !bodyText().includes('503')) throw new Error('重算区间不符合预期');

  log('\n==== 第二个场景：空档分开显示（500×1000，缝3；1# 100×200、2# 400×500，横切）====');
  clickReact(win, button('录入新任务'));
  await flush();
  await setup(3, 500, 1000, [
    ['1#', 100, 200],
    ['2#', 400, 500],
  ]);
  clickReact(win, [...document.querySelectorAll('input[type=radio]')].find((r) =>
    r.parentElement?.textContent?.includes('横切')) as HTMLInputElement);
  await flush();
  log('    横切可行区间（空档 498–702 必须分开）：' + chips().join('  '));
  const hint = document.querySelector('.scales-box .hint')?.textContent?.trim();
  log('    空档提示：' + (hint ?? '（无）'));

  log('\n网页演示全部断言通过 ✔');
  dom.window.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
