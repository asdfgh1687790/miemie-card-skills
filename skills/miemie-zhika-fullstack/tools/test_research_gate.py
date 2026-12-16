# -*- coding: utf-8 -*-
"""Static regression checks for the character/timeline research gates."""
import json
from pathlib import Path
import re
import unittest


ROOT = Path(__file__).resolve().parent.parent
GUIDE = ROOT / "资料证据与覆盖门槛.md"
ROUTES = [
    "SKILL.md",
    "制卡.md",
    "融合流程.md",
    "Public.md",
    "README.md",
    "命令/zhika.md",
    "templates/chara-v2.md",
    "templates/timeline-tv.md",
    "templates/timeline-tv-byday.md",
    "templates/timeline-arc-byday.md",
    "templates/timeline-novel.md",
]


class ResearchGateTests(unittest.TestCase):
    def test_all_character_and_timeline_routes_load_the_gate(self):
        for relative in ROUTES:
            with self.subTest(file=relative):
                text = (ROOT / relative).read_text(encoding="utf-8")
                self.assertIn("资料证据与覆盖门槛.md", text)
        outer_command = ROOT.parent / "commands" / "zhika.md"
        if outer_command.is_file():
            self.assertEqual(
                outer_command.read_text(encoding="utf-8"),
                (ROOT / "命令" / "zhika.md").read_text(encoding="utf-8"),
                "the published command copy must match its source",
            )

    def test_gate_requires_unit_coverage_and_claim_level_evidence(self):
        text = GUIDE.read_text(encoding="utf-8")
        for required in (
            "每个请求范围单位都必须有状态",
            "每个原作事实断言都能从 payload 反查到证据 ID",
            "不止一个独立场景",
            "逐句核对原文",
            "上下文或输出预算不够时拆批",
            "不以条目数量、字符数或“看起来很长”代替覆盖",
            "格式 QC",
            "资料覆盖",
            "事实/角色证据核验",
        ):
            with self.subTest(required=required):
                self.assertIn(required, text)

    def test_sidecar_example_is_valid_and_distinguishes_coverage_from_evidence(self):
        text = GUIDE.read_text(encoding="utf-8")
        match = re.search(r"```json\s*(.*?)\s*```", text, flags=re.DOTALL)
        self.assertIsNotNone(match, "guide must include a sidecar example")
        example = json.loads(match.group(1))
        self.assertIn("coverage", example)
        self.assertIn("research", example)
        self.assertEqual(example["coverage"]["units"][0]["status"], "fully_read")
        self.assertEqual(example["research"]["evidence"][0]["source_id"], "S001")
        self.assertEqual(example["research"]["evidence"][0]["id"], "E001")


if __name__ == "__main__":
    unittest.main()
