# -*- coding: utf-8 -*-
"""融合版只读格式自检；不改正文，不联网，不把结构通过当作事实已核验。"""
import argparse
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
CONTRACT = json.loads((ROOT / '规范' / '格式契约.json').read_text(encoding='utf-8'))
ALIASES = {alias: key for key, value in CONTRACT['templates'].items()
           for alias in [key, *value.get('aliases', [])]}


def no_comments(text):
    return re.sub(r'<!--[\s\S]*?-->', '', text)


def issue(items, mode, code, message, location='', style=False, level='error'):
    if style and mode == 'existing' and level == 'error':
        level = 'warning'
    items.append({'level': level, 'code': code, 'message': message, 'location': location})


def blocks(text, pattern, items, mode, *, outside=True, separators=False):
    """仅作配对和切块，不用 XML 修复器改变带中文/冒号的原文标签。"""
    clean = no_comments(text)
    opened = None
    found, spans = [], []
    for token in re.finditer(r'<(/?)([^<>/\r\n]+)>', clean):
        name = token.group(2)
        if not re.fullmatch(pattern, name):
            continue
        if not token.group(1):
            if opened:
                issue(items, mode, 'nested_tag', '同类成品标签嵌套或上一块未闭合', name)
            opened = (name, token.start(), token.end())
        elif not opened or opened[0] != name:
            issue(items, mode, 'tag_mismatch', '开闭标签不匹配', name)
        else:
            name, start, body_start = opened
            body = clean[body_start:token.start()]
            if not body.strip():
                issue(items, mode, 'empty_block', '标签内没有正文', name)
            found.append((name, body, clean[start:token.end()]))
            spans.append((start, token.end()))
            opened = None
    if opened:
        issue(items, mode, 'unclosed_tag', '标签未闭合', opened[0])
    if not found:
        issue(items, mode, 'missing_tag', '没有完整的目标成品标签')
    if outside and found:
        remainder, cursor = [], 0
        for start, end in spans:
            remainder.append(clean[cursor:start])
            cursor = end
        remainder.append(clean[cursor:])
        residue = ''.join(remainder)
        if separators:
            residue = re.sub(r'^\s*---\s*$', '', residue, flags=re.M)
        if residue.strip():
            issue(items, mode, 'payload_contamination', '正文混入了配置头、解释、围栏或其他成品之外的文字', style=True)
    return found


def field_value(body, field):
    match = re.search(r'^\s*' + re.escape(field) + r'\s*:([^\r\n]*)', body, re.M)
    return match.group(1).strip() if match else None


def rank_letter(value):
    total = 0
    for character in value:
        total = total * 26 + ord(character) - 64
    return total


