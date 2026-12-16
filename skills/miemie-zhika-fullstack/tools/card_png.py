# -*- coding: utf-8 -*-
"""两份制卡工具共用的 PNG 结构校验与角色卡文本块替换；仅使用标准库。"""
import base64
import binascii
import json
import struct
import zlib

PNG_SIGNATURE = b'\x89PNG\r\n\x1a\n'
TEXT_TYPES = (b'tEXt', b'zTXt', b'iTXt')
CARD_KEYS = (b'chara', b'ccv3')


def read_chunks(data):
    """校验签名、边界、类型、CRC 与必要块，返回全部块（不先丢弃旧卡块）。"""
    if data[:8] != PNG_SIGNATURE:
        raise ValueError('这不是 PNG 文件')
    pos, chunks, ended = 8, [], False
    while pos < len(data):
        if len(data) - pos < 12:
            raise ValueError('PNG 数据块被截断')
        length = struct.unpack_from('>I', data, pos)[0]
        if length > 0x7fffffff or length > len(data) - pos - 12:
            raise ValueError('PNG 数据块长度超出文件或 PNG 允许范围')
        ctype = data[pos + 4:pos + 8]
        if not all(65 <= c <= 90 or 97 <= c <= 122 for c in ctype):
            raise ValueError('PNG 数据块类型无效')
        body = data[pos + 8:pos + 8 + length]
        expected = struct.unpack_from('>I', data, pos + 8 + length)[0]
        if expected != zlib.crc32(ctype + body) & 0xffffffff:
            raise ValueError('PNG %s 数据块 CRC 校验失败' % ctype.decode('ascii'))
        if not chunks and (ctype != b'IHDR' or length != 13):
            raise ValueError('PNG 缺少有效的 IHDR')
        if ctype == b'IHDR' and chunks:
            raise ValueError('PNG 含重复 IHDR')
        chunks.append((ctype, body))
        pos += 12 + length
        if ctype == b'IEND':
            if length != 0:
                raise ValueError('PNG IEND 长度无效')
            ended = True
            break
    if not ended:
        raise ValueError('PNG 缺少 IEND 结束块')
    if pos != len(data):
        raise ValueError('PNG IEND 后含多余数据')
    if not any(ctype == b'IDAT' for ctype, _ in chunks):
        raise ValueError('PNG 缺少图像数据')
    return chunks


def write_chunks(chunks):
    """按原顺序写回块体，并为每块计算 CRC。结构验证由 read_chunks 执行。"""
    out = [PNG_SIGNATURE]
    for ctype, body in chunks:
        out.append(struct.pack('>I', len(body)) + ctype + body
                   + struct.pack('>I', zlib.crc32(ctype + body) & 0xffffffff))
    return b''.join(out)


def is_card_chunk(ctype, body):
    """只识别三类文本块中 NUL 前精确为 chara / ccv3 的关键字。"""
    return ctype in TEXT_TYPES and b'\0' in body and body.split(b'\0', 1)[0] in CARD_KEYS


def build(chunks, payload_b64):
    """去掉全部旧卡块，在首个 IDAT 前写入两份相同 JSON 的 tEXt 块。"""
    if isinstance(payload_b64, str):
        payload_b64 = payload_b64.encode('ascii')
    try:
        json.loads(base64.b64decode(payload_b64, validate=True).decode('utf-8'))
    except (ValueError, UnicodeError, binascii.Error) as exc:
        raise ValueError('角色卡载荷不是有效的 UTF-8 JSON / Base64') from exc
    # build 也接受旧调用方式传入的 chunk 列表；不能让它绕过结构校验。
    chunks = read_chunks(write_chunks(chunks))
    keep = [(ctype, body) for ctype, body in chunks if not is_card_chunk(ctype, body)]
    first_idat = next(i for i, (ctype, _) in enumerate(keep) if ctype == b'IDAT')
    keep[first_idat:first_idat] = [
        (b'tEXt', key + b'\0' + payload_b64) for key in CARD_KEYS
    ]
    return write_chunks(keep)


def embed_png(png_bytes, payload_b64):
    """校验已有 PNG 后替换角色卡块，保留所有非卡块及图像数据。"""
    return build(read_chunks(png_bytes), payload_b64)


def make_placeholder_png(w=400, h=600):
    """生成 RGB 深灰占位图，不依赖图像库。"""
    if w <= 0 or h <= 0:
        raise ValueError('占位图宽高必须大于 0')
    raw = b''.join(b'\x00' + b'\x33\x36\x3e' * w for _ in range(h))
    return write_chunks([
        (b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)),
        (b'IDAT', zlib.compress(raw, 9)),
        (b'IEND', b''),
    ])
