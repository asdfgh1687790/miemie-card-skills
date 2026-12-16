# -*- coding: utf-8 -*-
"""只验证格式与兼容性；母版使用相对路径，不生成新的角色或世界书正文。

运行：python -B tools/test_card_tools.py -v
CLI 回归仅在 TemporaryDirectory 中读写格式夹具，结束后自动清理。
"""
import base64
from copy import deepcopy
import itertools
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import unittest
import zlib

import card_png
import 世界书嵌卡 as embedder
import 打包整卡 as packer

TOOLS = Path(__file__).resolve().parent
MASTER = TOOLS.parent / '母版' / '同人角色卡通用创作母版_2.0.0.json'
# 独立列出兼容性契约，避免实现漏掉映射时测试也一起漏测。
EXT_MAP = {
    'excludeRecursion': 'exclude_recursion', 'preventRecursion': 'prevent_recursion',
    'displayIndex': 'display_index', 'groupOverride': 'group_override',
    'groupWeight': 'group_weight', 'scanDepth': 'scan_depth',
    'matchWholeWords': 'match_whole_words', 'caseSensitive': 'case_sensitive',
    'useGroupScoring': 'use_group_scoring', 'automationId': 'automation_id',
    'outletName': 'outlet_name', 'delayUntilRecursion': 'delay_until_recursion',
    'matchPersonaDescription': 'match_persona_description',
    'matchCharacterDescription': 'match_character_description',
    'matchCharacterPersonality': 'match_character_personality',
    'matchCharacterDepthPrompt': 'match_character_depth_prompt',
    'matchScenario': 'match_scenario', 'matchCreatorNotes': 'match_creator_notes',
    'ignoreBudget': 'ignore_budget',
}
EXT_SAME = ('position', 'depth', 'probability', 'useProbability', 'selectiveLogic',
            'group', 'role', 'vectorized', 'sticky', 'cooldown', 'delay', 'triggers')


def payload(value):
    return base64.b64encode(json.dumps(value, ensure_ascii=False).encode('utf-8'))


def raw_chunk(ctype, body):
    return (struct.pack('>I', len(body)) + ctype + body
            + struct.pack('>I', zlib.crc32(ctype + body) & 0xffffffff))


def raw_png(chunks):
    return card_png.PNG_SIGNATURE + b''.join(raw_chunk(*chunk) for chunk in chunks)


def card_payloads(png):
    result = []
    for ctype, body in card_png.read_chunks(png):
        if (ctype == b'tEXt' and b'\0' in body
                and body.split(b'\0', 1)[0] in (b'chara', b'ccv3')):
            key, encoded = body.split(b'\0', 1)
            result.append((key, base64.b64decode(encoded, validate=True)))
    return result


def canonical_entry(**overrides):
    entry = {
        'id': 23, 'keys': [' key '], 'secondary_keys': ['secondary'],
        'comment': 'format fixture', 'content': ' \r\n<format>\n </format>\r\n ',
        'constant': False, 'selective': True, 'insertion_order': 556,
        'enabled': False, 'position': 'after_char', 'use_regex': True,
        'extensions': {'position': 4, 'depth': 0, 'role': None,
                       'exclude_recursion': True, 'prevent_recursion': True,
                       'plugin_value': {'nested': [0, False, None]}},
        'unknown_entry': {'keep': [None, 0, False]},
    }
    entry.update(overrides)
    return entry


def existing_card():
    return {
        'spec': 'chara_card_v3', 'spec_version': '3.0',
        'unknown_container': {'keep': [None, False, 0]},
        'data': {
            'name': 'format fixture', 'assets': [{'type': 'icon', 'uri': 'embed://icon'}],
            'nickname': 'fixture', 'source': ['format-only'],
            'first_mes': ' \r\nprimary\n ', 'alternate_greetings': ['\talt\r\n '],
            'group_only_greetings': ['\r\ngroup\n'],
            'extensions': {'unknown_card': {'keep': True}},
            'unknown_data': [False, None, 0],
            'character_book': {'name': 'fixture book', 'unknown_book': {'keep': []},
                               'entries': [canonical_entry()]},
        },
    }


class EntryConversionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.master = json.loads(MASTER.read_text(encoding='utf-8'))

    def assert_value(self, actual, expected):
        # False == 0 在 Python 中为真；这里必须连 JSON 类型一起检查。
        self.assertIs(type(actual), type(expected))
        self.assertEqual(actual, expected)

    def test_master_28_current_entries_and_all_extension_fields(self):
        original = deepcopy(self.master)
        items = embedder.read_worldbook(MASTER)
        converted = embedder.make_card(self.master, 'format fixture')['data']['character_book']['entries']
        self.assertEqual(len(items), 28)
        self.assertEqual(len(converted), 28)
        self.assertNotEqual(len(self.master['originalData']['entries']), 28)
        for source, target in zip(items, converted):
            with self.subTest(uid=source['uid']):
                self.assertEqual(target['content'], source['content'])
                self.assertEqual(target['keys'], source['key'])
                self.assertEqual(target['secondary_keys'], source['keysecondary'])
                self.assertIs(target['enabled'], not source['disable'])
                self.assertEqual(target['insertion_order'], source['order'])
                self.assertEqual(target['id'], source['uid'])
                self.assertEqual(target['position'], 'before_char' if source['position'] == 0 else 'after_char')
                for camel, snake in EXT_MAP.items():
                    self.assert_value(target['extensions'][snake], source[camel])
                    self.assertNotIn(camel, target['extensions'])
                for key in EXT_SAME:
                    self.assert_value(target['extensions'][key], source[key])
                for key, value in source.items():
                    if key not in EXT_MAP and key not in EXT_SAME and key not in (
                            'key', 'keysecondary', 'order', 'disable', 'uid', 'extensions'):
                        self.assertEqual(target[key], value)
        self.assertEqual(self.master, original)

    def test_master_three_depth_zero_and_six_stale_recursion_pairs(self):
        items = embedder.read_worldbook(MASTER)
        depth_zero = [entry for entry in items if entry['position'] == 4 and entry['depth'] == 0]
        self.assertEqual(len(depth_zero), 3)
        for entry in depth_zero:
            converted = embedder.convert_entry(entry)
            self.assertEqual(converted['position'], 'after_char')
            self.assertEqual(converted['extensions']['position'], 4)
            self.assert_value(converted['extensions']['depth'], 0)
            self.assert_value(converted['extensions']['role'], entry['role'])
        stale_pairs = [entry for entry in items
                       if isinstance(entry.get('extensions'), dict)
                       and entry['excludeRecursion'] != entry['extensions']['exclude_recursion']
                       and entry['preventRecursion'] != entry['extensions']['prevent_recursion']]
        self.assertEqual(len(stale_pairs), 6)
        for entry in stale_pairs:
            ext = embedder.convert_entry(entry)['extensions']
            self.assert_value(ext['exclude_recursion'], entry['excludeRecursion'])
            self.assert_value(ext['prevent_recursion'], entry['preventRecursion'])

    def test_all_native_camel_fields_without_extensions(self):
        source = {'key': [], 'content': ' \r\nformat\n '}
        for i, camel in enumerate(EXT_MAP):
            source[camel] = [False, 0, None][i % 3]
        for i, key in enumerate(EXT_SAME):
            if key != 'position':
                source[key] = [False, 0, None][i % 3]
        source['position'] = 7
        target = embedder.convert_entry(source)
        for camel, snake in EXT_MAP.items():
            self.assert_value(target['extensions'][snake], source[camel])
            self.assertNotIn(camel, target)
            self.assertNotIn(camel, target['extensions'])
        for key in EXT_SAME:
            self.assert_value(target['extensions'][key], source[key])
        self.assertNotIn('use_probability', target['extensions'])
        self.assertNotIn('selective_logic', target['extensions'])
        self.assertEqual(target['content'], source['content'])

    def test_false_zero_null_present_overwrite_but_missing_fields_survive(self):
        for value in (False, 0, None):
            with self.subTest(value=value):
                source = {'uid': 0, 'content': '', 'extensions': {
                    **{snake: 'stale' for snake in EXT_MAP.values()},
                    **{key: 'stale' for key in EXT_SAME if key != 'position'},
                    'plugin': {'keep': [False, 0, None]},
                }}
                source.update({camel: value for camel in EXT_MAP})
                source.update({key: value for key in EXT_SAME if key != 'position'})
                target = embedder.convert_entry(source)
                for snake in EXT_MAP.values():
                    self.assert_value(target['extensions'][snake], value)
                for key in EXT_SAME:
                    if key != 'position':
                        self.assert_value(target['extensions'][key], value)
                self.assertEqual(target['extensions']['plugin'], {'keep': [False, 0, None]})
        source = {'key': [], 'content': '', 'extensions': {
            'depth': 0, 'role': None, 'scanDepth': 0, 'useProbability': False,
            'selectiveLogic': 0, 'exclude_recursion': True, 'prevent_recursion': True}}
        ext = embedder.convert_entry(source)['extensions']
        self.assert_value(ext['depth'], 0)
        self.assert_value(ext['role'], None)
        self.assert_value(ext['scan_depth'], 0)
        self.assert_value(ext['useProbability'], False)
        self.assert_value(ext['selectiveLogic'], 0)
        self.assert_value(ext['exclude_recursion'], True)
        self.assert_value(ext['prevent_recursion'], True)

    def test_ccv3_camel_extensions_and_snake_collision(self):
        source = canonical_entry()
        source['extensions'].update({camel: False for camel in EXT_MAP})
        source['extensions']['exclude_recursion'] = True
        source['excludeRecursion'] = False  # 没有原生标记，不当原生顶层输入。
        target = embedder.convert_entry(source)
        for camel, snake in EXT_MAP.items():
            self.assertNotIn(camel, target['extensions'])
            expected = source['extensions'].get(snake, False)
            self.assertIs(target['extensions'][snake], expected)
        self.assertEqual(target['extensions']['plugin_value'], source['extensions']['plugin_value'])
        self.assertEqual(target['content'], source['content'])

    def test_native_detection_uses_each_actual_marker(self):
        for marker, value in [('key', []), ('keysecondary', []), ('order', 0), ('disable', False), ('uid', 0)]:
            with self.subTest(marker=marker):
                source = canonical_entry(**{marker: value, 'excludeRecursion': False})
                self.assertIs(embedder.convert_entry(source)['extensions']['exclude_recursion'], False)

    def test_unknown_fields_are_deep_copied_and_snapshot_is_not_input(self):
        source = canonical_entry()
        source['key'] = ['native']
        source['characterFilter'] = {'names': ['keep'], 'isExclude': False}
        source['originalData'] = {'content': 'stale', 'enabled': True, 'depth': 99}
        original = deepcopy(source)
        target = embedder.convert_entry(source)
        self.assertEqual(target['originalData'], source['originalData'])
        self.assertEqual(target['characterFilter'], source['characterFilter'])
        self.assertEqual(target['content'], original['content'])
        self.assertIs(target['enabled'], False)
        self.assertEqual(target['extensions']['depth'], 0)
        target['extensions']['plugin_value']['nested'].append('changed')
        target['unknown_entry']['keep'].append('changed')
        target['characterFilter']['names'].append('changed')
        self.assertEqual(source, original)

    def test_enabled_precedence_and_keyword_arrays(self):
        cases = [({'disable': True}, False), ({'disable': False}, True),
                 ({'enabled': False, 'disable': False}, False),
                 ({'enabled': True, 'disable': True}, True),
                 ({'enabled': None, 'disable': False}, False),
                 ({'enabled': 0, 'disable': False}, False),
                 ({'enabled': [], 'disable': True}, True)]
        for fields, expected in cases:
            with self.subTest(fields=fields):
                self.assertIs(embedder.convert_entry({'content': '', **fields})['enabled'], expected)
        for fields, keys, secondary in [
            ({'key': '  keyword  ', 'keysecondary': 'secondary'}, ['  keyword  '], ['secondary']),
            ({'keys': ['a', 'b'], 'key': ['ignored'], 'secondary_keys': ['x']}, ['a', 'b'], ['x']),
            ({'keys': None, 'key': ['fallback'], 'secondary_keys': None, 'keysecondary': 'y'}, ['fallback'], ['y']),
            ({'key': '', 'keysecondary': None}, [], []),
        ]:
            with self.subTest(fields=fields):
                target = embedder.convert_entry({'content': '', **fields})
                self.assertEqual(target['keys'], keys)
                self.assertEqual(target['secondary_keys'], secondary)

    def test_content_must_be_text_and_whitespace_is_preserved(self):
        for value in (None, False, 0, [], {}):
            with self.subTest(value=value), self.assertRaisesRegex(ValueError, 'content'):
                embedder.convert_entry({'key': [], 'content': value})
        for content in ('', ' \r\n\tformat\r\n ', '\n\n'):
            self.assertEqual(embedder.convert_entry({'content': content})['content'], content)
        self.assertEqual(embedder.convert_entry({})['content'], '')
        for value in (None, [], 'not an object'):
            with self.subTest(value=value), self.assertRaises(ValueError):
                embedder.convert_entry(value)

    def test_positions_zero_to_seven_and_exact_depth_role(self):
        for position, depth, role in itertools.product(range(8), (0, False, None), (0, False, None)):
            with self.subTest(position=position, depth=depth, role=role):
                source = {'key': [], 'content': '', 'position': position, 'depth': depth, 'role': role,
                          'extensions': {'position': 7, 'depth': 4, 'role': 1}}
                target = embedder.convert_entry(source)
                self.assertEqual(target['position'], 'before_char' if position == 0 else 'after_char')
                self.assert_value(target['extensions']['position'], position)
                self.assert_value(target['extensions']['depth'], depth)
                self.assert_value(target['extensions']['role'], role)
        for position in range(8):
            target = embedder.convert_entry(canonical_entry(extensions={'position': position, 'depth': 0, 'role': None}))
            self.assertEqual(target['extensions']['position'], position)
            self.assertEqual(target['position'], 'before_char' if position == 0 else 'after_char')
        for position, number in [('before_char', 0), ('after_char', 1), ('before_an', 2),
                                 ('after_an', 3), ('at_depth', 4), ('@Depth', 4)]:
            target = embedder.convert_entry({'content': '', 'position': position})
            self.assertEqual(target['extensions']['position'], number)

    def test_existing_v3_container_and_card_fields_survive(self):
        source = existing_card()
        original = deepcopy(source)
        converted = embedder.make_card(source)
        self.assertEqual(converted, original)
        converted['unknown_container']['keep'].append('changed')
        self.assertEqual(source, original)
        packed = deepcopy(source)
        _, count = packer.finalize_book(packed['data'])
        expected = deepcopy(source)
        expected['data']['character_book']['entries'][0]['id'] = 1
        self.assertEqual(count, 1)
        self.assertEqual(packed, expected)

    def test_packing_sorts_array_but_preserves_master_segments_orders_and_flags(self):
        card = embedder.make_card(self.master, 'format fixture')
        before = deepcopy(card['data']['character_book']['entries'])
        old_by_order = {entry['insertion_order']: entry for entry in before}
        _, count = packer.finalize_book(card['data'])
        after = card['data']['character_book']['entries']
        self.assertEqual(count, 28)
        self.assertEqual([entry['insertion_order'] for entry in after], sorted(old_by_order, reverse=True))
        self.assertEqual(after[0]['insertion_order'], 556)
        self.assertEqual([entry['id'] for entry in after], list(range(1, 29)))
        for entry in after:
            original = deepcopy(old_by_order[entry['insertion_order']])
            original['id'] = entry['id']
            self.assertEqual(entry, original)
        by_order = {entry['insertion_order']: entry['comment'] for entry in after}
        self.assertIn('主要角色', by_order[300])
        self.assertIn('其他角色', by_order[200])
        self.assertNotIn('originalData', card['data']['character_book'])
        second = deepcopy(card)
        packer.finalize_book(second['data'])
        self.assertEqual(second, card)