def date_value(year, month, day):
    y, m, d = int(year), int(month), int(day)
    days = [31, 29 if y % 4 == 0 and (y % 100 != 0 or y % 400 == 0) else 28,
            31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
    if not 1 <= m <= 12 or not 1 <= d <= days[m - 1]:
        return None
    return y * 10000 + m * 100 + d


def replacement_count(body):
    count, in_table, seen_header = 0, False, False
    for line in body.splitlines():
        if re.search(r'词汇.*(?:替换|对照)|替换.*(?:词汇|表)', line):
            in_table, seen_header = True, False
            continue
        if in_table and re.match(r'^\s*#{1,6}\s+', line):
            in_table = False
        if in_table and re.match(r'^\s*(?:[-*]|\d+[.、)])\s*\S', line) and re.search(r'→|⇒|=>|->|替换为|改称为', line):
            count += 1
        elif in_table and line.lstrip().startswith('|'):
            if re.fullmatch(r'[\s|:\-]+', line):
                continue
            if not seen_header:
                seen_header = True
                continue
            if len([cell for cell in line.split('|') if cell.strip()]) >= 2:
                count += 1
        elif in_table and re.match(r'^\s*#{1,6}\s+', line):
            in_table = False
    return count


def infer_variant(tag):
    if re.search(r'物价|货币|Money_Rules', tag):
        return 'money'
    if '时代锚定' in tag:
        return 'era'
    if re.search(r'过滤|校验|Worldview_Boundary', tag):
        return 'filter'
    return 'combined'


def check_text(template_id, text, *, variant=None, mode='generated', expected_count=None, player_role='new'):
    key = ALIASES.get(template_id)
    items = []
    if key is None:
        issue(items, mode, 'unknown_template', '未知模板，不把未检查当作通过', template_id)
        return result(template_id, items, 0)
    if not isinstance(text, str) or not text.strip():
        issue(items, mode, 'empty_text', '成品正文为空或不是文字')
        return result(key, items, 0)
    clean = no_comments(text)
    if '```' in clean:
        issue(items, mode, 'code_fence', '成品正文不能带 Markdown 代码围栏', style=True)
    if '【待补】' in text or '【待核】' in text:
        issue(items, mode, 'pending_fact', '含待补/待核事实，不能交付为事实已核验', level='warning')
    kind = CONTRACT['templates'][key]['kind']
    found = []
    if kind == 'character':
        found = blocks(text, r'[^<>/\r\n]+character', items, mode)
        if len(found) != (expected_count or 1):
            issue(items, mode, 'character_count', '本件应只生成选定的一位角色；批量应逐件保存', style=True)
        for tag, body, _ in found:
            positions = []
            for name in CONTRACT['character_fields']:
                hits = list(re.finditer(r'^\s*' + re.escape(name) + r'\s*:', body, re.M))
                if len(hits) != 1:
                    issue(items, mode, 'character_field', '必填字段缺失或重复：' + name, tag, style=True)
                elif name not in ('行为与表达特征', '心理模型', '对话范例') and not field_value(body, name):
                    issue(items, mode, 'empty_field', '字段没有内容：' + name, tag, style=True)
                if hits:
                    positions.append(hits[0].start())
                if re.search(r'^\s*' + re.escape(name) + r'\s*：', body, re.M):
                    issue(items, mode, 'character_colon', '角色字段要求半角冒号：' + name, tag, style=True)
            if positions != sorted(positions):
                issue(items, mode, 'character_order', '字段顺序应与完整 v2 一致', tag, style=True)
            psychology = re.search(r'^\s*心理模型\s*:([\s\S]*?)(?=^\s*对话范例\s*:|\Z)', body, re.M)
            slots = re.findall(r'^\s*-\s*([^:\r\n]+)\s*:', psychology.group(1) if psychology else '', re.M)
            if [slot.strip() for slot in slots] != CONTRACT['psychology_slots']:
                issue(items, mode, 'psychology_slots', '心理模型只含顺序完整的 Trauma/Defense/Trigger/Need 四槽', tag, style=True)
            if player_role == 'new' and '{{user}}' in body:
                issue(items, mode, 'player_binding', '外来玩家模式不把角色关系自动绑定 {{user}}', tag, style=True)
            # 这是排版约束，不声称能够用正则核实人物事实或原作台词。
            dialogue = body.split('对话范例:', 1)[-1]
            if '对话范例:' in body and len(re.findall(r'^\s*[“"「].+?[”"」]\s*$', dialogue, re.M)) < 3:
                issue(items, mode, 'dialogue_count', '默认至少三句台词；定制数量需人工按元信息核对', tag, level='warning')
    elif kind == 'timeline':
        found = blocks(text, 'world_timeline', items, mode)
        for tag, body, _ in found:
            lines = [line for line in body.splitlines() if line.strip()]
            last_date, last_rank, seen = None, None, set()
            event_lines = [line for line in lines if re.match(r'^\s*-\s*事件', line)]
            if len(event_lines) < 2:
                issue(items, mode, 'timeline_density', '至少需要一个剧情事件和一个沙盒收尾', tag, style=True)
            for index, line in enumerate(event_lines):
                match = re.match(r'^\s*-\s*事件\s*([A-Z]+)(\d*)\s*:\s*(.*?)\s*[（(]\s*[^()（）\d]{0,12}(\d{1,6})年(\d{1,2})月(\d{1,2})日([^()（）]*)[)）](.*)$', line)
                if not match:
                    issue(items, mode, 'event_format', '事件缺半角冒号、编号或完整日期：' + line[:90], tag)
                    continue
                letter, suffix, title, year, month, day, date_tail, tail = match.groups()
                event_id = letter + suffix
                if index == 0 and letter != 'A':
                    issue(items, mode, 'event_start', '每个独立时间线区块从 A 或 A1 开始', tag, style=True)
                order = (rank_letter(letter), int(suffix or 0))
                if event_id in seen:
                    issue(items, mode, 'event_duplicate', '事件编号重复：' + event_id, tag)
                elif last_rank is not None and order <= last_rank:
                    issue(items, mode, 'event_order', '事件编号未递增：' + event_id, tag)
                seen.add(event_id)
                last_rank = order
                date = date_value(year, month, day)
                if date is None:
                    issue(items, mode, 'invalid_date', '事件日期无效：' + event_id, tag)
                elif last_date is not None and date < last_date:
                    issue(items, mode, 'date_reversal', '日期回退：' + event_id, tag)
                if date is not None:
                    last_date = date
                if title.strip() == '沙盒模式':
                    if index != len(event_lines) - 1 or not re.fullmatch(r'\s*起\s*[-–]\s*∞\s*', date_tail):
                        issue(items, mode, 'sandbox_format', '沙盒模式只能在末事件，以“日期起 - ∞”收尾', tag)
                elif not tail.lstrip().startswith(':') or not tail.lstrip()[1:].strip():
                    issue(items, mode, 'event_body', '剧情事件缺冒号后的事件锚点', tag, style=True)
            if not event_lines or not re.match(r'^\s*-\s*事件\s*[A-Z]+\d*\s*:\s*沙盒模式\s*[（(]', event_lines[-1]):
                issue(items, mode, 'sandbox_last', '最后一条事件必须是沙盒模式，不能只在注释里提到', tag)
            if lines and event_lines and lines[-1] != event_lines[-1]:
                issue(items, mode, 'timeline_tail', '沙盒收尾之后不能另接正文', tag, style=True)
    elif kind in ('setting', 'place'):
        pattern = r'(?:设定_[^<>/]+|核心设定[:：][^<>/]+)' if kind == 'setting' else r'地点[:：][^<>/]+'
        found = blocks(text, pattern, items, mode)
        for tag, body, _ in found:
            if kind == 'setting' and not tag.startswith('设定_'):
                issue(items, mode, 'setting_shell', '新设定使用 <设定_名称>，旧标签只作导入兼容', tag, style=True)
            if not re.search(r'^\s*##\s+\S', body, re.M):
                issue(items, mode, 'section_heading', '每个成品块都需要带空格的 ## 标题', tag, style=True)
            if not re.search(r'^\s*-\s+\S', body, re.M):
                issue(items, mode, 'section_list', '每个成品块需要条目式正文', tag, style=True)
    elif kind == 'opening':
        found = blocks(text, 'opening', items, mode, separators=True)
        if expected_count is not None and len(found) != expected_count:
            issue(items, mode, 'opening_count', '开场数量与本次选择不一致', style=True)
        for index, (tag, body, block) in enumerate(found):
            # 注释只作为配置文本读取；不执行其中的任何内容。
            original = list(re.finditer(r'<opening>([\s\S]*?)</opening>', text))[index].group(1)
            for label in ('说明', '时间'):
                if not re.search(label + r'\s*[:：]', body):
                    issue(items, mode, 'opening_metadata', '开场缺“' + label + '”', tag, style=True)
            if '[随机开始]' not in body:
                issue(items, mode, 'opening_prompt', '开场正文必须停在 [随机开始] 提示', tag, style=True)
            elif body.split('[随机开始]', 1)[1].strip() not in ('开始故事。', '开始故事', '。', ''):
                issue(items, mode, 'opening_after_prompt', '开始提示后不能替玩家继续写第一幕', tag, style=True)
            comments = '\n'.join(re.findall(r'<!--([\s\S]*?)-->', original))
            for needed in ('Location Pool', 'Spawn Roulette'):
                if needed not in comments:
                    issue(items, mode, 'opening_instructions', '隐藏配置缺 ' + needed, tag, style=True)
            if player_role == 'new' and 'Identity Pool' not in comments:
                issue(items, mode, 'identity_pool', '外来玩家默认需要身份池', tag, style=True)
            if player_role == 'hero' and 'Identity Pool' in comments:
                issue(items, mode, 'hero_identity', '替代主角时不再随机抽取玩家身份', tag, style=True)
            pools = list(re.finditer(r'\[([^\]\r\n]*?\bPool)\]', comments))
            for pool_index, pool in enumerate(pools):
                part = comments[pool.end():pools[pool_index + 1].start() if pool_index + 1 < len(pools) else len(comments)].split('[Spawn Roulette]', 1)[0]
                rows = [row for row in part.splitlines() if re.match(r'^\s*\d+[.、)]', row)]
                chances = [re.search(r'(?:概率\s*)?(\d+(?:\.\d+)?)\s*%', row) for row in rows]
                weighted = 'Identity' not in pool.group(1) or any(chances)
                if weighted and (not rows or not all(chances)):
                    issue(items, mode, 'pool_probability', '概率池每一项都需显式概率：' + pool.group(1), tag, style=True)
                elif weighted:
                    values = [float(match.group(1)) for match in chances]
                    if any(value < 0 or value > 100 for value in values) or abs(sum(values) - 100) > 0.000001:
                        issue(items, mode, 'pool_total', '每个概率池独立合计 100%：' + pool.group(1), tag, style=True)
            if not pools:
                issue(items, mode, 'missing_pools', '没有可识别的随机池', tag, style=True)
            for pattern, label in ((r'嗅觉|气味|感官', '感官'), (r'时代|年代|科技', '时代校验'), (r'禁止|不得', '开场禁令')):
                if not re.search(pattern, comments):
                    issue(items, mode, 'spawn_rule', 'Spawn Roulette 缺' + label, tag, style=True)
    elif kind in ('status', 'combat'):
        variable, outer = ('status_format', 'status_format') if kind == 'status' else ('combat_driver', 'combat_driver')
        if not re.match(r'^\s*\{\{setvar::' + variable + r'::', text) or not text.rstrip().endswith('}}'):
            issue(items, mode, 'setvar_shell', '缺少完整的 {{setvar::' + variable + '::…}} 外壳')
        wrapped = re.sub(r'^\s*\{\{setvar::' + variable + r'::', '', text, count=1)
        if wrapped.rstrip().endswith('}}'):
            wrapped = wrapped.rstrip()[:-2]
        found = blocks(wrapped, outer, items, mode)
        if len(found) != 1:
            issue(items, mode, 'single_wrapper', '本件必须只有一层完整的目标包装', outer)
        if kind == 'status':
            inner = blocks(text, 'status', items, mode, outside=False)
            if len(inner) != 1:
                issue(items, mode, 'status_count', '状态栏必须只有一个 <status> 模板')
            if found and inner and inner[0][2] not in found[0][1]:
                issue(items, mode, 'status_nesting', 'status 必须位于 status_format 内')
            if '不要输出 CSS/HTML 样式。请严格按照以下 XML 格式输出：' not in clean:
                issue(items, mode, 'status_instruction', '缺固定的状态栏输出提示', style=True)
            if inner:
                # 从原文本读取字段行及行末注释，不能用另一行的通用注释冒充每字段规则。
                raw_body = re.search(r'<status>([\s\S]*?)</status>', text)
                rows = [line.strip() for line in raw_body.group(1).splitlines() if line.strip()] if raw_body else []
                if not 6 <= len(rows) <= 11:
                    issue(items, mode, 'status_count_default', '默认 6–11 字段；超出时按本次定制元信息人工核对', level='warning')
                for line in rows:
                    label = re.split(r'[:：]', line, maxsplit=1)[0]
                    if '：' not in line or ':' in line.split('<!--', 1)[0]:
                        issue(items, mode, 'status_colon', '状态字段使用全角冒号：' + label, style=True)
                    if line and (line[0].isascii() or '\u4e00' <= line[0] <= '\u9fff'):
                        issue(items, mode, 'status_emoji', '标准文字状态栏字段以 emoji 开头：' + label, style=True)
                    if not re.search(r'<!--\s*规则\s*[:：]\s*\S[\s\S]*?-->', line):
                        issue(items, mode, 'status_field_rule', '每个字段都要有规则注释：' + label, style=True)
                    if re.search(r'等级|经验值|\bEXP\b|\bLV\b|\bLevel\b', label, re.I):
                        issue(items, mode, 'level_field', '文字状态栏禁止等级或 EXP 字段')
        else:
            stages = re.findall(r'━━\s*(\d+)\.[^\r\n]*?\((Init|Power_Check|Analysis|Calculation|Utility|Result)\)', clean)
            if stages != [(str(i), value) for i, value in enumerate(CONTRACT['combat_stages'], 1)]:
                issue(items, mode, 'combat_stages', '六段编号、顺序和英文标识必须完整；中文段名可适配作品', style=True)
            for needle in ('无', '严禁无代价', '成长'):
                if needle not in text:
                    issue(items, mode, 'combat_rule', '缺少裁定规则：' + needle, style=True)
            if not all(needle in text for needle in ('熟练度', '关系', '严禁新增能力')):
                issue(items, mode, 'combat_growth_choice', '成长规则偏离默认锁，须按明确的作品依据和定制记录人工核对', level='warning')
    elif kind == 'worldrule':
        found = blocks(text, r'(?:核心规则[:：][^<>/]+|Worldview_Boundary_and_Filter|时代锚定|Narrative_and_Dialogue_Standard|Money_Rules_[^<>/]+)', items, mode)
        for tag, body, _ in found:
            current = variant or infer_variant(tag)
            if current not in CONTRACT['worldrule_variants']:
                issue(items, mode, 'rule_variant', '未知规则子型，不强套默认规则', tag)
                continue
            if not tag.startswith('核心规则:'):
                issue(items, mode, 'rule_shell', '新规则统一使用 <核心规则:类型> 外壳', tag, style=True)
            if not re.search(r'^\s*##\s+\S', body, re.M):
                issue(items, mode, 'rule_heading', '规则按带空格的 ## 标题分节', tag, style=True)
            if current in ('combined', 'filter'):
                count = replacement_count(body)
                if count < 8:
                    issue(items, mode, 'word_table', '本规则子型词汇替换不足 8 项，识别到 ' + str(count), tag, style=True)
                elif count > 12:
                    issue(items, mode, 'word_table_default', '默认 8–12 项；超出时按定制记录核对', tag, level='warning')
            if current in ('combined', 'filter', 'era', 'narrative') and not re.search(r'禁止|不得|不允许', body):
                issue(items, mode, 'concrete_prohibition', '规则需有可执行的禁止条款', tag, style=True)
            if current == 'combined':
                for pattern, label in ((r'时代|年代', '年代基准'), (r'语言|称谓|对白|语音', '语言称谓'), (r'外部|跨界|体系隔离|其他作品', '外部体系拦截')):
                    if not re.search(pattern, body):
                        issue(items, mode, 'combined_rule', '合并规则缺' + label, tag, style=True)
            if current == 'money' and not re.search(r'货币|币种', body):
                issue(items, mode, 'money_currency', '物价规则缺货币与地区/年代锚定', tag, style=True)
    elif kind == 'topics':
        found = blocks(text, 'easter_eggs', items, mode)
        for tag, body, _ in found:
            for heading in ('使用规则', '话题池'):
                if not re.search(r'^\s*##\s+' + heading, body, re.M):
                    issue(items, mode, 'topics_heading', '话题池缺分节：' + heading, tag, style=True)
            starts = list(re.finditer(r'^\s*-\s*\[来源\s*[:：]\s*(原著|衍生|自创)\]', body, re.M))
            declared = re.findall(r'^\s*-\s*\[来源\s*[:：][^\]\r\n]*\]', body, re.M)
            if len(declared) != len(starts):
                issue(items, mode, 'topic_source_value', '话题来源只能是原著、衍生或自创，不能跳过未知来源条目', tag, style=True)
            if not starts:
                issue(items, mode, 'topic_source', '每条话题必须标原著/衍生/自创来源', tag, style=True)
            for index, start in enumerate(starts):
                part = body[start.end():starts[index + 1].start() if index + 1 < len(starts) else len(body)]
                for field in ('触发', '呈现', '延伸'):
                    if not re.search(r'(?<![\w])' + field + r'\s*[:：]\s*\S', part):
                        issue(items, mode, 'topic_field', '第 %d 条话题缺精确字段 %s:' % (index + 1, field), tag, style=True)
            if not re.search(r'\d+\s*[~～–-]\s*\d+\s*回合', body):
                issue(items, mode, 'topic_frequency', '使用规则缺本次选定的回合频率', tag, style=True)
            if not re.search(r'沉底|不二次|不接.*(?:过去|推销)', body):
                issue(items, mode, 'topic_sink', '使用规则缺玩家不接时沉底的约束', tag, style=True)
    return result(key, items, len(found))


def result(template_id, items, count):
    return {'template': template_id, 'ok': not any(item['level'] == 'error' for item in items),
            'blocks': count, 'issues': items, 'facts': 'not_checked',
            'scope': 'format_only', 'contract_version': CONTRACT['contract_version']}


def detect_template(text):
    clean = no_comments(text)
    for key, pattern in (
        ('charV2', r'<[^<>/\r\n]+character>'), ('tlTVD', r'<world_timeline>'),
        ('setting', r'<(?:设定_|核心设定[:：])'), ('place', r'<地点[:：]'),
        ('combat', r'\{\{setvar::combat_driver::|<combat_driver>'),
        ('status', r'\{\{setvar::status_format::|<status_format>|<status>'),
        ('topics', r'<easter_eggs>'),
        ('worldrule', r'<(?:核心规则[:：](?:叙述与语言规范|世界观校验|世界观过滤|时代锚定|物价锚定)|Worldview_Boundary_and_Filter|Narrative_and_Dialogue_Standard|时代锚定>|Money_Rules_)')):
        if re.search(pattern, clean):
            return key
    return None


def check_card(card, mode='existing', metadata=None):
    checks, items, unchecked = [], [], []
    metadata = metadata if isinstance(metadata, dict) else {}
    declared_entries = metadata.get('entries', {})
    if not isinstance(declared_entries, dict):
        declared_entries = {}
    player = metadata.get('player', {})
    selected_role = player.get('role') if isinstance(player, dict) else None
    if not isinstance(card, dict) or not isinstance(card.get('data'), dict):
        issue(items, mode, 'card_shape', '角色卡缺 data 对象')
        return {**result('card', items, 0), 'checks': checks, 'not_checked': unchecked}
    data = card['data']
    if not isinstance(data.get('name'), str) or not data.get('name'):
        issue(items, mode, 'card_name', '角色卡缺有效 data.name')
    book = data.get('character_book', {})
    entries = book.get('entries', []) if isinstance(book, dict) else None
    if isinstance(entries, dict):
        entries = list(entries.values())
    if not isinstance(entries, list):
        issue(items, mode, 'book_shape', 'character_book.entries 不是有效条目集合')
        entries = []
    for index, entry in enumerate(entries):
        location = 'entries[%d]' % index
        if not isinstance(entry, dict) or not isinstance(entry.get('content', ''), str):
            issue(items, mode, 'entry_shape', '条目或 content 类型错误', location)
            continue
        content = entry.get('content', '')
        comment = entry.get('comment', '')
        disabled = entry.get('enabled') is False or entry.get('disable') is True
        if (not content.strip() and re.search(r'【.+[:：](?:起始|结尾)】', str(comment))) or '清空局部变量' in str(comment):
            continue
        if disabled and '复制本条' in str(comment):
            unchecked.append({'location': location, 'reason': 'disabled_placeholder'})
            continue
        options = declared_entries.get(str(index), {})
        options = options if isinstance(options, dict) else {}
        kind = options.get('template_id') or detect_template(content)
        if kind is None:
            unchecked.append({'location': location, 'comment': comment, 'reason': 'custom_or_module_format'})
            continue
        checked = check_text(kind, content, variant=options.get('variant'), mode=mode,
                             player_role=options.get('player_role') or selected_role or 'hero')
        checks.append({'location': location, 'comment': comment, **checked})
        for finding in checked['issues']:
            items.append({**finding, 'location': location + (':' + finding['location'] if finding['location'] else '')})
    description = data.get('description', '')
    if description:
        kind = detect_template(description) if isinstance(description, str) else None
        if kind:
            checked = check_text(kind, description, mode=mode, player_role='hero')
            checks.append({'location': 'data.description', **checked})
            items.extend({**finding, 'location': 'data.description'} for finding in checked['issues'])
        else:
            unchecked.append({'location': 'data.description', 'reason': 'custom_or_module_format'})
    greetings = data.get('alternate_greetings', [])
    if not isinstance(greetings, list):
        issue(items, mode, 'greetings_type', 'alternate_greetings 必须是数组')
        greetings = []
    for index, text in enumerate([data.get('first_mes', ''), *greetings]):
        if not text:
            continue
        checked = check_text('opening', text, mode=mode, player_role='hero' if 'Identity Pool' not in str(text) else 'new')
        checks.append({'location': 'greetings[%d]' % index, **checked})
        items.extend({**finding, 'location': 'greetings[%d]' % index} for finding in checked['issues'])
    coverage = 'none' if not checks else ('partial' if unchecked else 'recognized_payloads')
    if not checks:
        issue(items, mode, 'no_format_coverage', '未识别到可套用的成品，不可报告为全卡格式合格', level='warning')
    return {**result('card', items, sum(check['blocks'] for check in checks)), 'checks': checks,
            'not_checked': unchecked, 'coverage': coverage,
            'player_context': selected_role or 'not_checked'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument('--file', type=Path, help='只读的纯成品正文')
    source.add_argument('--card', type=Path, help='只读的角色卡 JSON')
    parser.add_argument('--type', dest='template_id', help='模板 ID 或中文别名；--file 时必填')
    parser.add_argument('--variant', choices=CONTRACT['worldrule_variants'])
    parser.add_argument('--mode', choices=['generated', 'existing'], default=None,
                        help='新生成严格检查；旧卡只将样式差异列警告，坏标签等仍报错')
    parser.add_argument('--expected-count', type=int, help='按本次菜单选择核对开场或批量数量')
    parser.add_argument('--player-role', choices=['new', 'hero'], default='new')
    parser.add_argument('--meta', type=Path, help='本次选择的旁侧JSON；全卡entries以数组下标声明template_id/variant')
    parser.add_argument('--json', action='store_true', help='输出机器可读报告')
    args = parser.parse_args()
    if args.expected_count is not None and args.expected_count < 1:
        parser.error('--expected-count 必须大于 0')
    if args.file and not args.template_id:
        parser.error('--file 必须指定 --type')
    try:
        metadata = json.loads(args.meta.read_text(encoding='utf-8-sig')) if args.meta else {}
        if not isinstance(metadata, dict):
            raise ValueError('旁侧元信息必须是JSON对象')
        if args.card:
            if metadata.get('card_sha256'):
                import hashlib
                if hashlib.sha256(args.card.read_bytes()).hexdigest() != metadata['card_sha256']:
                    raise ValueError('元信息卡哈希不匹配，不能使用过期的子型选择')
            checked = check_card(json.loads(args.card.read_text(encoding='utf-8-sig')), args.mode or 'existing', metadata)
        else:
            # newline='' 保留 CRLF，仅做只读匹配，不重写输入。
            with args.file.open(encoding='utf-8-sig', newline='') as stream:
                checked = check_text(args.template_id, stream.read(), variant=args.variant,
                                     mode=args.mode or 'generated', expected_count=args.expected_count,
                                     player_role=args.player_role)
    except (OSError, ValueError, TypeError) as exc:
        parser.exit(2, '输入错误：%s\n' % exc)
    if args.json:
        print(json.dumps(checked, ensure_ascii=False, indent=2))
    else:
        print('格式检查：' + ('未覆盖可识别成品' if checked.get('coverage') == 'none' else ('已检查范围通过' if checked['ok'] else '未通过')))
        for finding in checked['issues']:
            print('[%s] %s %s' % (finding['level'], finding['location'], finding['message']))
        if checked.get('not_checked'):
            print('另有 %d 项自定义/模块/停用占位内容未套用通用模板检查，按其模块另验。' % len(checked['not_checked']))
        print('事实核验：本工具未执行，须另有实际搜索及打开来源记录。输入未改写。')
    return 0 if checked['ok'] else 1


if __name__ == '__main__':
    sys.exit(main())
