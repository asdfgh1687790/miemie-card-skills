# -*- coding: utf-8 -*-
"""把角色卡 JSON 连同立绘嵌入 PNG；chara / ccv3 块写入同一 JSON。

世界书数组仍按 before_char 优先、insertion_order 从大到小排序并重编 id；
不重算注入 order，不改正文、关键字或实际启用状态，不按性别重分段。
已有 v3 容器及未知字段保留；输入中的非文字 content 会被拒绝。

用法：
    python -B 打包整卡.py <整卡.json> [-i 立绘.png] [-o 输出.png]

无 -i 时生成 400x600 深灰纯色占位图；输出默认与 JSON 同目录同名 .png。
导入：角色管理 → 导入，确认内嵌世界书提示；没有提示时用
更多 → 导入角色卡的世界书；仍未绑定时用 更多 → 链接到世界书。
"""
import argparse
import base64
import io
import json
import os
import sys

from card_png import build, make_placeholder_png, read_chunks
from 世界书嵌卡 import IMPORT_GUIDE, convert_entry, entries_from_book


def _pos_bucket(entry):
    return 0 if entry.get('position') == 'before_char' else 1


def sort_entries(entries):
    """保留原有段位数值，只调整数组阅读顺序；相同段位保持稳定顺序。"""
    return sorted(entries, key=lambda entry: (
        _pos_bucket(entry), -int(entry.get('insertion_order') or 0)))


def validate_entries(entries):
    """仅输出格式提示；不填正文、关键字，也不改变启用状态。"""
    warns, comments = [], []
    for entry in entries:
        comment = entry.get('comment')
        comment = comment.strip() if isinstance(comment, str) else ''
        if not comment:
            warns.append('有条目缺 comment（条目名）——酒馆列表无法辨认')
        comments.append(comment)
        if not entry.get('constant') and not entry.get('keys'):
            warns.append('触发条目缺主要关键字（keys 为空）: %s' % (comment or '<无名>'))
    dups = sorted({comment for comment in comments if comments.count(comment) > 1})
    if dups:
        warns.append('条目重名: ' + '、'.join(dups))
    for entry in entries:
        if entry.get('insertion_order') is None:
            warns.append('条目缺 insertion_order（顺序无保证）: %s'
                         % (entry.get('comment') or '<无名>'))
    return warns


def finalize_book(data):
    """归一化现有条目、重排数组并重编 id；保留书及卡的其余字段。"""
    book = data.get('character_book')
    if book is None:
        return [], 0
    if not isinstance(book, dict):
        raise ValueError('character_book 不是对象')
    if not book.get('entries'):
        return [], 0
    entries = [convert_entry(entry, i) for i, entry in enumerate(entries_from_book(book))]
    entries = sort_entries(entries)
    for i, entry in enumerate(entries, 1):
        entry['id'] = i
    warns = validate_entries(entries)
    book['entries'] = entries
    return warns, len(entries)


def main():
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(errors='backslashreplace')
    ap = argparse.ArgumentParser(
        description='把角色卡 JSON 嵌入 PNG（保留注入段位，排序世界书数组）', epilog=IMPORT_GUIDE)
    ap.add_argument('json_file', help='整卡 JSON 文件路径')
    ap.add_argument('-i', '--image', help='立绘 PNG（缺省用纯色占位图）')
    ap.add_argument('-o', '--output', help='输出 PNG 路径（缺省与 JSON 同名）')
    args = ap.parse_args()
    try:
        with io.open(args.json_file, encoding='utf-8-sig') as stream:
            card = json.load(stream)
        if (not isinstance(card, dict) or not isinstance(card.get('data'), dict)
                or 'name' not in card['data']):
            raise ValueError('JSON 不像角色卡（缺 data.name）')
        warns, count = finalize_book(card['data'])
        payload = base64.b64encode(json.dumps(card, ensure_ascii=False).encode('utf-8'))
        if args.image:
            with io.open(args.image, 'rb') as stream:
                img = stream.read()
        else:
            img = make_placeholder_png()
        png = build(read_chunks(img), payload)
        out = args.output or os.path.splitext(args.json_file)[0] + '.png'
        with io.open(out, 'wb') as stream:
            stream.write(png)
    except (OSError, ValueError, TypeError) as exc:
        ap.exit(2, '错误：%s\n' % exc)

    entries = (card['data'].get('character_book') or {}).get('entries') or []
    head = ' → '.join((entry.get('comment') or '?') for entry in entries[:3])
    tail = ' → '.join((entry.get('comment') or '?') for entry in entries[-2:])
    print('完成：%s（%.1f KB，内嵌 %d 条世界书，备选开场白 %d 条）'
          % (out, len(png) / 1024, count, len(card['data'].get('alternate_greetings', []))))
    if entries:
        print('条目数组顺序: %s … %s' % (head, tail))
    if warns:
        print('格式警告 %d 条:' % len(warns))
        for warning in warns:
            print('  - ' + warning)
    else:
        print('格式检查：无警告')
    print(IMPORT_GUIDE)


if __name__ == '__main__':
    main()
