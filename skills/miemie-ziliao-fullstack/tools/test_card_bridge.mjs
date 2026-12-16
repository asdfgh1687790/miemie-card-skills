// 隔离浏览器 + 本机中性假模型；不连接用户当前工程，不调用外部AI。
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import net from 'node:net';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { main, validateBundle, CDP } from './制卡台桥接.mjs';
const args = Object.fromEntries(process.argv.slice(2).reduce((rows, value, i, all) => i % 2 ? rows : [...rows, [value, all[i + 1]]], []));
assert(args['--html'] && args['--output'], '--html <实际HTML副本> --output <新目录>');
const out = path.resolve(args['--output']);
await fs.mkdir(out);
const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'miemie-bridge-neutral-'));
const html = await fs.readFile(args['--html']);
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const calls = [];
let failSetting = false;
const character = `<测试人物character>\n名字:测试人物\n性别:男\n印象:成年记录员\n发色:黑\n发型:短发\n瞳色:黑\n身材:普通体格\n胸部:普通体格\n上衣:工作服\n下装:长裤\n配饰:记录簿\n鞋子:布鞋\n性格特征:谨慎\n行为与表达特征:\n- 先核对记录再回应。\n心理模型:\n- Trauma:没有明确创伤记载。\n- Defense:核对记录。\n- Trigger:记录矛盾时暂停判断。\n- Need:完成准确的记录。\n对话范例:\n这是待复核的原创示例。\n</测试人物character>`;
const outputs = {
  role: character,
  setting: '<设定_测试制度>\n## 定义\n- 需先登记后领用。\n</设定_测试制度>',
  place: '<地点:测试资料室>\n## 测试资料室\n- 有一张固定木桌。\n</地点:测试资料室>',
  worldrule: '<核心规则:综合>\n## 年代\n- 中性测试世界。\n## 词汇替换表\n' + Array.from({ length: 8 }, (_, i) => '- 测试词' + i + ' -> 记录词' + i).join('\n') + '\n</核心规则:综合>',
  plot: '<world_timeline>\n-事件A: 登记 (2001年1月1日): 测试人物完成登记。\n-事件B: 沙盒模式 (2001年1月2日起 - ∞)\n</world_timeline>',
  status: '{{setvar::status_format::<status_format>不要输出 CSS/HTML 样式。请严格按照以下 XML 格式输出：\n<status>\n📍 当前位置：【测试资料室】<!-- 规则:按实际地点更新 -->\n</status>\n</status_format>}}',
  topics: '<easter_eggs>\n## 使用规则\n- 玩家不接则沉底。\n## 话题池\n- [来源:自创] 话题:档案排列 触发:整理记录时｜呈现:讨论顺序｜延伸:询问采用哪种顺序\n</easter_eggs>',
  opening: '<opening>\n说明：中性夹具开场。\n时间锚点：2001年1月2日。\n输入[随机开始]开始故事。\n</opening>'
};
const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(html); }
  if (req.method === 'POST' && req.url === '/v1/chat/completions') {
    let raw = ''; for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    const user = body.messages.filter(m => m.role === 'user').map(m => m.content).join('\n');
    const key = Object.keys(outputs).find(k => user.includes('【本件】fixture-' + k + '\n'));
    calls.push({ key, fullDependency: !['opening', 'topics'].includes(key) || user.includes('先核对记录再回应'), hasMaterialTail: !['role'].includes(key) || user.includes('SOURCE_TAIL_END') });
    const text = failSetting && key === 'setting' ? '故意不合格式的中性失败夹具' : outputs[key] || '未匹配夹具';
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ choices: [{ message: { content: text } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }));
  }
  res.writeHead(404); res.end();
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const portReservation = net.createServer();
await new Promise(resolve => portReservation.listen(0, '127.0.0.1', resolve));
const cdpPort = portReservation.address().port;
await new Promise(resolve => portReservation.close(resolve));
let browser;
const report = { fixtureOnly: true, liveUserProjectTouched: false, externalModelCalls: 0, checks: [], htmlSha256: hash(html) };
const pass = text => { report.checks.push(text); console.log('PASS ' + text); };
try {
  const child = spawn(args['--browser'] || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', '--no-first-run', '--disable-gpu', '--user-data-dir=' + path.join(scratch, 'browser-profile'), '--remote-debugging-port=' + cdpPort, '--remote-debugging-address=127.0.0.1', '--window-size=1360,900', origin], { stdio: 'ignore' });
  let client;
  for (let attempt = 0; attempt < 100; attempt++) {
    try { client = await CDP.connect('http://127.0.0.1:' + cdpPort); break; }
    catch { await new Promise(resolve => setTimeout(resolve, 100)); }
  }
  assert(client, 'Isolated browser CDP starts');
  browser = { close: async () => { try { await client.send('Browser.close', {}, 3000); } catch {} client.close(); if (!child.killed) child.kill(); } };
  const page = {
    evaluate: (fn, value) => client.evaluate('(' + fn.toString() + ')(' + (value === undefined ? '' : JSON.stringify(value)) + ')', 60000),
    screenshot: async ({ path: target }) => { const shot = await client.send('Page.captureScreenshot', { format: 'png' }); await fs.writeFile(target, Buffer.from(shot.data, 'base64')); }
  };
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await page.evaluate(() => typeof S === 'object' && typeof startQueue === 'function' && !projectBusy)) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  await page.evaluate(origin => {
    cfg.base = origin + '/v1'; cfg.model = 'local-fixture'; cfg.stream = false; cfg.key = 'fixture-secret-do-not-export';
    S.card = blankCard('原有中性工程', '原有中性工程');
    S.art = new Uint8Array([1, 2, 3, 255]);
    S.opt.order = false;
    syncProjectInputs(); onCardChanged();
  }, origin);
  const sourceFiles = [];
  const jobs = [];
  for (const [index, key] of Object.keys(outputs).entries()) {
    const text = key === 'role' ? '中性来源事实。'.repeat(400) + 'SOURCE_TAIL_END' : '中性来源事实:' + key;
    const file = path.join(scratch, key + '.md');
    const meta = path.join(scratch, key + '.meta.json');
    const table = { role: 'rolePack', setting: 'settingPack', place: 'placePack', worldrule: 'worldrulePack', plot: 'plotPack' };
    if (table[key]) {
      await fs.writeFile(file, text);
      await fs.writeFile(meta, JSON.stringify({ part_id: key, template_id: table[key], status: 'accepted', qc: { format: 'passed', facts: 'passed', coverage: 'complete' }, scope: { work: '中性夹具', version: '测试版', time_anchor: '测试阶段' } }));
      sourceFiles.push({ part_id: key, file, meta, sha256: hash(await fs.readFile(file)), meta_sha256: hash(await fs.readFile(meta)) });
    }
    const kinds = { role: ['charV2', 'chara', 'other', 1], setting: ['setting', 'setting', 'setting', 1], place: ['place', 'place', 'place', 1], worldrule: ['worldrule', 'worldrule', 'rule', 1], plot: ['tlNovel', 'timeline', 'output', 2], status: ['status', 'status', 'output', 2], topics: ['topics', 'topics', 'rule', 3], opening: ['opening', 'opening', 'output', 3] };
    const [tplId, kind, seg, wave] = kinds[key];
    jobs.push({ id: table[key] ? key : 'auto-' + key, tplId, kind, seg, wave, name: 'fixture-' + key, material: text, dependsOn: wave > 1 ? jobs.filter(j => j.wave < wave).map(j => j.id) : [], params: { userRole: 'self', settingOne: true }, sourceIds: table[key] ? [key] : [] });
  }
  const bundle = { schema: 'miemie-ziliao-bridge/1', scope: { work: '中性夹具', version: '测试版', time_anchor: '测试阶段' }, cardName: '外接中性测试卡', sources: sourceFiles, jobs };
  const bundleFile = path.join(scratch, 'bundle.json');
  await fs.writeFile(bundleFile, JSON.stringify(bundle));
  const endpoint = 'http://127.0.0.1:' + cdpPort;
  const invoke = extra => main(['--endpoint', endpoint, ...extra]);
  const probe = await invoke(['--probe']);
  assert(probe.ready && probe.apiReady && !probe.busy); pass('只读探测实际制卡台页面');
  const tampered = structuredClone(bundle); tampered.jobs[0].material = '未经来源支持的改写';
  await assert.rejects(() => validateBundle(tampered), /来源全文不一致/); pass('拒绝任务包材料篡改');
  const result = await invoke(['--run', '--bundle', bundleFile, '--out-dir', path.join(out, 'successful')]);
  assert.equal(result.phase, 'generated_draft');
  assert.equal(result.results.length, 8);
  assert(result.results.every(r => r.status === 'success'));
  assert(calls.every(c => c.fullDependency && c.hasMaterialTail));
  pass('八类原生任务经真实本地HTTP请求/格式检查/回填完成');
  pass('长资料尾部和完整依赖进入实际请求，未走200字摘要');
  const card = JSON.parse(await fs.readFile(path.join(out, 'successful', '角色卡.json'), 'utf8'));
  assert(card.data.first_mes.includes('<opening>'));
  assert(card.data.character_book.entries.some(e => e.content?.includes('<测试人物character>')));
  const backup = JSON.parse(await fs.readFile(path.join(out, 'successful', '原工程备份.json'), 'utf8'));
  assert.equal(backup.schema, 'miemie-project-snapshot/1');
  assert.equal(backup.state.art.encoding, 'base64');
  assert(!JSON.stringify(backup).includes('fixture-secret-do-not-export'));
  pass('旧工程与图像编码备份不含接口密钥');
  const png = await fs.readFile(path.join(out, 'successful', '角色卡.png'));
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert(result.pngReadback); pass('实际导出角色卡JSON/世界书/PNG并通过PNG原生回读');
  await page.screenshot({ path: path.join(out, '隔离制卡台验收.png'), fullPage: false });
  const restored = await invoke(['--restore', path.join(out, 'successful', '原工程备份.json'), '--out-dir', path.join(out, 'restored')]);
  assert(restored.restored);
  assert.deepEqual(await page.evaluate(() => ({ name: S.card.data.name, art: Array.from(S.art), order: S.opt.order })), { name: '原有中性工程', art: [1, 2, 3, 255], order: false });
  pass('外部备份真实恢复原工程、图像字节和选项，队列暂停');
  failSetting = true;
  const failedBundle = structuredClone(bundle);
  failedBundle.jobs = [jobs.find(j => j.id === 'setting'), { ...jobs.find(j => j.id === 'auto-opening'), dependsOn: ['setting'] }];
  const failedPath = path.join(scratch, 'failure.json');
  await fs.writeFile(failedPath, JSON.stringify(failedBundle));
  await invoke(['--prepare', '--bundle', failedPath, '--out-dir', path.join(out, 'prepared')]);
  await assert.rejects(() => page.evaluate(() => startQueue()), /外接工具/);
  const countBefore = calls.length;
  const failed = await invoke(['--run-prepared', '--out-dir', path.join(out, 'failed')]);
  assert.equal(failed.phase, 'needs_review');
  assert.equal(calls.length - countBefore, 2); // 原生格式失败只重试一次，依赖不发请求。
  assert(failed.results.every(r => r.status !== 'success'));
  pass('准备后继续执行；阻止原生队列绕过，失败仅重试一次且阻断依赖');
  const before = await page.evaluate(() => JSON.stringify(miemieProjectState()));
  await fs.appendFile(sourceFiles[0].file, '过期变更');
  await assert.rejects(() => invoke(['--run', '--bundle', bundleFile, '--out-dir', path.join(out, 'must-not-create')]), /已过期/);
  assert.equal(await page.evaluate(() => JSON.stringify(miemieProjectState())), before);
  pass('过期输入在写入工程前被拒绝');
  report.localFixtureRequests = calls.length;
  report.ok = true;
} catch (error) {
  report.ok = false; report.error = String(error.stack || error); process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
  await fs.writeFile(path.join(out, '自动制卡集成报告.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}
