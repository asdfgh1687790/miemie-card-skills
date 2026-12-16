# -*- coding: utf-8 -*-
"""咩咩资料台·格式自检：只读检查资料素材结构与台账一致性，不联网、不改写。

用途：
  python -B tools/资料自检.py --type role --file <素材.md> [--meta <台账.json>]
  python -B tools/资料自检.py --type plot --variant TV按天 --file <素材.md> --meta <台账.json> --json

检查内容：壳标签成对与名称一致、分类齐全、[E###] 标记格式与台账对应、
推断条目证据类型、残留方括号占位、覆盖表状态合法、请求单位是否都有状态、
台账必填字段与 payload 哈希。工具只校验结构，不判断来源是否真的支持断言。
"""
import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CONTRACT = json.loads((HERE.parent / "规范" / "格式契约.json").read_text(encoding="utf-8"))

FORBIDDEN = CONTRACT["forbidden_facts"]
E_RE = re.compile(r"\[E(\d{3,})\]")
LOOSE_E_RE = re.compile(r"(?<!\[)E\d{3,}(?!\])")
TAG_RE = re.compile(r"<(/)?([\u4e00-\u9fff]{2,}?)[:：]([^<>\n]+)>")
BLOCK_RE = re.compile(r"<([\u4e00-\u9fff]{2,}?)[:：]([^<>\n]+)>([\s\S]*?)</\1[:：]([^<>\n]+)>")
# 未替换的方括号占位：内容以 < 或 A-Za-z 开头（如 [发色]、[Y年M月D日]、[<分类>]），
# 或形如 [名称:值]。整行是 [E###]、以（推断）开头，以及指向真实文件的 <相对路径>
# 与全角「」引文不算占位。
PLACEHOLDER_RE = re.compile(r"[（\[][^（）\[\]\n]{0,40}[）\]]")
PATH_LIKE_RE = re.compile(r"^[（\[][\w\-.]+(?:[/\\][\w\-.]+)*\.(?:md|json|py|txt|png|jpg|jpeg|yaml|yml|html)[）\]]$")
KEY_VALUE_RE = re.compile(r"^[（\[][^（）\[\]\n]{1,12}[:：][^（）\[\]\n]{1,30}[）\]]$")
GENERIC_CLAIMS = {"", "其他", "支持角色设定", "支持", "略", "同上", "见上", "待补", "见来源"}
COVERAGE_WORDS = {
    "已读并覆盖": "fully_read",
    "fully_read": "fully_read",
    "已读但不进": "read_excluded",
    "read_excluded": "read_excluded",
    "部分读到": "partial",
    "partial": "partial",
    "未读": "not_read",
    "not_read": "not_read",
}


class Report:
    def __init__(self):
        self.errors = []
        self.warnings = []
        self.info = {}

    def error(self, code, message):
        self.errors.append({"code": code, "message": message})

    def warn(self, code, message):
        self.warnings.append({"code": code, "message": message})

    def as_dict(self, facts="not_checked"):
        return {"ok": not self.errors, "errors": self.errors,
                "warnings": self.warnings, "info": self.info, "facts": facts}


def simple_ownership_blocks(body):
    """把 - 开头的列表条目按所在位置分组，供证据/推断逐条判断。"""
    lines = []
    for raw in body.splitlines():
        line = raw.strip()
        if line.startswith("- "):
            lines.append(line)
    return lines


def placeholder_hits(text):
    """只报真正像未替换占位的括号：以尖括号/拉丁字母开头，或形如 [名称:值]。"""
    hits = []
    for match in PLACEHOLDER_RE.finditer(text):
        item = match.group(0)
        if item.startswith("（") and not item.startswith("（推断）"):
            continue
        inner = item.strip("（）[]").strip()
        if not inner:
            continue
        if item.startswith("[") and E_RE.fullmatch(item):
            continue
        if PATH_LIKE_RE.match(item):
            continue
        if not (inner[0] == "<" or (inner[0].isascii() and inner[0].isalpha()) or KEY_VALUE_RE.match(item)):
            continue
        hits.append(item)
    return hits


def check_tag_pairing(text, outer_tag, report):
    expected_kind = outer_tag.strip("<>").split(":")[0].split("：")[0]
    stack = []
    opens = []
    for match in TAG_RE.finditer(text):
        closing, kind, name = match.groups()
        token = f"<{kind}:{name.strip()}>"
        if closing:
            if not stack:
                report.error("unbalanced-close", f"多余的闭合标签 {token}")
                continue
            kind_open, name_open = stack.pop()
            if kind_open != kind:
                report.error("mismatched-kind", f"闭合标签 {token} 与打开的 <{kind_open}:{name_open}> 类型不同")
            elif name_open.strip() != name.strip():
                report.error("mismatched-name", f"闭合标签 {token} 与打开的名称「{name_open}」不一致")
        else:
            stack.append((kind, name))
            opens.append(token)
    for kind, name in stack:
        report.error("unclosed-tag", f"壳标签 <{kind}:{name}> 没有闭合")
    for token in opens:
        if not token.startswith(f"<{expected_kind}:"):
            report.error("wrong-kind", f"壳标签应为 {outer_tag} 类型，出现 {token}")
    if not opens:
        report.error("missing-shell", f"未找到壳标签 {outer_tag}")
    report.info["shells"] = len(opens)
    return opens


