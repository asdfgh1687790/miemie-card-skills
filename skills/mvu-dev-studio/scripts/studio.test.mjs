import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import {
  PRESET_BLUEPRINTS,
  generateAllArtifacts,
  normalizeBlueprint,
} from './lib/mvu-generator.mjs';
import {
  auditOutputFormat,
  auditUpdateBlock,
  auditZodCode,
  diagnoseSymptoms,
} from './lib/mvu-doctor.mjs';
import {
  analyzeImportedCard,
  compileMvuIntoCard,
  decodeCardBuffer,
  parseMiemieStatusFormat,
} from './lib/card-codec.mjs';
import {
  CUSTOM_PANEL_TEMPLATES,
  autoBuildCustomPanelFromBlueprint,
  buildSvgEdgePath,
  createBranchTreeSnippet,
  evaluateEdgeActive,
} from './lib/custom-panel.mjs';
import { createStudioServer } from './studio.mjs';

test('generator outputs robust Zod, initvar, valid_paths, Chinese Analysis, 4+1 regex and advanced tricks', () => {
  const bp = PRESET_BLUEPRINTS.apocalypse.blueprint;
  const art = generateAllArtifacts(bp);

  assert.match(art.mvuLoaderJs, /testingcf\.jsdelivr\.net\/gh\/MagicalAstrogy\/MagVarUpdate/);
  assert.match(art.zodSchemaJs, /registerMvuSchema/);
  assert.match(art.zodSchemaJs, /z\.coerce\.number\(\)\.catch\(100\)\.transform\(v => Math\.round\(_\.clamp\(v, 0, 100\)\)\)\.prefault\(100\)/);
  assert.match(art.zodSchemaJs, /parseStr\(z\.record/);
  assert.match(art.zodSchemaJs, /_科技树等级:/);

  // initvar should include _科技树等级 and 预审配方: {}
  assert.match(art.initvarYaml, /_科技树等级: 1/);
  assert.match(art.initvarYaml, /预审配方: \{\}/);

  // output format must have valid_paths, exclude readonly _科技树等级, and abolish 80 words English
  assert.match(art.outputFormatEntry, /valid_paths:/);
  assert.doesNotMatch(art.outputFormatEntry, /no more than 80 words/i);
  assert.match(art.outputFormatEntry, /简体中文 限320字/);
  assert.doesNotMatch(art.outputFormatEntry.split('format:')[0], /_科技树等级/);
  assert.match(art.outputFormatEntry, /预审配方\/\{配方名称\}/);

  // 4+1 regex checks
  assert.equal(art.regexScripts.length, 5);
  const removeRule = art.regexScripts[0];
  assert.equal(removeRule.promptOnly, true);
  assert.equal(removeRule.markdownOnly, false);
  const placeholderRule = art.regexScripts[1];
  assert.equal(placeholderRule.maxDepth, 2);
  const statusRule = art.regexScripts[4];
  assert.ok(statusRule.replaceString.startsWith('```html\n'));
  assert.ok(statusRule.replaceString.endsWith('\n```'));

  // Advanced 3-pack
  assert.match(art.frontendWriteJs, /Mvu\.replaceMvuData/);
  assert.match(art.preauditFrontendJs, /预审配方/);
  assert.match(art.advancedEjsJs, /_runningPromise/);
  assert.match(art.advancedEjsJs, /TavernHelper\.replaceWorldbook/);

  // Generated artifacts themselves must pass static doctor checks cleanly
  const zodAudit = auditZodCode(art.zodSchemaJs);
  assert.equal(zodAudit.length, 1);
  assert.equal(zodAudit[0].severity, 'ok');

  const fmtAudit = auditOutputFormat(art.outputFormatEntry);
  assert.equal(fmtAudit.length, 1);
  assert.equal(fmtAudit[0].severity, 'ok');
});

test('fastly CDN switch and inline_ai mode update artifacts correctly', () => {
  const bp = normalizeBlueprint({
    ...PRESET_BLUEPRINTS.rpg.blueprint,
    meta: {
      ...PRESET_BLUEPRINTS.rpg.blueprint.meta,
      cdn: 'fastly',
      updateMode: 'inline_ai',
      hideUpdateBlockInDisplay: true,
      useConflictSafeRegex: true,
    },
  });
  const art = generateAllArtifacts(bp);
  assert.match(art.mvuLoaderJs, /fastly\.jsdelivr\.net/);
  assert.match(art.zodSchemaJs, /fastly\.jsdelivr\.net/);

  const emphasisEntry = art.worldbookEntries.find((e) => e.comment.includes('强调'));
  assert.equal(emphasisEntry.enabled, true);
  assert.equal(art.regexScripts[0].markdownOnly, true);
  assert.match(art.regexScripts[0].findRegex, /\[\\s\\S\]\*\?/);
});

test('doctor diagnoses symptoms and catches bad Zod, 80-word trap, unclosed tags and hallucinated paths', () => {
  const cards1 = diagnoseSymptoms({ updateBlock: 'ok', varManager: 'empty_or_stale', statusBar: 'empty_frame', logState: 'none' });
  assert.ok(cards1.some((c) => c.title.includes('Zod')));

  const cards2 = diagnoseSymptoms({ updateBlock: 'truncated', varManager: 'not_checked', statusBar: 'ok', logState: 'meow' });
  assert.ok(cards2.some((c) => c.title.includes('</JSONPatch>')));
  assert.ok(cards2.some((c) => c.title.includes('小猫')));

  const badZod = auditZodCode(`export const Schema = z.object({ 年龄: z.number(), '{{user}}': z.string() });`);
  assert.ok(badZod.some((i) => i.code === 'ZOD_NO_REGISTER'));
  assert.ok(badZod.some((i) => i.code === 'ZOD_BARE_NUMBER'));
  assert.ok(badZod.some((i) => i.code === 'ZOD_USER_MACRO_KEY'));

  const badFmt = auditOutputFormat(`<Analysis>$(IN ENGLISH, no more than 80 words)</Analysis>`);
  assert.ok(badFmt.some((i) => i.code === 'FMT_80_WORDS'));
  assert.ok(badFmt.some((i) => i.code === 'FMT_NO_VALID_PATHS'));

  const badPatch = auditUpdateBlock(
    `<UpdateVariable><JSONPatch>[{"op":"delta","path":"/主角/不存在字段","value":"-5"},{"op":"replace","path":"/世界/_科技树等级","value":9}]`,
    PRESET_BLUEPRINTS.apocalypse.blueprint,
  );
  assert.ok(badPatch.some((i) => i.code === 'BLOCK_UNCLOSED_UV'));
  assert.ok(badPatch.some((i) => i.code === 'BLOCK_UNCLOSED_JP'));
  assert.ok(badPatch.some((i) => i.code === 'OP_DELTA_NON_NUM'));
  assert.ok(badPatch.some((i) => i.code === 'OP_HALLUCINATED_PATH'));
  assert.ok(badPatch.some((i) => i.code === 'OP_WRITE_READONLY'));
});

test('studio HTTP server enforces token auth, saves/loads blueprints and exports full bundle', async () => {
  const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'mvu-studio-test-'));
  const inst = createStudioServer({ workspaceDir: tmpDir, port: 18961 });
  const info = await inst.listen();
  try {
    const base = `http://127.0.0.1:${info.port}`;

    // Static root works
    const htmlRes = await fetch(base + '/');
    assert.equal(htmlRes.status, 200);
    assert.match(await htmlRes.text(), /MVU 积木开发工坊/);

    // API without token is rejected with 401
    const unauth = await fetch(base + '/api/info');
    assert.equal(unauth.status, 401);

    const headers = { 'X-Studio-Token': info.token, 'Content-Type': 'application/json' };

    // Save blueprint
    const saveRes = await fetch(base + '/api/blueprints/save', {
      method: 'POST',
      headers,
      body: JSON.stringify({ blueprint: PRESET_BLUEPRINTS.rpg.blueprint }),
    });
    assert.equal(saveRes.status, 200);
    const saved = await saveRes.json();
    assert.equal(saved.ok, true);
    assert.match(saved.handoffPrompt, /mvu-dev-studio/);

    // List and reload blueprint
    const listRes = await fetch(base + '/api/blueprints', { headers });
    const listed = await listRes.json();
    assert.equal(listed.items.length, 1);

    const loadRes = await fetch(base + `/api/blueprints/load?file=${encodeURIComponent(saved.file)}`, { headers });
    const loaded = await loadRes.json();
    assert.equal(loaded.blueprint.meta.projectName, '异界冒险开荒卡');

    // Export bundle
    const expRes = await fetch(base + '/api/export', {
      method: 'POST',
      headers,
      body: JSON.stringify({ blueprint: PRESET_BLUEPRINTS.apocalypse.blueprint }),
    });
    assert.equal(expRes.status, 200);
    const exported = await expRes.json();
    assert.equal(exported.ok, true);
    assert.ok(exported.files.includes('02_zod_schema.js'));
    assert.ok(exported.files.includes('04_regex_scripts.json'));
    assert.ok(exported.files.includes('06_advanced_scripts.js'));
    assert.ok(exported.files.includes('README_安装指南.md'));

    const zodDisk = await readFile(path.join(exported.exportDir, '02_zod_schema.js'), 'utf8');
    assert.match(zodDisk, /registerMvuSchema/);
    await stat(path.join(exported.exportDir, '05_status_bar.html'));
    await stat(path.join(exported.exportDir, '05b_floor_status_script.js'));
  } finally {
    await inst.close();
    await rm(tmpDir, { recursive: true, force: true });
  }
});

