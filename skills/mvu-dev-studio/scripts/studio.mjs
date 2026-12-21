import http from 'node:http';
import path from 'node:path';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  PRESET_BLUEPRINTS,
  generateAllArtifacts,
  normalizeBlueprint,
} from './lib/mvu-generator.mjs';
import { auditOutputFormat, auditUpdateBlock, auditZodCode, diagnoseSymptoms } from './lib/mvu-doctor.mjs';
import { injectMvuDockButton, removeMvuDockButton } from './lib/cdp-dock.mjs';
import { analyzeImportedCard, compileMvuIntoCard, decodeCardBuffer } from './lib/card-codec.mjs';

const ASSETS_DIR = fileURLToPath(new URL('../assets/studio/', import.meta.url));
const LIB_DIR = fileURLToPath(new URL('./lib/', import.meta.url));
const BODY_LIMIT = 36 * 1024 * 1024; // 36 MB for base64 PNG uploads
const MAX_CARD_BYTES = 25 * 1024 * 1024;
const BLUEPRINT_FILE_RE = /^[A-Za-z0-9._\-\u4e00-\u9fa5]{1,120}\.json$/;

const STATIC_ROUTES = new Map([
  ['/', [ASSETS_DIR, 'index.html', 'text/html; charset=utf-8']],
  ['/style.css', [ASSETS_DIR, 'style.css', 'text/css; charset=utf-8']],
  ['/app.js', [ASSETS_DIR, 'app.js', 'text/javascript; charset=utf-8']],
  ['/canvas-designer.js', [ASSETS_DIR, 'canvas-designer.js', 'text/javascript; charset=utf-8']],
  ['/lib/mvu-generator.mjs', [LIB_DIR, 'mvu-generator.mjs', 'text/javascript; charset=utf-8']],
  ['/lib/mvu-doctor.mjs', [LIB_DIR, 'mvu-doctor.mjs', 'text/javascript; charset=utf-8']],
  ['/lib/custom-panel.mjs', [LIB_DIR, 'custom-panel.mjs', 'text/javascript; charset=utf-8']],
]);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}

function securityHeaders(res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob: https: http:; font-src 'self'; base-uri 'none'; form-action 'self'; object-src 'none'",
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

function validateOrigin(req, port, allowDesktopCors = false) {
  const host = req.headers.host;
  const allowedHosts = [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`];
  if (req.headersDistinct.host?.length !== 1 || !allowedHosts.includes(host)) {
    throw new HttpError(403, '请求地址不被允许');
  }
  if (req.headers.origin !== undefined) {
    const o = req.headers.origin;
    const isDesktopOrigin =
      allowDesktopCors && (o === 'null' || o.startsWith('file://') || o.startsWith('http://127.0.0.1') || o.startsWith('http://localhost'));
    if (req.headersDistinct.origin?.length !== 1 || (o !== `http://${host}` && !isDesktopOrigin)) {
      throw new HttpError(403, '请求来源不被允许');
    }
  }
}

function authorize(req, token) {
  const received = req.headers['x-studio-token'];
  if (typeof received !== 'string' || req.headersDistinct['x-studio-token']?.length !== 1) {
    throw new HttpError(401, '工坊安全令牌无效或缺失');
  }
  const a = Buffer.from(received);
  const b = Buffer.from(token);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new HttpError(401, '工坊安全令牌无效或缺失');
  }
}