def split_blocks(text):
    blocks = []
    for match in BLOCK_RE.finditer(text):
        kind, name, body, close = match.groups()
        if name.strip() == close.strip():
            blocks.append((name.strip(), body))
    return blocks


def collect_sections(body):
    sections = {}
    order = []
    current = None
    for raw in body.splitlines():
        line = raw.rstrip()
        if line.startswith("## "):
            current = line[3:].strip()
            if current not in sections:
                sections[current] = []
                order.append(current)
        elif current is not None and line.strip():
            sections[current].append(line.strip())
    return sections, order


def check_body(body, kind, report, where):
    sections, order = collect_sections(body)
    required = list(CONTRACT["pieces"][kind]["sections"])
    for name in required:
        if name not in sections:
            report.error("missing-section", f"{where}：缺少分类「## {name}」")
    extra = [name for name in order if name not in required]
    if extra:
        report.warn("extra-section", f"{where}：约定之外的分类 {extra}（须在台账 maps_to 说明）")
    if order != sorted(order, key=lambda name: required.index(name) if name in required else 999):
        report.warn("section-order", f"{where}：分类顺序与契约不同（{order}）")
    for name, lines in sections.items():
        if not lines:
            report.warn("empty-section", f"{where}：分类「## {name}」没有条目，缺口请写【待补】")
    return sections, order


def check_markers(body, report, where):
    eids = set()
    for line in simple_ownership_blocks(body):
        marks = E_RE.findall(line)
        eids.update(f"E{number}" for number in marks)
        for bad in FORBIDDEN:
            if bad in line:
                report.warn("fact-gap", f"{where}：条目含缺口标记 {bad}：{line[:40]}")
        if "（推断）" in line and not marks:
            report.error("inference-without-evidence", f"{where}：推断条目没有证据：{line[:50]}")
        if not marks and not re.search(r"【(?:缺素材|推测|作者设定)[^】]*】", line) and "已排除" not in line:
            report.warn("missing-evidence", f"{where}：条目没有 [E###] 证据标记：{line[:50]}")
    # 证据号只该出现在方括号里；括号内作为说明列出的场景证据（如「3 个独立场景：E011,E014」）
    # 是要求写法，不算散落编号。
    outside = re.sub(r"[（\[][^（）\[\]\n]*[）\]]", " ", body)
    for loose_id in LOOSE_E_RE.findall(outside):
        report.error("loose-eid", f"{where}：证据标记必须写成 [{loose_id}]")
    for item in placeholder_hits(body):
        report.error("placeholder-left", f"{where}：疑似残留方括号占位 {item}；缺口请写【待补】")
    return eids


def check_coverage_section(sections, report):
    rows = [line for line in sections.get("覆盖表", []) if line.startswith("-")]
    if not rows:
        report.error("coverage-empty", "覆盖表没有条目")
        return
    for row in rows:
        if not any(word in row for word in COVERAGE_WORDS):
            report.error("coverage-status", f"覆盖表行缺少合法状态（{'/'.join(CONTRACT['coverage_status'])}）：{row[:60]}")


