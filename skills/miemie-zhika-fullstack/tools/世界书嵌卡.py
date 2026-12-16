# -*- coding: utf-8 -*-
"""世界书 JSON（原生 / ccv3 条目）转为带内嵌世界书的角色卡 JSON / PNG。

用法：
    python -B 世界书嵌卡.py <世界书.json> [--name 卡名] [--greeting 开场白.txt ...] [-i 立绘.png] [-o 输出.png]

也可传入已有角色卡容器；保留其余卡字段，再归一化 character_book.entries。
JSON 写入当前目录的 <卡名>.json；PNG 默认同名，或由 -o 指定。
导入：角色管理 → 导入，确认内嵌世界书提示；没有提示时用
更多 → 导入角色卡的世界书；仍未绑定时用 更多 → 链接到世界书。
"""
import argparse
import base64
from copy import deepcopy
import io
import json
import os
import sys

from card_png import embed_png, make_placeholder_png

POS_MAP = {i: 'before_char' if i == 0 else 'after_char' for i in range(8)}
POS_NUM = {'before_char': 0, 'after_char': 1, 'before_an': 2, 'after_an': 3, 'at_depth': 4}
NATIVE_EXT_MAP = {
    'excludeRecursion': 'exclude_recursion',
    'preventRecursion': 'prevent_recursion',
    'displayIndex': 'display_index',
    'groupOverride': 'group_override',
    'groupWeight': 'group_weight',
    'scanDepth': 'scan_depth',
    'matchWholeWords': 'match_whole_words',
    'caseSensitive': 'case_sensitive',
    'useGroupScoring': 'use_group_scoring',
    'automationId': 'automation_id',
    'outletName': 'outlet_name',
    'delayUntilRecursion': 'delay_until_recursion',
    'matchPersonaDescription': 'match_persona_description',
    'matchCharacterDescription': 'match_character_description',
    'matchCharacterPersonality': 'match_character_personality',
    'matchCharacterDepthPrompt': 'match_character_depth_prompt',
    'matchScenario': 'match_scenario',
    'matchCreatorNotes': 'match_creator_notes',
    'ignoreBudget': 'ignore_budget',
}
NATIVE_EXT_SAME = (
    'position', 'depth', 'probability', 'useProbability', 'selectiveLogic',
    'group', 'role', 'vectorized', 'sticky', 'cooldown', 'delay', 'triggers',
)
EXT_FIELDS = tuple(NATIVE_EXT_MAP) + NATIVE_EXT_SAME
NATIVE_MARKERS = ('key', 'keysecondary', 'order', 'disable', 'uid')
IMPORT_GUIDE = (
    '导入流程：角色管理 → 导入，勿直接拷入 characters 目录；确认内嵌世界书提示。\n'
    '没有提示：更多 → 导入角色卡的世界书；仍未绑定：更多 → 链接到世界书。'
)


def _first_non_null(*values):
    return next((value for value in values if value is not None), None)


def _truthy(value):
    """与软件的 !!value 一致：JSON 的空数组 / 空对象也为真。"""
    if isinstance(value, (list, dict)):
        return True
    return bool(value)


def _array_field(value):
    if isinstance(value, list):
        return deepcopy(value)
    if value is None or value == '':
        return []
    if isinstance(value, bool):
        value = 'true' if value else 'false'
    elif isinstance(value, dict):
        value = '[object Object]'
    return [str(value)]


def convert_entry(value, idx=0):
    """按实际字段归一化条目；保留未知字段，不从 originalData 取值。"""
    if not isinstance(value, dict):
        raise ValueError('世界书第 %d 条不是对象' % (idx + 1))
    e = deepcopy(value)
    native = any(key in e for key in NATIVE_MARKERS)
    ext = deepcopy(e['extensions']) if isinstance(e.get('extensions'), dict) else {}
    for camel, snake in NATIVE_EXT_MAP.items():
        if camel in ext:
            if snake not in ext:
                ext[snake] = ext[camel]
            del ext[camel]
        if native and camel in e:
            ext[snake] = deepcopy(e[camel])
    for key in NATIVE_EXT_SAME:
        if native and key in e:
            ext[key] = deepcopy(e[key])

    position = _first_non_null(ext.get('position'), e.get('position'), 1)
    if isinstance(position, (int, float)) and not isinstance(position, bool):
        position_number = position
    elif isinstance(position, str):
        position_number = 4 if position == '@Depth' else POS_NUM.get(position, 1)
    else:
        position_number = 1
    e['position'] = 'before_char' if position_number == 0 else 'after_char'
    ext['position'] = position_number
    e['id'] = _first_non_null(e.get('id'), e.get('uid'), idx + 1)
    e['keys'] = _array_field(_first_non_null(e.get('keys'), e.get('key')))
    e['secondary_keys'] = _array_field(_first_non_null(e.get('secondary_keys'), e.get('keysecondary')))
    e['comment'] = _first_non_null(e.get('comment'), '')
    if 'content' not in e:
        e['content'] = ''
    if not isinstance(e['content'], str):
        raise ValueError('世界书第 %d 条 content 不是文字，未做有损转换' % (idx + 1))
    e['constant'] = _truthy(e.get('constant'))
    e['selective'] = _truthy(e['selective']) if 'selective' in e else True
    e['insertion_order'] = _first_non_null(e.get('insertion_order'), e.get('order'), 100)
    e['enabled'] = _truthy(e['enabled']) if 'enabled' in e else not _truthy(e.get('disable'))
    e['use_regex'] = _truthy(_first_non_null(e.get('use_regex'), e.get('useRegex')))
    e['extensions'] = ext
    for key in ('key', 'keysecondary', 'order', 'disable', 'uid', 'useRegex',
                *NATIVE_EXT_MAP, *(k for k in NATIVE_EXT_SAME if k != 'position')):
        e.pop(key, None)
    return e