async function readJsonBody(req) {
  const raw = await new Promise((resolve, reject) => {
    let size = 0;
    let failed = false;
    const chunks = [];
    req.on('data', (chunk) => {
      if (failed) return;
      size += chunk.length;
      if (size > BODY_LIMIT) {
        failed = true;
        chunks.length = 0;
        reject(new HttpError(413, '请求体过大（上限 36MB）'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!failed) resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', () => reject(new HttpError(400, '读取请求失败')));
    req.on('aborted', () => reject(new HttpError(400, '请求已中断')));
  });
  try {
    return JSON.parse(raw || '{}');
  } catch {
    throw new HttpError(400, 'JSON 格式无效');
  }
}

function safeSlug(name) {
  const cleaned = String(name || 'mvu-card')
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return cleaned || 'mvu-card';
}

function timestampSlug() {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

function buildInstallReadme(artifacts, exportDir) {
  const bp = artifacts.blueprint;
  const cdnLabel = bp.meta.cdn === 'fastly' ? 'fastly（防抽风备用）' : 'testingcf（默认主力）';
  return `# ${bp.meta.projectName} — MVU 组件安装清单

> 由「MVU 积木开发工坊 (mvu-dev-studio)」自动生成
> 导出目录：\`${exportDir}\`

## 安装顺序（按 1 → 5 贴进酒馆即可）

1. **酒馆助手 → 角色脚本（建 2 个脚本并全部勾选启用）**
   - 脚本 1（MVU 框架）：粘贴 \`01_mvu_loader.js\`（当前 CDN：${cdnLabel}）
   - 脚本 2（Zod 校验网关）：粘贴 \`02_zod_schema.js\`
2. **角色绑定世界书（按 \`03_worldbook_entries.json\` 建 5 个条目）**
   - \`[initvar]变量初始化勿开\`：**务必保持关闭**！
   - \`变量列表\`：常驻开启，\`@D 0\`
   - \`[mvu_update]变量更新规则\`：常驻开启，\`@D 0\`
   - \`[mvu_update]变量输出格式\`：常驻开启，\`@D 0\`（已自带 \`valid_paths\` 与改造后 \`<Analysis>\`）
   - \`[mvu_update]变量输出格式强调\`：${bp.meta.updateMode === 'inline_ai' ? '**当前为随 AI 模式，请开启**' : '**当前为额外模型解析模式，请保持关闭**'}
3. **角色局部正则（按 \`04_regex_scripts.json\` 导入或手动新建 4+1 条）**
   - \`[不发送]去除变量更新\`：作用范围 AI 输出；表层替换勾选 **${bp.meta.hideUpdateBlockInDisplay ? '仅影响显示 + 仅影响后端提示词' : '仅影响后端提示词（保留折叠块便于调试）'}**
   - \`[不发送]界面占位符\`：仅影响后端提示词 + 在编辑时运行；最大深度建议 **${bp.meta.placeholderMaxDepth || '2~3'}**
   - \`[美化]变量更新中\` & \`[美化]完整变量更新\`：仅影响显示
   - \`MVU状态栏\`：仅影响显示（内容已内置 \`05_status_bar.html\` 且包好 \`\`\`html\`\`\`）
4. **MVU 插件推荐配置**
   - 更新方式：推荐「额外模型解析」
   - 最大回复 token：**务必调到 10000+（推荐 65535）**，防止截断 \`</JSONPatch>\`
   - 若模型只回“喵，收到了喵”，破限方案切到「当前预设破限」
5. **（可选）进阶脚本**
   - 详见 \`06_advanced_scripts.js\`（含开局前端写回后端、预审核队列前端提交、JS 全自动控世界书）。

## 首测自检 3 步
1. **新开一个聊天**，确认弹出 MVU 初始化成功提示。
2. 打开「魔棒 → 变量管理器 → 消息楼层」，确认 \`stat_data\` 里已有全部初始字段。
3. 发送一轮对话后，检查变量块是否折叠美观、变量管理器是否更新、状态栏是否同步刷新。
`;
}

async function scanLocalCards(resolvedWorkspace) {
  const candidates = [
    process.env.MIEMIE_LATEST_DIR,
    path.join(resolvedWorkspace, '最新卡_一键修理'),
    path.resolve(resolvedWorkspace, '..', '最新卡_一键修理'),
    path.join(resolvedWorkspace, 'data', 'default-user', 'characters'),
    path.resolve(resolvedWorkspace, '..', '角色卡'),
    resolvedWorkspace,
  ].filter(Boolean);
  const seenDirs = new Set();
  const found = [];

  for (const dir of candidates) {
    const abs = path.resolve(dir);
    if (seenDirs.has(abs)) continue;
    seenDirs.add(abs);
    let entries;
    try {
      entries = await readdir(abs, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      if (!ent.isFile()) continue;
      const ext = path.extname(ent.name).toLowerCase();
      if (ext !== '.png' && ext !== '.json') continue;
      // Skip obvious non-card JSONs in root directories
      if (ext === '.json' && /^(package|package-lock|tsconfig|marketplace|config|settings|card_publish_state)/i.test(ent.name)) {
        continue;
      }
      const fullPath = path.join(abs, ent.name);
      try {
        const st = await stat(fullPath);
        if (st.size < 200 || st.size > MAX_CARD_BYTES) continue;
        found.push({
          name: ent.name,
          ext: ext.slice(1),
          dir: abs,
          dirLabel: path.basename(abs),
          path: fullPath,
          size: st.size,
          mtimeMs: st.mtimeMs,
        });
      } catch {}
    }
  }
  found.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return found.slice(0, 120);
}

export function createStudioServer({ workspaceDir, port = 17961, token = randomBytes(24).toString('hex') } = {}) {
  const resolvedWorkspace = path.resolve(workspaceDir || process.cwd());
  const studioRoot = path.join(resolvedWorkspace, '.mvu-dev-studio');
  const blueprintsDir = path.join(studioRoot, 'blueprints');
  const exportsDir = path.join(studioRoot, 'exports');
  const compiledDir = path.join(studioRoot, 'compiled');
  const importedCards = new Map(); // cardId -> { decoded, summary, sourcePath }

  let actualPort = port;

  const server = http.createServer(async (req, res) => {
    securityHeaders(res);
    try {
      const url = new URL(req.url || '/', `http://127.0.0.1:${actualPort}`);

      // Public local health probe for ZCode dock button badge
      if (req.method === 'GET' && url.pathname === '/health') {
        validateOrigin(req, actualPort, true);
        const origin = req.headers.origin || '*';
        res.setHeader('Access-Control-Allow-Origin', origin);
        json(res, 200, { ok: true, name: 'mvu-dev-studio', port: actualPort });
        return;
      }

      validateOrigin(req, actualPort, false);

      // Static assets (no token required for loading HTML/CSS/JS; API calls require token)
      if (req.method === 'GET' && STATIC_ROUTES.has(url.pathname)) {
        const [dir, file, mime] = STATIC_ROUTES.get(url.pathname);
        const content = await readFile(path.join(dir, file));
        res.writeHead(200, { 'Content-Type': mime });
        res.end(content);
        return;
      }

      // All /api/* endpoints require valid X-Studio-Token
      if (url.pathname.startsWith('/api/')) {
        authorize(req, token);

        if (req.method === 'GET' && url.pathname === '/api/info') {
          json(res, 200, {
            ok: true,
            workspaceDir: resolvedWorkspace,
            blueprintsDir,
            exportsDir,
            presets: Object.entries(PRESET_BLUEPRINTS).map(([id, p]) => ({
              id,
              label: p.label,
              desc: p.desc,
            })),
          });
          return;
        }

        if (req.method === 'GET' && url.pathname === '/api/blueprints') {
          await mkdir(blueprintsDir, { recursive: true });
          const files = (await readdir(blueprintsDir))
            .filter((f) => BLUEPRINT_FILE_RE.test(f))
            .sort()
            .reverse();
          const items = [];
          for (const f of files.slice(0, 50)) {
            try {
              const data = JSON.parse(await readFile(path.join(blueprintsDir, f), 'utf8'));
              items.push({
                file: f,
                path: path.join(blueprintsDir, f),
                projectName: data?.blueprint?.meta?.projectName || data?.meta?.projectName || f,
                savedAt: data?.savedAt || '',
                blockCount: Array.isArray(data?.blueprint?.blocks || data?.blocks)
                  ? (data?.blueprint?.blocks || data?.blocks).length
                  : 0,
              });
            } catch {
              // skip unreadable file
            }
          }
          json(res, 200, { ok: true, items });
          return;
        }

        if (req.method === 'GET' && url.pathname === '/api/blueprints/load') {
          const file = url.searchParams.get('file') || '';
          if (!BLUEPRINT_FILE_RE.test(file)) {
            throw new HttpError(400, '无效的蓝图文件名');
          }
          const fullPath = path.join(blueprintsDir, file);
          const raw = JSON.parse(await readFile(fullPath, 'utf8'));
          const blueprint = normalizeBlueprint(raw.blueprint || raw);
          json(res, 200, { ok: true, file, path: fullPath, blueprint });
          return;
        }

        if (req.method === 'POST' && url.pathname === '/api/blueprints/save') {
          const body = await readJsonBody(req);
          const blueprint = normalizeBlueprint(body.blueprint || body);
          await mkdir(blueprintsDir, { recursive: true });
          const id = randomUUID().slice(0, 8);
          const fileName = `${timestampSlug()}-${safeSlug(blueprint.meta.projectName)}-${id}.json`;
          const fullPath = path.join(blueprintsDir, fileName);
          const record = {
            schemaVersion: 1,
            savedAt: new Date().toISOString(),
            status: '待执行',
            blueprint,
          };
          await writeFile(fullPath, JSON.stringify(record, null, 2), 'utf8');
          const handoffPrompt = buildHandoffPrompt(blueprint, fullPath, null);
          json(res, 200, { ok: true, file: fileName, path: fullPath, handoffPrompt });
          return;
        }

        if (req.method === 'POST' && url.pathname === '/api/export') {
          const body = await readJsonBody(req);
          const blueprint = normalizeBlueprint(body.blueprint || body);
          const artifacts = generateAllArtifacts(blueprint);
          const folderName = `${safeSlug(blueprint.meta.projectName)}-${timestampSlug()}`;
          const targetDir = path.join(exportsDir, folderName);
          await mkdir(targetDir, { recursive: true });

          const files = [
            ['blueprint.json', JSON.stringify({ schemaVersion: 1, exportedAt: new Date().toISOString(), blueprint }, null, 2)],
            ['01_mvu_loader.js', artifacts.mvuLoaderJs],
            ['02_zod_schema.js', artifacts.zodSchemaJs],
            ['03_worldbook_entries.json', JSON.stringify(artifacts.worldbookEntries, null, 2)],
            ['03a_initvar.yaml', artifacts.initvarYaml],
            ['03b_mvu_update_rules.yaml', artifacts.updateRulesEntry],
            ['03c_mvu_output_format.yaml', artifacts.outputFormatEntry],
            ['04_regex_scripts.json', JSON.stringify(artifacts.regexScripts, null, 2)],
            ['05_status_bar.html', artifacts.statusBarHtml],
            ['05b_floor_status_script.js', artifacts.floorStatusScriptJs],
            [
              '06_advanced_scripts.js',
              [
                artifacts.frontendWriteJs,
                '\n\n// ==========================================\n\n',
                artifacts.preauditFrontendJs,
                '\n\n// ==========================================\n\n',
                artifacts.advancedEjsJs,
              ].join(''),
            ],
            ['README_安装指南.md', buildInstallReadme(artifacts, targetDir)],
          ];

          for (const [name, content] of files) {
            await writeFile(path.join(targetDir, name), content, 'utf8');
          }

          const handoffPrompt = buildHandoffPrompt(blueprint, path.join(targetDir, 'blueprint.json'), targetDir);
          json(res, 200, {
            ok: true,
            exportDir: targetDir,
            files: files.map(([n]) => n),
            handoffPrompt,
          });
          return;
        }

        if (req.method === 'GET' && url.pathname === '/api/cards/local') {
          const cards = await scanLocalCards(resolvedWorkspace);
          json(res, 200, { ok: true, cards });
          return;
        }

        if (req.method === 'GET' && url.pathname === '/api/cards/cover') {
          const cardId = url.searchParams.get('cardId') || '';
          const session = cardId ? importedCards.get(cardId) : null;
          if (!session || !session.decoded?.pngBuffer) {
            throw new HttpError(404, '当前导入的角色卡没有 PNG 封面图（或尚未导入 PNG 卡）');
          }
          const dataUrl = 'data:image/png;base64,' + session.decoded.pngBuffer.toString('base64');
          json(res, 200, { ok: true, dataUrl, fileName: session.decoded.fileName });
          return;
        }

        if (req.method === 'POST' && url.pathname === '/api/cards/import-path') {
          const body = await readJsonBody(req);
          const rawPath = String(body.filePath || '').trim().replace(/^["']|["']$/g, '');
          if (!rawPath) throw new HttpError(400, '请提供角色卡文件路径');
          const ext = path.extname(rawPath).toLowerCase();
          if (ext !== '.png' && ext !== '.json') {
            throw new HttpError(400, '仅支持导入 .png 或 .json 格式的角色卡');
          }
          const absPath = path.resolve(rawPath);
          let st;
          try {
            st = await stat(absPath);
          } catch {
            throw new HttpError(404, `找不到该文件：${absPath}`);
          }
          if (!st.isFile()) throw new HttpError(400, '目标路径不是文件');
          if (st.size > MAX_CARD_BYTES) throw new HttpError(413, '角色卡文件超过 25MB 上限');

          const buf = await readFile(absPath);
          let decoded;
          try {
            decoded = decodeCardBuffer(buf, path.basename(absPath));
          } catch (err) {
            throw new HttpError(400, err.message);
          }
          const analyzed = analyzeImportedCard(decoded, absPath);
          const cardId = randomUUID();
          importedCards.set(cardId, { decoded, summary: analyzed.summary, sourcePath: absPath });
          json(res, 200, { ok: true, cardId, ...analyzed });
          return;
        }

        if (req.method === 'POST' && url.pathname === '/api/cards/import-upload') {
          const body = await readJsonBody(req);
          const fileName = String(body.fileName || 'uploaded_card.png').trim();
          const b64 = String(body.base64 || '').replace(/^data:[^;]+;base64,/, '');
          if (!b64) throw new HttpError(400, '上传内容为空');
          const buf = Buffer.from(b64, 'base64');
          if (buf.length > MAX_CARD_BYTES) throw new HttpError(413, '角色卡文件超过 25MB 上限');

          let decoded;
          try {
            decoded = decodeCardBuffer(buf, fileName);
          } catch (err) {
            throw new HttpError(400, err.message);
          }
          const analyzed = analyzeImportedCard(decoded, '');
          const cardId = randomUUID();
          importedCards.set(cardId, { decoded, summary: analyzed.summary, sourcePath: '' });
          json(res, 200, { ok: true, cardId, ...analyzed });
          return;
        }

        if (req.method === 'POST' && url.pathname === '/api/cards/compile') {
          const body = await readJsonBody(req);
          const blueprint = normalizeBlueprint(body.blueprint || {});
          const cardId = String(body.cardId || '').trim();
          let session = cardId ? importedCards.get(cardId) : null;

          // Fallback: if server restarted and targetCardPath exists on disk, re-read it
          if (!session && blueprint.meta.targetCardPath) {
            const absPath = path.resolve(blueprint.meta.targetCardPath);
            try {
              const buf = await readFile(absPath);
              const decoded = decodeCardBuffer(buf, path.basename(absPath));
              session = { decoded, sourcePath: absPath };
            } catch {
              throw new HttpError(400, '请重新导入原角色卡后再执行编译');
            }
          }
          if (!session) {
            throw new HttpError(400, '尚未导入原角色卡，请先在顶部导入一张 PNG 或 JSON 角色卡');
          }

          let compiled;
          try {
            compiled = compileMvuIntoCard(session.decoded, blueprint);
          } catch (err) {
            throw new HttpError(400, err.message);
          }

          const baseName = safeSlug(body.outputName || `${blueprint.meta.projectName}_MVU版`);
          const outFolder = path.join(compiledDir, `${baseName}-${timestampSlug()}`);
          await mkdir(outFolder, { recursive: true });

          const outFiles = [];
          let pngPath = null;
          if (compiled.pngBuffer) {
            const pngName = `${baseName}.png`;
            pngPath = path.join(outFolder, pngName);
            await writeFile(pngPath, compiled.pngBuffer);
            outFiles.push(pngName);
          }

          const jsonName = `${baseName}.json`;
          const jsonPath = path.join(outFolder, jsonName);
          await writeFile(jsonPath, JSON.stringify(compiled.cardJson, null, 2), 'utf8');
          outFiles.push(jsonName);

          const reportMd = [
            `# ${blueprint.meta.projectName} — MVU 成品卡编译报告`,
            '',
            `- **原卡路径**：${session.sourcePath || session.decoded.fileName || '浏览器上传副本'}（原文件未修改）`,
            `- **输出目录**：\`${outFolder}\``,
            pngPath ? `- **可导入酒馆 PNG 副本**：\`${pngPath}\`（已同步写入 ccv3 + chara 双元数据块，保留原封面）` : '- **可导入酒馆 JSON 副本**：`' + jsonPath + '`',
            `- **咩卡专项模式**：${blueprint.meta.miemieMode ? '已启用' : '关闭'}（状态栏方式：${blueprint.meta.statusMountMode === 'script_floor' ? '角色脚本直挂楼底，自动跳过 0 楼与 <opening>' : '正则占位符 iframe'}）`,
            `- **已关闭旧 XML 状态栏条目**：${compiled.report.disabledXmlStatusEntries.length ? compiled.report.disabledXmlStatusEntries.join('、') : '无'}`,
            `- **已写入角色脚本**：${compiled.report.installedScripts.join('、')}`,
            `- **已写入世界书 MVU 条目**：\n  - ${compiled.report.addedMvuEntries.join('\n  - ')}`,
            `- **已写入局部正则**：${compiled.report.installedRegexes.join('、')}`,
            '',
            `## 导入酒馆后 3 步验收`,
            `1. 导入 \`${pngPath ? path.basename(pngPath) : jsonName}\`，弹窗提示「启用卡内正则」「启用嵌入式脚本」务必全点**确定**。`,
            `2. **新开一个聊天**，确认弹出 MVU 初始化成功通知，打开「魔棒 → 变量管理器 → 消息楼层」检查 \`stat_data\`。`,
            `3. MVU 插件中「最大回复 token」建议拉到 \`10000+\`（推荐 \`65535\`），发送一轮对话测试首轮定值与状态栏刷新。`,
          ].join('\n');
          await writeFile(path.join(outFolder, 'README_改造报告.md'), reportMd, 'utf8');
          outFiles.push('README_改造报告.md');

          const handoffPrompt = [
            `我已经在「MVU 积木开发工坊」把现有角色卡编译成了 MVU 版副本，请帮我进一步检查/精修（例如美化状态栏或微调变量更新规则）：`,
            pngPath ? `- 编译后 PNG 副本：${pngPath}` : `- 编译后 JSON 副本：${jsonPath}`,
            `- 编译目录：${outFolder}`,
            blueprint.meta.notes ? `- 备注：${blueprint.meta.notes}` : '',
          ]
            .filter(Boolean)
            .join('\n');

          json(res, 200, {
            ok: true,
            outFolder,
            pngPath,
            jsonPath,
            files: outFiles,
            report: compiled.report,
            handoffPrompt,
          });
          return;
        }

        if (req.method === 'POST' && url.pathname === '/api/doctor') {
          const body = await readJsonBody(req);
          const blueprint = body.blueprint ? normalizeBlueprint(body.blueprint) : null;
          const result = {
            ok: true,
            symptomCards: body.symptoms ? diagnoseSymptoms(body.symptoms) : [],
            zodIssues: body.zodCode ? auditZodCode(body.zodCode) : [],
            formatIssues: body.outputFormat ? auditOutputFormat(body.outputFormat) : [],
            updateBlockIssues: body.updateBlock ? auditUpdateBlock(body.updateBlock, blueprint) : [],
          };
          json(res, 200, result);
          return;
        }

        throw new HttpError(404, '未找到对应的工坊接口');
      }

      throw new HttpError(404, '页面不存在');
    } catch (err) {
      if (err instanceof HttpError) {
        json(res, err.status, { ok: false, error: err.message });
      } else {
        json(res, 500, { ok: false, error: `内部错误：${err?.message || String(err)}` });
      }
    }
  });

  async function listen() {
    for (let offset = 0; offset < 20; offset++) {
      const candidate = port + offset;
      try {
        await new Promise((resolve, reject) => {
          const onErr = (e) => {
            server.off('listening', onListen);
            reject(e);
          };
          const onListen = () => {
            server.off('error', onErr);
            resolve();
          };
          server.once('error', onErr);
          server.once('listening', onListen);
          server.listen(candidate, '127.0.0.1');
        });
        actualPort = server.address().port;
        return {
          port: actualPort,
          token,
          url: `http://127.0.0.1:${actualPort}/?token=${token}`,
        };
      } catch (err) {
        if (err?.code !== 'EADDRINUSE') throw err;
      }
    }
    throw new Error(`端口 ${port}~${port + 19} 均已被占用`);
  }

  return {
    server,
    listen,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

function buildHandoffPrompt(blueprint, blueprintPath, exportDir) {
  const lines = [
    `请使用 mvu-dev-studio 技能读取我刚刚在「MVU 积木开发工坊」保存的蓝图并继续制作：`,
    `- 蓝图路径：${blueprintPath}`,
  ];
  if (exportDir) {
    lines.push(`- 已导出组件目录：${exportDir}`);
  }
  if (blueprint.meta.targetCardPath) {
    lines.push(`- 目标改造角色卡路径：${blueprint.meta.targetCardPath}（请保留原卡、另存副本并整合这些 MVU 组件）`);
  } else {
    lines.push(`- 需求：请根据该蓝图帮我完善电报体规则、精修动态状态栏 UI，或整理成可直接导入 SillyTavern 的角色卡副本`);
  }
  if (blueprint.meta.notes) {
    lines.push(`- 额外备注：${blueprint.meta.notes}`);
  }
  return lines.join('\n');
}

// CLI entrypoint
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let workspaceDir = process.cwd();
  let port = 17961;
  let injectButton = false;
  let removeOnly = false;
  for (let i = 2; i < process.argv.length; i++) {
    const arg = process.argv[i];
    if (arg === '--workspace' && process.argv[i + 1]) {
      workspaceDir = process.argv[++i];
    } else if (arg === '--port' && process.argv[i + 1]) {
      port = Number(process.argv[++i]) || 17961;
    } else if (arg === '--inject-button') {
      injectButton = true;
    } else if (arg === '--remove-button') {
      removeOnly = true;
    }
  }

  if (removeOnly) {
    removeMvuDockButton()
      .then((r) => {
        console.log(JSON.stringify(r, null, 2));
        process.exit(0);
      })
      .catch((err) => {
        console.error(err);
        process.exit(1);
      });
  } else {
    const inst = createStudioServer({ workspaceDir, port });
    inst
      .listen()
      .then(async (info) => {
        const apiOrigin = `http://127.0.0.1:${info.port}`;
        let dockResult = null;
        if (injectButton) {
          dockResult = await injectMvuDockButton(info.url, apiOrigin).catch((e) => ({
            ok: false,
            reason: e.message,
          }));
        }
        console.log(
          `MVU_STUDIO_READY ${JSON.stringify({
            url: info.url,
            port: info.port,
            workspaceDir: path.resolve(workspaceDir),
            dockButton: dockResult,
          })}`,
        );
        console.log(`MVU 积木开发工坊已启动：${info.url}`);
      })
      .catch((err) => {
        console.error('MVU 积木开发工坊启动失败：', err);
        process.exit(1);
      });
  }
}
