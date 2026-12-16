# -*- coding: utf-8 -*-
"""中性格式夹具验证；不生成真实作品内容，不需要模型或网络。"""
from copy import deepcopy
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

import 格式自检 as qc


def character():
    fields = ['名字:格式测试员', '性别:其他', '印象:平静且健忘的值班员', '发色:黑色',
              '发型:短发', '瞳色:黑色', '身材:作者设定的中等体型', '胸部:作者设定的平坦体态',
              '上衣:制服', '下装:长裤', '配饰:胸牌', '鞋子:布鞋', '性格特征:耐心,健忘,谨慎',
              '行为与表达特征:', '- 说话前核对记录。', '- 使用简短句。',
              '心理模型:', '- Trauma: 作者设定未有明确创伤。', '- Defense: 通过记录维持稳定。',
              '- Trigger: 记录缺页时会停下来。', '- Need: 希望把交接讲清楚。',
              '对话范例:', '“请核对记录。”', '“我再看一次。”', '“现在可以交接了。”']
    return '<格式测试员character>\n' + '\n'.join(fields) + '\n</格式测试员character>'


def timeline(day=1):
    return ('<world_timeline>\n-事件A: 值班 (2000年1月%d日): 交接记录·核对物品\n'
            '-事件B: 沙盒模式 (2000年1月%d日起 - ∞)\n</world_timeline>') % (day, day + 1)


def opening(hero=False):
    identity = '' if hero else '[Identity Pool] (随机抽取其一):\n1. 值班员\n2. 访客\n'
    return ('<opening>\n（说明:格式测试开场）\n（时间:以已启用的【时间线】条目为锚点；未启用时随机）\n'
            '输入[随机开始]开始故事。\n<!--\n[Location Pool] (随机抽取其一):\n'
            '1. **站台**: [概率 50%] 风声、灯光。难度: ⭐\n'
            '2. **走廊**: [概率 50%] 脚步、凉风。难度: ⭐\n' + identity +
            '[处境 Pool] (随机抽取其一):\n1. **普通**: [概率 80%] 正常交接\n'
            '2. **迟到**: [概率 20%] 等候记录\n'
            '// [Spawn Roulette]\n// 开场画面组合1：站台核对；组合2：走廊等候。\n'
            '// 感官：嗅觉、触觉、视觉。\n// 时代校验：不得超出年代科技。\n'
            '// 禁止当场获得能力，不替玩家决定行动。\n-->\n</opening>')


def status():
    fields = [('🏷️姓名', '称谓'), ('❤️健康', '健康/轻伤'), ('📍位置', '站台/走廊'),
              ('🕰️时间', '清晨/傍晚'), ('👗服装', '制服/便装'), ('🤝关系', '陌生/熟悉')]
    lines = ['%s：【%s】<!-- 规则:取值为%s；休息或剧情改变时更新，恢复按已核实设定。%s -->'
             % (name, values, values, '成长仅熟练度、物品与关系，严禁等级与EXP。' if i == 5 else '')
             for i, (name, values) in enumerate(fields)]
    return ('{{setvar::status_format::\n<status_format>\n不要输出 CSS/HTML 样式。请严格按照以下 XML 格式输出：\n'
            '<status>\n' + '\n'.join(lines) + '\n</status>\n</status_format>\n}}')


def worldrule(variant='combined'):
    names = {'combined': '叙述与语言规范', 'filter': '世界观校验过滤', 'era': '时代锚定',
             'narrative': '叙述与语言规范', 'money': '物价锚定'}
    body = '## 时代与语言\n- 年代由作者设定，称谓保持一致；禁止后期技术前漏。\n'
    if variant in ('combined', 'filter'):
        body += '## 外部体系隔离\n- 禁止跨界机制。\n## 词汇替换表\n'
        body += '\n'.join('- 通用词%d -> 本作词%d' % (i, i) for i in range(8)) + '\n'
    if variant == 'money':
        body = '## 货币与物价\n- 货币：作者设定币；地区：测试区；年代：2000年。\n- 饮食：10币；交通：2币；收入：100币。\n'
    name = names[variant]
    return '<核心规则:%s>\n%s</核心规则:%s>' % (name, body, name)