def sha256_of(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def check_meta(meta, kind, text, report, text_path):
    piece = CONTRACT["pieces"][kind]
    for key in ("part_id", "template_id", "payload_path", "payload_sha256", "status", "scope", "coverage", "research"):
        if key not in meta:
            report.error("meta-missing", f"台账缺字段 {key}")
    if meta.get("template_id") and meta["template_id"] != piece["id"]:
        report.error("meta-template", f"台账 template_id={meta['template_id']} 与 --type {kind}（{piece['id']}）不一致")
    if meta.get("status") and meta["status"] not in CONTRACT["piece_status"]:
        report.error("meta-status", f"台账 status={meta['status']} 不在允许值内")
    payload_path = meta.get("payload_path")
    if payload_path and Path(payload_path).name != text_path.name:
        report.warn("payload-path", f"台账 payload_path={payload_path} 的文件名与检查文件 {text_path.name} 不同")

    scope = meta.get("scope") or {}
    for key in ("work", "version"):
        if not scope.get(key):
            report.warn("scope-incomplete", f"台账 scope.{key} 为空，版本与范围未锁定")

    coverage = meta.get("coverage") or {}
    if coverage.get("unit_type") and coverage["unit_type"] != piece["coverage_unit_type"]:
        report.error("coverage-unit-type",
                     f"台账 coverage.unit_type={coverage['unit_type']} 应为 {piece['coverage_unit_type']}")
    requested = coverage.get("requested_units")
    if not isinstance(requested, list) or not requested:
        report.error("coverage-requested", "台账 coverage.requested_units 为空；先锁定范围再写素材")
        requested = []
    units = coverage.get("units")
    if not isinstance(units, list):
        report.error("coverage-units", "台账 coverage.units 不是数组")
        units = []
    seen = {}
    for unit in units:
        if not isinstance(unit, dict) or not unit.get("id"):
            report.error("coverage-unit", "coverage.units 存在缺少 id 的行")
            continue
        status = unit.get("status")
        if status not in CONTRACT["coverage_status"]:
            report.error("coverage-status-value", f"单位「{unit['id']}」的 status={status} 不合法")
        if status == "read_excluded" and not (unit.get("read_scope") or unit.get("reason")):
            report.warn("coverage-excluded-reason", f"单位「{unit['id']}」标 read_excluded 但没写理由")
        if status == "fully_read" and not unit.get("read_scope"):
            report.warn("coverage-read-scope", f"单位「{unit['id']}」标 fully_read 但 read_scope 为空")
        seen[str(unit["id"])] = status
    for unit_id in requested:
        if str(unit_id) not in seen:
            report.error("coverage-missing-unit", f"请求单位「{unit_id}」在 coverage.units 里没有对应行")
    done = [u for u in requested if seen.get(str(u)) in CONTRACT["coverage_counts_as_done"]]
    report.info["coverage"] = {
        "requested": len(requested),
        "done": len(done),
        "partial": sum(1 for status in seen.values() if status == "partial"),
        "not_read": sum(1 for status in seen.values() if status == "not_read"),
    }

    research = meta.get("research") or {}
    queries = research.get("queries") or []
    sources = research.get("opened_sources") or []
    evidence = research.get("evidence") or []
    if not queries:
        report.error("research-queries", "台账 research.queries 为空：本次没有真实搜索记录")
    if not sources:
        report.error("research-sources", "台账 research.opened_sources 为空：摘要不算打开正文")
    source_ids = {}
    for source in sources:
        sid = source.get("id") if isinstance(source, dict) else None
        if not sid:
            report.error("source-id", "opened_sources 存在缺少 id 的来源")
            continue
        if sid in source_ids:
            report.error("source-dup", f"来源 ID {sid} 重复")
        source_ids[sid] = source
        if source.get("source_type") not in CONTRACT["source_types"]:
            report.error("source-type", f"来源 {sid} 的 source_type={source.get('source_type')} 不合法")
        for key in ("url", "checked_at", "read_scope"):
            if not source.get(key):
                report.warn("source-field", f"来源 {sid} 缺 {key}")
    evidence_ids = {}
    for ev in evidence:
        eid = str(ev.get("id")) if isinstance(ev, dict) else ""
        if not re.fullmatch(r"E\d{3,}", eid):
            report.error("evidence-id", f"证据 ID 不合格式：{eid or ev}")
            continue
        if eid in evidence_ids:
            report.error("evidence-dup", f"证据 ID {eid} 重复")
        evidence_ids[eid] = ev
        if ev.get("source_id") not in source_ids:
            report.error("evidence-source", f"证据 {eid} 的 source_id={ev.get('source_id')} 不在 opened_sources")
        if ev.get("type") not in CONTRACT["evidence_types"]:
            report.error("evidence-type", f"证据 {eid} 的 type={ev.get('type')} 不合法")
        if ev.get("status") not in CONTRACT["evidence_status"]:
            report.error("evidence-status", f"证据 {eid} 的 status={ev.get('status')} 不合法")
        stance = ev.get("stance")
        if not stance:
            report.warn("evidence-stance", f"证据 {eid} 缺 stance（陈述层级）")
        elif stance not in ("observed", "self_report", "relayed", "rumor", "narrator_inference"):
            report.error("evidence-stance-value", f"证据 {eid} 的 stance={stance} 不合法")
        claim = str(ev.get("claim") or "").strip()
        if claim in GENERIC_CLAIMS or len(claim) < 4:
            report.error("evidence-claim", f"证据 {eid} 的 claim 过于笼统：{claim!r}")
        locator = str(ev.get("locator") or "").strip()
        if not locator or locator in GENERIC_CLAIMS:
            report.error("evidence-locator", f"证据 {eid} 缺具体定位")

    used = {f"E{number}" for number in E_RE.findall(text)}
    for eid in sorted(used):
        if eid not in evidence_ids:
            report.error("evidence-unknown", f"正文用了 [{eid}]，台账里没有这条证据")
    for eid, ev in evidence_ids.items():
        if eid not in used and ev.get("status") == "supported":
            report.warn("evidence-unused", f"证据 {eid} 已登记但正文没用到")

    inference_eids = set()
    for line in simple_ownership_blocks(text):
        if "（推断）" in line:
            inference_eids.update(f"E{number}" for number in E_RE.findall(line))
    for eid in sorted(inference_eids):
        ev = evidence_ids.get(eid)
        if ev and ev.get("type") == "direct":
            report.warn("inference-type", f"推断条目引用的 {eid} 标成 direct；推断应有 inference 证据")

    for ev in evidence_ids.values():
        if ev.get("stance") in ("relayed", "rumor") and ev.get("status") == "supported":
            report.info.setdefault("stance_flags", []).append(ev.get("id"))

    payload_hash = meta.get("payload_sha256")
    if payload_hash:
        actual = sha256_of(text_path)
        if payload_hash != actual:
            report.error("stale-payload", f"payload_sha256 与实际文件不一致（台账过期）：台账 {payload_hash[:12]}… 实际 {actual[:12]}…")

    qc = meta.get("qc") or {}
    if meta.get("status") == "accepted":
        if qc.get("facts") == "checked_separately":
            report.warn("accepted-before-facts", "台账 status=accepted，但 facts 仍标 checked_separately；事实核验须单独完成并记录")
        if qc.get("format") != "passed":
            report.warn("accepted-format", "台账 status=accepted，但 qc.format 不是 passed")

    report.info["evidence"] = {
        "sources": len(source_ids),
        "evidence": len(evidence_ids),
        "inference_lines": len(inference_eids),
        "conflicts": sum(1 for ev in evidence_ids.values() if ev.get("status") == "conflict"),
        "pending": sum(1 for ev in evidence_ids.values() if ev.get("status") == "pending"),
    }
    return meta


def check_text(kind, text, variant=None):
    report = Report()
    pieces = CONTRACT["pieces"]
    if kind not in pieces:
        report.error("type", f"未知类型 {kind}")
        return report
    piece = pieces[kind]
    if variant and piece.get("variants") and variant not in piece["variants"]:
        report.error("variant", f"{kind} 的 variant={variant} 不合法（可选 {piece['variants']}）")
    check_tag_pairing(text, piece["outer_tag"], report)
    blocks = split_blocks(text)
    if not blocks:
        report.error("no-block", f"没有解析到任何完整的 {piece['outer_tag']} 块")
    all_eids = set()
    for index, (name, body) in enumerate(blocks, 1):
        where = f"{piece['id']}#{index}「{name}」"
        sections, _ = check_body(body, kind, report, where)
        all_eids |= check_markers(body, report, where)
        if kind == "plot":
            check_coverage_section(sections, report)
    report.info["eids"] = sorted(all_eids)
    report.info["blocks"] = len(blocks)
    return report


def main(argv=None):
    parser = argparse.ArgumentParser(description="咩咩资料台格式自检（只读）")
    parser.add_argument("--type", required=True, choices=sorted(CONTRACT["pieces"]))
    parser.add_argument("--variant", default=None)
    parser.add_argument("--file", required=True, type=Path)
    parser.add_argument("--meta", default=None, type=Path)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)

    if not args.file.is_file():
        print(json.dumps({"ok": False, "errors": [{"code": "no-file", "message": str(args.file)}]},
                         ensure_ascii=False, indent=2))
        return 2
    text = args.file.read_text(encoding="utf-8-sig")
    report = check_text(args.type, text, args.variant)
    if args.meta:
        if not args.meta.is_file():
            report.error("no-meta", f"台账文件不存在：{args.meta}")
        else:
            meta = json.loads(args.meta.read_text(encoding="utf-8-sig"))
            check_meta(meta, args.type, text, report, args.file)
    result = report.as_dict()
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print(f"[{'通过' if result['ok'] else '未通过'}] type={args.type}"
              + (f" variant={args.variant}" if args.variant else ""))
        for item in result["errors"]:
            print(f"  错误 {item['code']}: {item['message']}")
        for item in result["warnings"]:
            print(f"  警告 {item['code']}: {item['message']}")
        coverage = result["info"].get("coverage")
        if coverage:
            print(f"  覆盖：请求 {coverage['requested']} / 完成 {coverage['done']}"
                  f" / 部分 {coverage['partial']} / 未读 {coverage['not_read']}")
        print(f"  facts={result['facts']}（结构通过不等于事实已核验）")
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
