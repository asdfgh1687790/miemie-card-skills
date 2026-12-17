#!/usr/bin/env node
'use strict';

/**
 * 并发安全的 ZCode 项目级角色卡质量门禁钩子 (tools/card_qa_gate.js)
 *
 * 特点：
 * - 精准解析当前会话自身工具调用的目标卡路径，仅监管本会话实际写入的 .png，多 IP 并发零串扰；
 * - 只读检查/验收命令不计入所有权，对总控台/纯聊天零误拦；
 * - 若本会话产出的最新卡仍有 [ERROR] 硬错，PostToolUse 即时提醒，Stop 钩子返回 exit code 2 拦截收工。
 *
 * 环境变量（可选）：
 *   MIEMIE_LATEST_DIR   最新终版图卡目录（默认 <项目目录>/最新卡_一键修理）
 *   MIEMIE_AUDIT_SCRIPT 体检脚本路径（默认同目录 audit_latest_cards.js）
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');

const mode = process.argv[2] || 'post';
const PROJECT_DIR = process.env.ZCODE_PROJECT_DIR || process.env.CLAUDE_PROJECT_DIR || process.cwd();
const LATEST_DIR = process.env.MIEMIE_LATEST_DIR || path.join(PROJECT_DIR, '最新卡_一键修理');
const AUDIT_SCRIPT = process.env.MIEMIE_AUDIT_SCRIPT || path.join(__dirname, 'audit_latest_cards.js');

function readStdinSync() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function getSessionId(payload) {
  return (
    (payload && (payload.session_id || payload.sessionId)) ||
    process.env.CLAUDE_SESSION_ID ||
    process.env.ZCODE_SESSION_ID ||
    'default'
  ).replace(/[^a-zA-Z0-9._-]/g, '_');
}

function getStateFile(sid) {
  const dir = path.join(os.tmpdir(), 'zcode-card-qa-gate');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `${sid}.json`);
}

function loadState(sid) {
  const p = getStateFile(sid);
  if (fs.existsSync(p)) {
    try {
      return JSON.parse(fs.readFileSync(p, 'utf8'));
    } catch {}
  }
  return { ownedCards: {}, lastCheckedMtime: {} };
}

function saveState(sid, state) {
  try {
    const p = getStateFile(sid);
    const tmp = `${p}.tmp.${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(state), 'utf8');
    fs.renameSync(tmp, p);
  } catch {}
}

function extractOwnedCardsFromToolInput(payload) {
  const found = new Set();
  const ti = payload && (payload.tool_input || payload.input || {});
  const textBlob = typeof ti === 'string' ? ti : JSON.stringify(ti);
  const norm = textBlob.replace(/\\\\/g, '/').replace(/\\/g, '/');

  for (const m of norm.matchAll(/([^/"':*?<>|\r\n]+ - 沙盒\.png)/g)) {
    found.add(m[1].trim());
  }
  for (const m of norm.matchAll(/各IP版本库\/([^/"':*?<>|\r\n]+)/g)) {
    const ip = m[1].trim();
    if (ip) {
      const candidate = `${ip} - 沙盒.png`;
      if (fs.existsSync(path.join(LATEST_DIR, candidate))) found.add(candidate);
    }
  }
  const tr = payload && (payload.tool_response || payload.output || '');
  const respText = (typeof tr === 'string' ? tr : JSON.stringify(tr)).replace(/\\\\/g, '/').replace(/\\/g, '/');
  for (const m of respText.matchAll(/成品PNG:\s*[^\r\n]*\/([^/"':*?<>|\r\n]+ - 沙盒\.png)/g)) {
    found.add(m[1].trim());
  }
  return Array.from(found);
}

function getFileMtime(fileName) {
  const full = path.join(LATEST_DIR, fileName);
  if (!fs.existsSync(full)) return 0;
  try {
    return fs.statSync(full).mtimeMs;
  } catch {
    return 0;
  }
}

function auditCard(fileName) {
  const fullPath = path.join(LATEST_DIR, fileName);
  if (!fs.existsSync(fullPath) || !fs.existsSync(AUDIT_SCRIPT)) return { ok: true, errLines: [] };
  const res = spawnSync(process.execPath, [AUDIT_SCRIPT, fullPath], {
    encoding: 'utf8',
    timeout: 25000,
    windowsHide: true,
  });
  const out = `${res.stdout || ''}\n${res.stderr || ''}`.trim();
  const errLines = out.split(/\r?\n/).filter(l => /\[ERROR\]|\[❌/.test(l));
  return { ok: res.status === 0 && errLines.length === 0, errLines };
}

function main() {
  const raw = readStdinSync();
  let payload = {};
  if (raw && raw.trim()) {
    try {
      payload = JSON.parse(raw);
    } catch {}
  }
  const sid = getSessionId(payload);

  if (mode === 'start') {
    saveState(sid, { startedAt: Date.now(), ownedCards: {}, lastCheckedMtime: {} });
    process.exit(0);
  }

  const state = loadState(sid);
  if (!state.startedAt) state.startedAt = Date.now() - 60000;
  if (!state.ownedCards) state.ownedCards = {};
  if (!state.lastCheckedMtime) state.lastCheckedMtime = {};

  if (mode === 'post') {
    const toolName = payload.tool_name || payload.toolName || '';
    const ti = payload.tool_input || payload.input || {};
    const cmdStr = typeof ti.command === 'string' ? ti.command : '';
    const isReadOnlyAudit =
      toolName === 'Bash' &&
      (/audit_latest_cards\.js|ls\s|find\s|git\s|compile_card\.js\s+--status|compile_card\.js\s+--check-file/.test(cmdStr)) &&
      !/compile_card\.js\s+["']?[^-]/.test(cmdStr) &&
      !/build_|fix_card\.js|node\s+[^-]*\.js/.test(cmdStr.replace(/audit_latest_cards\.js/g, ''));

    if (isReadOnlyAudit) process.exit(0);

    const candidates = extractOwnedCardsFromToolInput(payload);
    const toAudit = [];
    for (const f of candidates) {
      const mt = getFileMtime(f);
      if (mt >= state.startedAt - 2000) {
        state.ownedCards[f] = mt;
        if (mt > (state.lastCheckedMtime[f] || 0) + 200) {
          state.lastCheckedMtime[f] = mt;
          toAudit.push(f);
        }
      }
    }
    saveState(sid, state);

    if (toAudit.length === 0) process.exit(0);
    const failReports = [];
    for (const f of toAudit) {
      const r = auditCard(f);
      if (!r.ok) failReports.push(`【${f}】存在硬错：\n${r.errLines.join('\n')}`);
    }
    if (failReports.length > 0) {
      const msg =
        `[并发安全质检门禁提醒] 刚更新的角色卡未通过 audit_latest_cards.js v3（含 V2/V3 双块校验 + 咩咩模板规范 + 反时间线杂项 + 反套壳假人检测）。` +
        `请修复全部 [ERROR] 后重跑 compile_card.js 或 audit_latest_cards.js：\n\n` +
        failReports.join('\n\n');
      process.stdout.write(JSON.stringify({ additionalContext: msg }));
    }
    process.exit(0);
  }

  if (mode === 'stop') {
    const owned = Object.keys(state.ownedCards || {});
    if (owned.length === 0) process.exit(0);
    const stillBroken = [];
    for (const f of owned) {
      const r = auditCard(f);
      if (!r.ok) stillBroken.push(`【${f}】\n${r.errLines.join('\n')}`);
    }
    if (stillBroken.length > 0) {
      process.stderr.write(
        `[项目门禁阻断收工] 本会话产出的角色卡仍未通过 audit_latest_cards.js v3（0 硬错才允许交付）。请修复以下硬错后再结束：\n\n` +
        stillBroken.join('\n\n') +
        '\n'
      );
      process.exit(2);
    }
    process.exit(0);
  }

  process.exit(0);
}

main();