def topics():
    return ('<easter_eggs>\n## 使用规则\n- 每5~8回合至多1个；自然匹配；不接就沉底，不二次推销。\n'
            '- 不改状态、不触发裁定。\n## 话题池\n' +
            '\n'.join('- [来源:%s] 测试话题: 触发:等待交接｜呈现:闲谈｜延伸:记录去了哪里' % source
                      for source in ('原著', '衍生', '自创')) + '\n</easter_eggs>')


def combat():
    stages = ['━━ %d.裁定阶段(%s) ━━\n- 按本作品已核实机制裁定。' % (i, stage)
              for i, stage in enumerate(qc.CONTRACT['combat_stages'], 1)]
    return ('{{setvar::combat_driver::\n<!-- 无事输出“无” -->\n<combat_driver>\n' + '\n'.join(stages) +
            '\n严禁无代价；NPC不降智；成长仅熟练度与关系，严禁新增能力。\n</combat_driver>\n}}')


def samples():
    return {'charV2': character(), 'tlTV': timeline(), 'tlTVD': timeline(),
            'tlArc': timeline(), 'tlNovel': timeline(),
            'setting': '<设定_交接制度>\n## 基础机制\n- 记录随班次交接。\n</设定_交接制度>',
            'place': '<地点:测试站台>\n## 测试站台\n- 石材地面，有灯光与风声。\n</地点:测试站台>',
            'opening': opening(), 'status': status(), 'worldrule': worldrule(), 'topics': topics(), 'combat': combat()}