test('Miemie status_format parser, card analyzer, floor script & non-destructive PNG/JSON compilation', async () => {
  const sampleStatus = `{{setvar::status_format::
<status_format>
不要输出 CSS/HTML 样式。请严格按照以下 XML 格式输出：
<status>
🎭姓名与身份：神罗特种兵 <!-- 规则:公开的社会定义，仅官方编入时更新 -->
💪🏼身体负荷：85% / 100% <!-- 规则:健康>80%｜轻伤40-80%｜重伤<30% -->
💫魔力(MP)：100% / 100% <!-- 规则:消耗魔力激发魔晶石 -->
🧭当前位置：第七天堂酒吧 <!-- 规则:精确至具体场所 -->
🎒随身武装：破坏剑 <!-- 规则:武器与道具增减 -->
</status>
</status_format>
}}`;

  const parsed = parseMiemieStatusFormat(sampleStatus);
  assert.equal(parsed.length, 5);
  assert.equal(parsed[0].name, '姓名与身份');
  assert.match(parsed[0].rule, /公开的社会定义/);
  assert.equal(parsed[1].name, '身体负荷');

  const fakeMiemieCard = {
    spec: 'chara_card_v3',
    spec_version: '3.0',
    data: {
      name: '测试咩系沙盒卡',
      first_mes: '<opening>欢迎来到米德加</opening>',
      extensions: { world: '测试咩系世界书' },
      character_book: {
        name: '测试咩系世界书',
        entries: [
          { id: 0, comment: '🗑️清空局部变量(别关)', enabled: true, constant: true, insertion_order: 217, content: '{{setvar::status_format::}}' },
          { id: 1, comment: '状态栏-默认', enabled: true, constant: true, insertion_order: 209, content: sampleStatus },
          { id: 2, comment: '时间线-正传第一卷·壹番炉爆破(多选一)', enabled: true, constant: true, insertion_order: 200, content: '<world_timeline>-事件A: 爆破</world_timeline>' },
          { id: 3, comment: '时间线-正传第二卷·第七天堂(多选一)', enabled: false, constant: true, insertion_order: 199, content: '<world_timeline>-事件A: 重逢</world_timeline>' },
          { id: 4, comment: '角色:蒂法', enabled: true, constant: false, insertion_order: 100, content: '<蒂法character>...</蒂法character>' },
        ],
      },
    },
  };

  const decoded = decodeCardBuffer(Buffer.from(JSON.stringify(fakeMiemieCard), 'utf8'), 'test_miemie.json');
  const { summary, suggestedBlueprint } = analyzeImportedCard(decoded, 'C:/tmp/test_miemie.json');

  assert.equal(summary.isMiemieCard, true);
  assert.equal(summary.parsedStatusFieldCount, 5);
  assert.equal(summary.timelineCount, 2);
  assert.equal(suggestedBlueprint.meta.miemieMode, true);
  assert.equal(suggestedBlueprint.meta.useFirstTurnInit, true);
  assert.equal(suggestedBlueprint.meta.statusMountMode, 'script_floor');
  assert.equal(suggestedBlueprint.meta.disableMiemieXmlStatus, true);
  assert.ok(suggestedBlueprint.ejsRules.length >= 2);

  const compiled = compileMvuIntoCard(decoded, suggestedBlueprint);
  assert.deepEqual(compiled.report.disabledXmlStatusEntries, ['状态栏-默认']);
  assert.ok(compiled.report.installedScripts.includes('MVU'));
  assert.ok(compiled.report.installedScripts.includes('MVU ZOD'));
  assert.ok(compiled.report.installedScripts.includes('变量状态栏'));
  assert.ok(compiled.report.installedScripts.includes('MVU自动世界书(进阶EJS)'));

  const outEntries = compiled.cardJson.data.character_book.entries;
  const clearEntry = outEntries.find((e) => e.comment === '🗑️清空局部变量(别关)');
  assert.equal(clearEntry.enabled, true, 'clear-vars entry must remain enabled');
  const oldXml = outEntries.find((e) => e.comment === '状态栏-默认');
  assert.equal(oldXml.enabled, false, 'old XML status entry must be disabled');

  const eVarList = outEntries.find((e) => e.comment === '变量列表');
  const eFmt = outEntries.find((e) => e.comment === '[mvu_update]变量输出格式');
  const eRules = outEntries.find((e) => e.comment === '[mvu_update]变量更新规则');
  const eInit = outEntries.find((e) => e.comment === '[initvar]变量初始化勿开');
  assert.equal(eInit.enabled, false);
  assert.ok(eRules.insertion_order > eFmt.insertion_order && eFmt.insertion_order > eVarList.insertion_order);
  assert.match(eRules.content, /首轮定值/);

  const floorScript = compiled.cardJson.data.extensions.tavern_helper.scripts.find((s) => s.name === '变量状态栏');
  assert.match(floorScript.content, /role !== 'assistant'/);
  assert.match(floorScript.content, /id === 0/);
  assert.match(floorScript.content, /opening/);

  // Optional real PNG round-trip check if MIEMIE_TEST_PNG or local sample card exists
  const realPng = process.env.MIEMIE_TEST_PNG || '';
  if (realPng && existsSync(realPng)) {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'mvu-miemie-png-'));
    const inst = createStudioServer({ workspaceDir: tmpDir, port: 18981 });
    const info = await inst.listen();
    try {
      const headers = { 'X-Studio-Token': info.token, 'Content-Type': 'application/json' };
      const impRes = await fetch(`http://127.0.0.1:${info.port}/api/cards/import-path`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ filePath: realPng }),
      });
      assert.equal(impRes.status, 200);
      const imp = await impRes.json();
      assert.equal(imp.summary.isMiemieCard, true);
      assert.ok(imp.summary.parsedStatusFieldCount >= 5);

      const coverRes = await fetch(`http://127.0.0.1:${info.port}/api/cards/cover?cardId=${encodeURIComponent(imp.cardId)}`, {
        headers,
      });
      assert.equal(coverRes.status, 200);
      const cover = await coverRes.json();
      assert.ok(cover.dataUrl.startsWith('data:image/png;base64,'));

      const cmpRes = await fetch(`http://127.0.0.1:${info.port}/api/cards/compile`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ cardId: imp.cardId, blueprint: imp.suggestedBlueprint }),
      });
      assert.equal(cmpRes.status, 200);
      const cmp = await cmpRes.json();
      assert.ok(cmp.pngPath && existsSync(cmp.pngPath));

      // Re-decode the compiled PNG to verify valid PNG structure + ccv3 & chara sync!
      const roundtrip = decodeCardBuffer(await readFile(cmp.pngPath), path.basename(cmp.pngPath));
      assert.equal(roundtrip.format, 'png');
      assert.equal(roundtrip.hasBoth, true);
      assert.ok(roundtrip.cardJson.data.extensions.tavern_helper.scripts.some((s) => s.name === '变量状态栏'));
      assert.equal(
        roundtrip.cardJson.data.character_book.entries.find((e) => e.comment === '状态栏-默认').enabled,
        false,
      );
    } finally {
      await inst.close();
      await rm(tmpDir, { recursive: true, force: true });
    }
  }
});