class PngTests(unittest.TestCase):
    def setUp(self):
        self.png = card_png.make_placeholder_png(2, 3)
        self.chunks = card_png.read_chunks(self.png)
        self.encoded = payload(existing_card())

    def test_placeholder_pixels_and_chunk_roundtrip(self):
        self.assertEqual([ctype for ctype, _ in self.chunks], [b'IHDR', b'IDAT', b'IEND'])
        self.assertEqual(zlib.decompress(self.chunks[1][1]), (b'\0' + b'\x33\x36\x3e' * 2) * 3)
        self.assertEqual(card_png.write_chunks(self.chunks), self.png)

    def test_all_64_old_text_block_combinations_removed_and_non_card_preserved(self):
        old_payload = payload({'name': 'old format fixture'})
        old = []
        for ctype, key in itertools.product((b'tEXt', b'zTXt', b'iTXt'), (b'chara', b'ccv3')):
            if ctype == b'tEXt':
                body = key + b'\0' + old_payload
            elif ctype == b'zTXt':
                body = key + b'\0\0' + zlib.compress(old_payload)
            else:
                body = key + b'\0\0\0en\0name\0' + old_payload
            old.append((ctype, body))
        pre = [(b'tEXt', b'chara2\0keep'), (b'tEXt', b'Chara\0keep'),
               (b'tEXt', b'chara'), (b'tEXt', b'\0keep'),
               (b'zTXt', b'comment\0\0' + zlib.compress(b'keep')),
               (b'iTXt', b'ccv30\0\0\0\0\0keep'), (b'raNd', b'chara\0keep')]
        post = [(b'tEXt', b'chara \0keep'), (b'iTXt', b'notes\0\0\0\0\0keep')]
        idat_body = self.chunks[1][1]
        idats = [(b'IDAT', idat_body[:4]), (b'IDAT', idat_body[4:])]
        expected_keep = [self.chunks[0]] + pre + idats + post + [self.chunks[-1]]
        for mask in range(64):
            with self.subTest(mask=mask):
                selected = [chunk for i, chunk in enumerate(old) if mask & (1 << i)]
                # 同类重复块，以及首 IDAT 后的旧块也必须清掉。
                chunks = [self.chunks[0]] + pre + selected + idats + selected + post + [self.chunks[-1]]
                image = raw_png(chunks)
                embedded = embedder.embed_png(image, self.encoded)
                packed = packer.build(packer.read_chunks(image), self.encoded)
                self.assertEqual(embedded, packed)
                result = card_png.read_chunks(embedded)
                card_indexes = [i for i, (ctype, body) in enumerate(result)
                                if ctype in (b'tEXt', b'zTXt', b'iTXt') and b'\0' in body
                                and body.split(b'\0', 1)[0] in (b'chara', b'ccv3')]
                self.assertEqual(len(card_indexes), 2)
                first_idat = next(i for i, (ctype, _) in enumerate(result) if ctype == b'IDAT')
                self.assertEqual(card_indexes, [first_idat - 2, first_idat - 1])
                self.assertEqual([result[i][0] for i in card_indexes], [b'tEXt', b'tEXt'])
                self.assertEqual([chunk for i, chunk in enumerate(result) if i not in card_indexes], expected_keep)
                extracted = card_payloads(embedded)
                self.assertEqual([key for key, _ in extracted], [b'chara', b'ccv3'])
                self.assertEqual(extracted[0][1], extracted[1][1])
                self.assertEqual(json.loads(extracted[0][1]), existing_card())
                self.assertEqual(embedder.embed_png(embedded, self.encoded), embedded)
                self.assertEqual(packer.build(packer.read_chunks(packed), self.encoded), packed)

    def test_changed_payload_replaces_previous_payload(self):
        first = embedder.embed_png(self.png, self.encoded)
        newer = {'spec': 'chara_card_v3', 'spec_version': '3.0', 'data': {'name': 'new format fixture'}}
        second = embedder.embed_png(first, payload(newer))
        extracted = card_payloads(second)
        self.assertEqual(len(extracted), 2)
        self.assertEqual(extracted[0][1], extracted[1][1])
        self.assertEqual(json.loads(extracted[0][1]), newer)

    def test_corrupt_png_rejected_by_reader_and_both_tools(self):
        ihdr, idat, iend = self.chunks
        crc_bad = bytearray(self.png)
        crc_bad[29] ^= 1
        old_card = raw_chunk(b'tEXt', b'chara\0old')
        bad_card_crc = old_card[:-1] + bytes([old_card[-1] ^ 1])
        damages = {
            'signature': b'not PNG!' + self.png[8:],
            'short signature': self.png[:7],
            'truncated header': card_png.PNG_SIGNATURE + b'\0' * 11,
            'length beyond file': card_png.PNG_SIGNATURE + struct.pack('>I', 100) + b'IHDR' + b'\0' * 4,
            'oversize length': card_png.PNG_SIGNATURE + struct.pack('>I', 0xffffffff) + b'IHDR' + b'\0' * 4,
            'nonletter type': raw_png([ihdr, (b'I1AT', idat[1]), iend]),
            'crc': bytes(crc_bad),
            'crc of card being replaced': card_png.PNG_SIGNATURE + raw_chunk(*ihdr) + bad_card_crc + raw_chunk(*idat) + raw_chunk(*iend),
            'first not IHDR': raw_png([idat, iend]),
            'short IHDR': raw_png([(b'IHDR', ihdr[1][:-1]), idat, iend]),
            'duplicate IHDR': raw_png([ihdr, ihdr, idat, iend]),
            'missing IDAT': raw_png([ihdr, iend]),
            'missing IEND': raw_png([ihdr, idat]),
            'nonempty IEND': raw_png([ihdr, idat, (b'IEND', b'x')]),
            'garbage after IEND': self.png + b'garbage',
            'second IEND': self.png + raw_chunk(*iend),
            'truncated body': self.png[:-5],
        }
        for name, image in damages.items():
            with self.subTest(damage=name):
                for reader in (card_png.read_chunks, packer.read_chunks):
                    with self.assertRaises(ValueError):
                        reader(image)
                with self.assertRaises(ValueError):
                    embedder.embed_png(image, self.encoded)
        with self.assertRaises(ValueError):
            packer.build([ihdr, iend], self.encoded)

    def test_bad_payload_is_rejected(self):
        for encoded in (b'!!!', base64.b64encode(b'not JSON'), base64.b64encode(b'\xff')):
            with self.subTest(encoded=encoded), self.assertRaises(ValueError):
                embedder.embed_png(self.png, encoded)