class FusionFormatTests(unittest.TestCase):
    def test_all_registered_templates_have_valid_neutral_samples(self):
        self.assertEqual(set(samples()), set(qc.CONTRACT['templates']))
        for key, text in samples().items():
            with self.subTest(key=key):
                report = qc.check_text(key, text)
                self.assertTrue(report['ok'], report)
                self.assertEqual(report['facts'], 'not_checked')
                self.assertGreater(report['blocks'], 0)

    def test_v2_cannot_be_downgraded_when_two_fields_missing(self):
        body = character().replace('性格特征:耐心,健忘,谨慎\n', '').replace('行为与表达特征:\n', '')
        report = qc.check_text('角色卡', body)
        self.assertFalse(report['ok'])
        self.assertEqual(report['template'], 'charV2')
        self.assertEqual(qc.detect_template(body), 'charV2')
        self.assertFalse(qc.check_text('charV1', body)['ok'])

    def test_character_order_slots_colons_and_non_cjk_name(self):
        for body in (character().replace('名字:', '名字：'),
                     character().replace('- Need:', '- 常态:'),
                     character().replace('名字:格式测试员\n性别:其他', '性别:其他\n名字:格式测试员')):
            with self.subTest(body=body):
                self.assertFalse(qc.check_text('charV2', body)['ok'])
        self.assertTrue(qc.check_text('charV2', character().replace('格式测试员', 'Test Person'))['ok'])

    def test_player_mode_does_not_bind_user_without_choice(self):
        body = character().replace('希望把交接讲清楚', '希望向{{user}}讲清交接')
        self.assertFalse(qc.check_text('charV2', body, player_role='new')['ok'])
        self.assertTrue(qc.check_text('charV2', body, player_role='hero')['ok'])
        self.assertTrue(qc.check_text('opening', opening(True), player_role='hero')['ok'])
        self.assertFalse(qc.check_text('opening', opening(), player_role='hero')['ok'])

    def test_timeline_per_block_restart_is_allowed(self):
        report = qc.check_text('tlArc', timeline(1) + '\n' + timeline(3))
        self.assertTrue(report['ok'], report)
        self.assertEqual(report['blocks'], 2)

    def test_timeline_rejects_invalid_dates_duplicate_and_fake_sandbox(self):
        invalid = [timeline().replace('1月1日', '2月30日'),
                   timeline().replace('事件B:', '事件A:'),
                   timeline().replace('1月2日起', '1月0日起'),
                   timeline().replace('沙盒模式', '普通交接') + '\n<!-- 沙盒模式 -->',
                   timeline().replace('起 - ∞', ''),
                   timeline().replace('1月1日', '1月3日')]
        for body in invalid:
            with self.subTest(body=body):
                self.assertFalse(qc.check_text('timeline', body)['ok'])
        self.assertTrue(qc.check_text('timeline', timeline().replace('2000年1月1日', '纪元2000年1月1日'))['ok'])

    def test_each_setting_place_block_requires_own_heading(self):
        for key, body in [('setting', samples()['setting'] + '\n<设定_另一项>\n- 记录。\n</设定_另一项>'),
                          ('place', samples()['place'].replace('## 测试站台\n', ''))]:
            with self.subTest(key=key):
                self.assertFalse(qc.check_text(key, body)['ok'])
        alias = samples()['setting'].replace('设定_交接制度', '核心设定:交接制度')
        self.assertFalse(qc.check_text('setting', alias)['ok'])
        self.assertTrue(qc.check_text('setting', alias, mode='existing')['ok'])

    def test_pure_payload_rejects_config_head_fence_and_explanation(self):
        for body in ('【条目名】角色:测试\n' + character(), '```\n' + character() + '\n```',
                     '这是一张卡。\n' + character()):
            self.assertFalse(qc.check_text('charV2', body)['ok'])
        self.assertFalse(qc.check_text('status', status().replace('<status_format>', '解释文字\n<status_format>'))['ok'])

    def test_comments_do_not_forge_real_tags(self):
        self.assertFalse(qc.check_text('place', '<!-- <地点:假>## 假\n- 假</地点:假> -->')['ok'])
        body = character() + '\n<!-- <没有闭合character> -->'
        self.assertTrue(qc.check_text('charV2', body)['ok'])

    def test_status_every_field_colon_rule_nesting_and_level(self):
        invalid = [status().replace('❤️健康：', '❤️健康:'),
                   status().replace('📍位置', '位置'),
                   status().replace('规则:', '备注:', 1),
                   status().replace('🕰️时间', '🕰️等级'),
                   status().replace('</status_format>\n}}', '</status_format>\n多余说明\n}}'),
                   status().replace('<status_format>', '').replace('</status_format>', '')]
        for body in invalid:
            with self.subTest(body=body):
                self.assertFalse(qc.check_text('status', body)['ok'])

    def test_opening_counts_and_probabilities_use_selected_parameters(self):
        bundle = opening() + '\n---\n' + opening()
        self.assertTrue(qc.check_text('opening', bundle, expected_count=2)['ok'])
        self.assertFalse(qc.check_text('opening', bundle, expected_count=3)['ok'])
        self.assertFalse(qc.check_text('opening', opening().replace('概率 50%', '概率 40%', 1))['ok'])
        self.assertFalse(qc.check_text('opening', opening().replace('开始故事。', '开始故事。你冲下站台。'))['ok'])
        self.assertFalse(qc.check_text('opening', '<opening>\n随便开局\n</opening>')['ok'])

    def test_worldrule_subtypes_keep_adaptability(self):
        for variant in qc.CONTRACT['worldrule_variants']:
            with self.subTest(variant=variant):
                self.assertTrue(qc.check_text('worldrule', worldrule(variant), variant=variant)['ok'])
        self.assertFalse(qc.check_text('worldrule', worldrule().replace('- 通用词7 -> 本作词7', ''))['ok'])
        legacy = worldrule('money').replace('核心规则:物价锚定', 'Money_Rules_2000')
        self.assertFalse(qc.check_text('worldrule', legacy, variant='money')['ok'])
        self.assertTrue(qc.check_text('worldrule', legacy, variant='money', mode='existing')['ok'])

    def test_replacement_table_stops_at_next_section_and_keeps_prohibited_mapping(self):
        body = '## 词汇替换表\n| 原词 | 对应表达 |\n|---|---|\n'
        body += '\n'.join('| 词%d | 禁止出现 |' % i for i in range(8))
        body += '\n## 其他机制\n- A -> B\n'
        self.assertEqual(qc.replacement_count(body), 8)
        self.assertEqual(qc.replacement_count('## 其他机制\n' + '\n'.join('- A -> B' for _ in range(8))), 0)

    def test_topic_exact_triad_and_source(self):
        self.assertFalse(qc.check_text('topics', topics().replace('触发:', '触发情境:', 1))['ok'])
        self.assertFalse(qc.check_text('topics', topics().replace('[来源:原著]', '[来源:未知]'))['ok'])

    def test_combat_preserves_six_stage_extension(self):
        self.assertTrue(qc.check_text('战斗裁定', combat())['ok'])
        self.assertFalse(qc.check_text('combat', combat().replace('(Power_Check)', '(Power)'))['ok'])
        self.assertFalse(qc.check_text('combat', combat().replace('严禁无代价', '随意消耗'))['ok'])

    def test_custom_growth_is_reported_for_review_without_breaking_format(self):
        body = combat().replace('成长仅熟练度与关系，严禁新增能力。', '成长按作者已选的作品机制执行。')
        report = qc.check_text('combat', body)
        self.assertTrue(report['ok'], report)
        self.assertIn('combat_growth_choice', [finding['code'] for finding in report['issues']])

    def test_malformed_tags_fail_even_in_existing_mode(self):
        for mode in ('generated', 'existing'):
            self.assertFalse(qc.check_text('place', samples()['place'].replace('</地点:测试站台>', '</地点:其他>'), mode=mode)['ok'])

    def test_card_recognizes_only_supported_payloads_and_never_modifies(self):
        card = {'spec': 'chara_card_v3', 'data': {'name': '中性格式夹具', 'first_mes': opening(),
            'alternate_greetings': [opening()], 'character_book': {'entries': [
                {'content': character(), 'enabled': True, 'extensions': {'position': 4, 'depth': 0}},
                {'content': '{{format_message_variable::stat_data}}', 'comment': '变量列表'},
                {'content': '<核心规则:作者自定义>自有格式</核心规则:作者自定义>', 'comment': '作者规则'},
                {'content': '', 'enabled': False, 'comment': '角色:【复制本条】'}]}}}
        original = deepcopy(card)
        report = qc.check_card(card, mode='generated')
        self.assertTrue(report['ok'], report)
        self.assertEqual(len(report['not_checked']), 3)
        self.assertEqual(report['facts'], 'not_checked')
        self.assertEqual(card, original)

    def test_card_explicit_rule_subtype_does_not_weaken_default_check(self):
        card = {'data': {'name': 'fixture', 'character_book': {'entries': [
            {'content': worldrule('narrative')} ]}}}
        self.assertFalse(qc.check_card(card, mode='generated')['ok'])
        meta = {'entries': {'0': {'template_id': 'worldrule', 'variant': 'narrative'}}}
        self.assertTrue(qc.check_card(card, mode='generated', metadata=meta)['ok'])

    def test_unknown_only_card_reports_no_coverage_and_description_is_checked(self):
        card = {'data': {'name': 'fixture', 'character_book': {'entries': [
            {'content': 'author custom format'}]}}}
        report = qc.check_card(card)
        self.assertEqual(report['coverage'], 'none')
        self.assertIn('no_format_coverage', [item['code'] for item in report['issues']])
        card['data']['description'] = character().replace('性格特征:耐心,健忘,谨慎\n', '')
        self.assertFalse(qc.check_card(card, mode='generated')['ok'])

    def test_cli_is_read_only_and_exit_codes_are_meaningful(self):
        with tempfile.TemporaryDirectory(prefix='fusion-qc-') as temporary:
            root = Path(temporary)
            path = root / '角色正文.md'
            path.write_bytes(character().replace('\n', '\r\n').encode('utf-8'))
            before = hashlib.sha256(path.read_bytes()).hexdigest()
            with tempfile.TemporaryFile(mode='w+', encoding='utf-8') as output:
                command = [sys.executable, '-B', str(Path(qc.__file__)), '--type', 'charV2', '--file', str(path), '--json']
                done = subprocess.run(command, stdout=output, stderr=output, env=dict(os.environ, PYTHONIOENCODING='utf-8'))
                output.seek(0)
                self.assertEqual(done.returncode, 0)
                self.assertEqual(json.load(output)['facts'], 'not_checked')
            self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), before)
            path.write_text('<角色character>\n</角色character>', encoding='utf-8')
            with tempfile.TemporaryFile() as output:
                done = subprocess.run(command, stdout=output, stderr=output)
            self.assertEqual(done.returncode, 1)


if __name__ == '__main__':
    unittest.main()