test('custom theme & image beautifier injects wallpaper, dim/blur, avatar and custom CSS into floor script, iframe HTML and regex', () => {
  const samplePngDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const bp = normalizeBlueprint({
    ...PRESET_BLUEPRINTS.miemie.blueprint,
    theme: {
      preset: 'gilded_fantasy',
      accent: '#d4af37',
      accent2: '#e67e22',
      bgImage: samplePngDataUrl,
      bgDim: 48,
      bgBlur: 4,
      bgFit: 'cover',
      bgPosition: 'top',
      avatarImage: 'https://example.com/avatar.webp',
      avatarSize: 52,
      headerSubtitle: '米德加战况终端',
      customCss: '.ms-box { letter-spacing: 0.4px; }',
    },
  });
  const art = generateAllArtifacts(bp);

  // Floor status script includes wallpaper, blur, dim overlay, avatar, subtitle, and custom CSS
  assert.match(art.floorStatusScriptJs, /background-image: url\("data:image\/png;base64,/);
  assert.match(art.floorStatusScriptJs, /filter: blur\(4px\)/);
  assert.match(art.floorStatusScriptJs, /background-position: top/);
  assert.match(art.floorStatusScriptJs, /https:\/\/example\.com\/avatar\.webp/);
  assert.match(art.floorStatusScriptJs, /米德加战况终端/);
  assert.match(art.floorStatusScriptJs, /letter-spacing: 0\.4px/);

  // Iframe HTML also receives identical image beautification
  assert.match(art.statusBarHtml, /background-image: url\("data:image\/png;base64,/);
  assert.match(art.statusBarHtml, /class="mvu-avatar"/);
  assert.match(art.statusBarHtml, /米德加战况终端/);

  // Beautify regex cards adopt custom theme accent colors
  const completeRegex = art.regexScripts.find((r) => r.id === 'mvu-beautify-complete');
  assert.match(completeRegex.replaceString, /#e67e22/);

  // Unsafe javascript: image URLs must be stripped by sanitizer
  const badBp = normalizeBlueprint({
    ...PRESET_BLUEPRINTS.rpg.blueprint,
    theme: {
      bgImage: 'javascript:alert(1)',
      avatarImage: 'data:text/html;base64,PHNjcmlwdD4=',
      buttonImage: 'javascript:evil()',
    },
  });
  assert.equal(badBp.theme.bgImage, '');
  assert.equal(badBp.theme.avatarImage, '');
  assert.equal(badBp.theme.buttonImage, '');
});

test('custom panel presentation modes and button position/shape/image generate accurate floating/modal/drawer scripts & HTML', () => {
  const iconPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

  // Case 1: Center modal + floating top-left hexagon image button + draggable + initially closed
  const modalBp = normalizeBlueprint({
    ...PRESET_BLUEPRINTS.miemie.blueprint,
    theme: {
      panelMode: 'center_modal',
      panelDefaultOpen: false,
      panelWidth: 640,
      buttonPosition: 'top_left',
      buttonOffsetX: 28,
      buttonOffsetY: 90,
      buttonShape: 'hexagon',
      buttonSize: 64,
      buttonLabel: '魔晄终端',
      buttonImage: iconPng,
      buttonAnim: 'float',
      buttonDraggable: true,
    },
  });
  const modalArt = generateAllArtifacts(modalBp);
  assert.match(modalArt.floorStatusScriptJs, /const IS_FLOATING = true;/);
  assert.match(modalArt.floorStatusScriptJs, /const PANEL_MODE = "center_modal";/);
  assert.match(modalArt.floorStatusScriptJs, /const PANEL_DEFAULT_OPEN = false;/);
  assert.match(modalArt.floorStatusScriptJs, /const BTN_DRAGGABLE = true;/);
  assert.match(modalArt.floorStatusScriptJs, /left: 28px; top: 90px;/);
  assert.match(modalArt.floorStatusScriptJs, /polygon\(25% 4%/);
  assert.match(modalArt.floorStatusScriptJs, /const BTN_IMAGE = "data:image\/png;base64,/);

  // Case 2: Inline floor bottom + centered free_image transparent PNG button
  const inlineBp = normalizeBlueprint({
    ...PRESET_BLUEPRINTS.rpg.blueprint,
    theme: {
      panelMode: 'inline_bottom',
      panelDefaultOpen: false,
      showTriggerButton: true,
      buttonPosition: 'inline_center',
      buttonShape: 'free_image',
      buttonSize: 72,
      buttonImage: 'https://example.com/crest.png',
    },
  });
  const inlineArt = generateAllArtifacts(inlineBp);
  assert.match(inlineArt.floorStatusScriptJs, /const IS_FLOATING = false;/);
  assert.match(inlineArt.floorStatusScriptJs, /justify-content: center;/);
  assert.match(inlineArt.floorStatusScriptJs, /background: transparent !important;/);
  assert.match(inlineArt.statusBarHtml, /id="mvu-toggle-btn"/);
  assert.match(inlineArt.statusBarHtml, /https:\/\/example\.com\/crest\.png/);
  assert.match(inlineArt.statusBarHtml, /id="mvu-panel-shell" hidden/);
});

test('freeform custom panel designer (LoL rune/equip/skill suite & auto-layout) compiles into script & HTML with MVU writeback', () => {
  const lol = CUSTOM_PANEL_TEMPLATES.lol_suite;
  assert.equal(lol.panel.pages.length, 3);
  assert.equal(lol.panel.pages[0].name, '符文页');
  assert.equal(lol.panel.pages[1].name, '装备栏');
  assert.equal(lol.panel.pages[2].name, '技能配置');

  const bp = normalizeBlueprint({
    meta: { projectName: '英雄联盟测试卡', statusMountMode: 'script_floor' },
    theme: lol.recommendedTheme,
    blocks: lol.recommendedBlocks,
    customPanel: lol.panel,
  });
  const art = generateAllArtifacts(bp);

  // Both floor script and iframe HTML must embed CUSTOM_PANEL runtime & Mvu.replaceMvuData writeback
  assert.match(art.floorStatusScriptJs, /const CUSTOM_PANEL =/);
  assert.match(art.floorStatusScriptJs, /符文页\.基石符文/);
  assert.match(art.floorStatusScriptJs, /技能配置\.Q等级/);
  assert.match(art.floorStatusScriptJs, /英雄状态\.可用技能点/);
  assert.match(art.floorStatusScriptJs, /p\.Mvu\.replaceMvuData/);
  assert.match(art.floorStatusScriptJs, /cpRenderInto/);

  assert.match(art.statusBarHtml, /const CUSTOM_PANEL =/);
  assert.match(art.statusBarHtml, /cpExecuteWrite/);

  // Auto-layout from arbitrary RPG/Miemie blocks builds multi-page custom canvas
  const autoCp = autoBuildCustomPanelFromBlueprint(PRESET_BLUEPRINTS.rpg.blueprint);
  assert.equal(autoCp.enabled, true);
  assert.ok(autoCp.pages.length >= 2);
  assert.ok(autoCp.pages[0].widgets.length >= 2);

  // Branch tree edges & prerequisite unlock rules
  assert.ok(lol.panel.pages[0].edges.length >= 6);
  const talent = CUSTOM_PANEL_TEMPLATES.talent_tree;
  const tp = talent.panel.pages[0];
  assert.ok(tp.edges.length >= 6);
  const wMap = new Map(tp.widgets.map((w) => [w.id, w]));
  const swordToUlt = tp.edges.find((e) => e.from === 'w_tn_sword' && e.to === 'w_tn_ult1');
  assert.ok(swordToUlt);
  assert.equal(evaluateEdgeActive(swordToUlt, wMap, () => 1), false, 'requires >=2');
  assert.equal(evaluateEdgeActive(swordToUlt, wMap, () => 2), true, 'unlocks at >=2');
  assert.match(buildSvgEdgePath(wMap.get('w_tn_sword'), wMap.get('w_tn_ult1'), 'elbow'), /^M .* L /);

  const snippet = createBranchTreeSnippet('科技');
  assert.equal(snippet.widgets.length, 6);
  assert.equal(snippet.edges.length, 6);

  const talentBp = normalizeBlueprint({
    meta: { projectName: '天赋树测试', statusMountMode: 'script_floor' },
    blocks: talent.recommendedBlocks,
    customPanel: talent.panel,
  });
  const talentArt = generateAllArtifacts(talentBp);
  assert.match(talentArt.floorStatusScriptJs, /cp-edges-svg/);
  assert.match(talentArt.floorStatusScriptJs, /is-locked/);
  assert.match(talentArt.statusBarHtml, /cp-edges-svg/);
});