def entries_from_book(book):
    """只读取当前 entries；数字索引按原生导出顺序，其余键保持 JSON 顺序。"""
    if not isinstance(book, dict):
        raise ValueError('世界书不是对象')
    raw = book.get('entries')
    if isinstance(raw, dict):
        try:
            keys = sorted(raw, key=int)
        except (ValueError, TypeError):
            keys = list(raw)
        return [raw[key] for key in keys]
    if isinstance(raw, list):
        return raw
    raise ValueError('JSON 里没有有效的 entries——请使用世界书或带内嵌世界书的角色卡')


def _source_book(source):
    if isinstance(source, dict):
        if 'entries' in source:
            return source
        data = source.get('data')
        if isinstance(data, dict) and isinstance(data.get('character_book'), dict):
            return data['character_book']
    raise ValueError('JSON 里没有 entries 或 data.character_book')


def read_worldbook(path):
    with io.open(path, encoding='utf-8-sig') as stream:
        source = json.load(stream)
    return entries_from_book(_source_book(source))


def make_card(source, name=None, greetings=None):
    """转换当前世界书；已有角色卡的容器、卡字段和书元数据继续保留。"""
    book = deepcopy(_source_book(source))
    items = entries_from_book(book)
    entries = [convert_entry(entry, i) for i, entry in enumerate(items)]
    if 'entries' not in source and isinstance(source.get('data'), dict):
        card = deepcopy(source)
        if name is not None:
            card['data']['name'] = name
    else:
        card = {'spec': 'chara_card_v3', 'spec_version': '3.0', 'data': {
            'name': name or '未命名卡', 'description': '', 'personality': '', 'scenario': '',
            'first_mes': '', 'mes_example': '', 'creator_notes': '由咩咩制卡·世界书嵌卡生成',
            'system_prompt': '', 'post_history_instructions': '', 'alternate_greetings': [],
            'tags': ['咩咩制卡'], 'creator': '', 'character_version': '1.0', 'extensions': {},
        }}
    # originalData 是导出器保存的历史快照，不是当前世界书，也不嵌入新卡。
    book.pop('originalData', None)
    book['entries'] = entries
    if book.get('name') is None:
        book['name'] = card['data'].get('name', '') + '世界书'
    card['data']['character_book'] = book
    if greetings is not None:
        if not all(isinstance(greeting, str) for greeting in greetings):
            raise ValueError('开场白必须是文字')
        card['data']['first_mes'] = greetings[0] if greetings else ''
        card['data']['alternate_greetings'] = list(greetings[1:])
    return card


def main():
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(errors='backslashreplace')
    ap = argparse.ArgumentParser(
        description='世界书 → 带内嵌世界书的角色卡 JSON / PNG', epilog=IMPORT_GUIDE)
    ap.add_argument('book', help='世界书 JSON（原生 / ccv3），或已有内嵌世界书的角色卡')
    ap.add_argument('--name', help='卡名（缺省保留已有卡名，或取文件名）')
    ap.add_argument('--greeting', action='append', default=[], help='开场白文本文件；第1个为主开场，其余为备选，保留原换行及空白')
    ap.add_argument('-i', '--image', help='立绘 PNG（缺省纯色占位图）')
    ap.add_argument('-o', '--output', help='输出 PNG 路径（缺省当前目录与卡名同名）')
    args = ap.parse_args()
    try:
        with io.open(args.book, encoding='utf-8-sig') as stream:
            source = json.load(stream)
        if not isinstance(source, dict):
            raise ValueError('JSON 根节点必须是对象')
        existing_name = source.get('data', {}).get('name') if isinstance(source.get('data'), dict) else None
        name = args.name or existing_name or os.path.splitext(os.path.basename(args.book))[0]
        greetings = None
        if args.greeting:
            greetings = []
            for path in args.greeting:
                with io.open(path, encoding='utf-8', newline='') as stream:
                    greetings.append(stream.read())
        card = make_card(source, name, greetings)
        json_text = json.dumps(card, ensure_ascii=False, indent=1)
        payload = base64.b64encode(json_text.encode('utf-8'))
        if args.image:
            with io.open(args.image, 'rb') as stream:
                img = stream.read()
        else:
            img = make_placeholder_png()
        png = embed_png(img, payload)
        jpath = os.path.join(os.getcwd(), name + '.json')
        out = args.output or os.path.splitext(jpath)[0] + '.png'
        with io.open(jpath, 'w', encoding='utf-8', newline='\n') as stream:
            stream.write(json_text)
        with io.open(out, 'wb') as stream:
            stream.write(png)
    except (OSError, ValueError, TypeError) as exc:
        ap.exit(2, '错误：%s\n' % exc)

    entries = card['data']['character_book']['entries']
    on = sum(1 for entry in entries if entry['enabled'])
    keyed = sum(1 for entry in entries if entry['keys'])
    print('完成：%s' % out)
    print('  卡 JSON：%s（内嵌世界书 %d 条，启用 %d 条，带主要关键字 %d 条）'
          % (jpath, len(entries), on, keyed))
    print(IMPORT_GUIDE)


if __name__ == '__main__':
    main()