class CliTests(unittest.TestCase):
    def run_cli(self, script, args, cwd):
        env = dict(os.environ, PYTHONIOENCODING='utf-8', PYTHONDONTWRITEBYTECODE='1')
        with tempfile.TemporaryFile(mode='w+', encoding='utf-8') as output, \
                tempfile.TemporaryFile(mode='w+', encoding='utf-8') as errors:
            result = subprocess.run([sys.executable, '-B', str(TOOLS / script), *map(str, args)],
                                    cwd=cwd, env=env, stdout=output, stderr=errors)
            output.seek(0)
            errors.seek(0)
            return subprocess.CompletedProcess(result.args, result.returncode,
                                               output.read(), errors.read())

    def test_json_png_roundtrip_greetings_and_repeated_pack(self):
        with tempfile.TemporaryDirectory(prefix='card-tools-format-') as tmp:
            root = Path(tmp)
            source = {'entries': {'0': {'uid': 0, 'key': 'single keyword', 'keysecondary': 'secondary',
                                       'content': ' \r\n<format>\n </format>\r\n ',
                                       'order': 556, 'position': 4, 'depth': 0, 'role': None,
                                       'disable': True, 'excludeRecursion': True,
                                       'extensions': {'exclude_recursion': False, 'unknown': [0, False, None]}}}}
            book = root / 'source.json'
            book.write_bytes(json.dumps(source).encode('utf-8'))
            first_greeting, alternate = ' \r\nprimary\r\n\n ', '\t\nalt\r\n '
            greeting_paths = [root / 'primary.txt', root / 'alternate.txt']
            for path, text in zip(greeting_paths, (first_greeting, alternate)):
                path.write_bytes(text.encode('utf-8'))
            image = root / 'image.png'
            image.write_bytes(card_png.make_placeholder_png(2, 3))
            first = root / 'first.png'
            result = self.run_cli('世界书嵌卡.py', [book, '--name', 'format-fixture',
                '--greeting', greeting_paths[0], '--greeting', greeting_paths[1], '-i', image, '-o', first], root)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn('角色管理', result.stdout)
            self.assertIn('导入角色卡的世界书', result.stdout)
            self.assertIn('链接到世界书', result.stdout)
            card_path = root / 'format-fixture.json'
            json_bytes = card_path.read_bytes()
            card = json.loads(json_bytes)
            self.assertEqual(card['data']['first_mes'], first_greeting)
            self.assertEqual(card['data']['alternate_greetings'], [alternate])
            embedded = card_payloads(first.read_bytes())
            self.assertEqual(embedded, [(b'chara', json_bytes), (b'ccv3', json_bytes)])
            entry = card['data']['character_book']['entries'][0]
            self.assertEqual(entry['content'], source['entries']['0']['content'])
            self.assertEqual(entry['keys'], ['single keyword'])
            self.assertIs(entry['enabled'], False)
            self.assertEqual(entry['extensions']['depth'], 0)
            second, third = root / 'second.png', root / 'third.png'
            for input_image, output_image in ((first, second), (second, third)):
                result = self.run_cli('打包整卡.py', [card_path, '-i', input_image, '-o', output_image], root)
                self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(second.read_bytes(), third.read_bytes())
            packed = card_payloads(second.read_bytes())
            self.assertEqual(packed[0][1], packed[1][1])
            expected = deepcopy(card)
            packer.finalize_book(expected['data'])
            self.assertEqual(json.loads(packed[0][1]), expected)
            self.assertEqual(card_path.read_bytes(), json_bytes)

    def test_existing_v3_json_to_png_keeps_container(self):
        with tempfile.TemporaryDirectory(prefix='card-tools-v3-format-') as tmp:
            root = Path(tmp)
            source = existing_card()
            card_path = root / 'source.json'
            card_path.write_bytes(json.dumps(source).encode('utf-8'))
            result = self.run_cli('世界书嵌卡.py', [card_path, '--name', 'kept-container'], root)
            self.assertEqual(result.returncode, 0, result.stderr)
            expected = deepcopy(source)
            expected['data']['name'] = 'kept-container'
            out = root / 'kept-container.png'
            self.assertEqual(json.loads(card_payloads(out.read_bytes())[0][1]), expected)
            result = self.run_cli('打包整卡.py', [card_path], root)
            self.assertEqual(result.returncode, 0, result.stderr)
            expected = deepcopy(source)
            expected['data']['character_book']['entries'][0]['id'] = 1
            extracted = card_payloads(card_path.with_suffix('.png').read_bytes())
            self.assertEqual(json.loads(extracted[0][1]), expected)
            self.assertEqual(extracted[0][1], extracted[1][1])

    def test_both_clis_reject_invalid_image_without_output(self):
        with tempfile.TemporaryDirectory(prefix='card-tools-invalid-format-') as tmp:
            root = Path(tmp)
            book = root / 'source.json'
            book.write_bytes(b'{"entries": [{"content": ""}]}')
            card = root / 'card.json'
            card.write_bytes(json.dumps(existing_card()).encode('utf-8'))
            image = root / 'broken.png'
            image.write_bytes(b'not a PNG')
            for script, source in [('世界书嵌卡.py', book), ('打包整卡.py', card)]:
                with self.subTest(script=script):
                    out = root / (script + '.png')
                    result = self.run_cli(script, [source, '-i', image, '-o', out], root)
                    self.assertNotEqual(result.returncode, 0)
                    self.assertIn('PNG', result.stderr)
                    self.assertFalse(out.exists())


if __name__ == '__main__':
    unittest.main()
