# -*- coding: utf-8 -*-
"""仅使用临时中性夹具；不表示做过任何作品的联网取证。"""
import hashlib
import importlib.util
import itertools
import json
import tempfile
import unittest
from pathlib import Path

SPEC = importlib.util.spec_from_file_location("ziliao_pack", Path(__file__).with_name("制卡台接入.py"))
bridge = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(bridge)
SCOPE = {"work": "中性测试作品", "version": "测试版", "time_anchor": "测试阶段"}


class CardBridgeTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)

    def tearDown(self):
        self.temp.cleanup()

    def part(self, kind="role", pid="role-a", name="测试人物", **row_options):
        contract = bridge.QC.CONTRACT["pieces"][kind]
        outer = contract["outer_tag"].replace("名称", name)
        label = outer[1:-1]
        body = "\n".join("## " + title + "\n- " + title + "的具体测试事实 [E001]" for title in contract["sections"])
        if kind == "plot":
            body = body.replace("- 覆盖表的具体测试事实 [E001]", "- 单位：测试单位｜状态：已读并覆盖｜实际读到：测试范围 [E001]")
        text = outer + "\n" + body + "\n</" + label + ">\n"
        payload = self.root / (pid + ".md")
        payload.write_text(text, encoding="utf-8")
        meta = {"part_id": pid, "template_id": contract["id"], "payload_path": payload.name,
                "payload_sha256": hashlib.sha256(payload.read_bytes()).hexdigest(), "status": "accepted", "scope": SCOPE.copy(),
                "coverage": {"unit_type": contract["coverage_unit_type"], "requested_units": ["测试单位"],
                             "units": [{"id": "测试单位", "status": "fully_read", "read_scope": "测试范围"}]},
                "research": {"queries": ["中性测试查询"], "opened_sources": [{"id": "S001", "url": "https://example.invalid/fixture", "source_type": "user", "checked_at": "2026-11-29", "read_scope": "中性夹具"}],
                             "evidence": [{"id": "E001", "source_id": "S001", "locator": "测试定位", "claim": "中性夹具的具体事实", "type": "direct", "stance": "observed", "status": "supported"}], "pending": []},
                "qc": {"format": "passed", "coverage": "complete", "facts": "passed"}}
        sidecar = payload.with_suffix(".meta.json")
        sidecar.write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
        return {"file": payload.name, **row_options}, payload, sidecar

    def plan(self, rows, **extra):
        return {"scope": SCOPE.copy(), "parts": rows, **extra}

    def change_meta(self, path, callback):
        meta = json.loads(path.read_text(encoding="utf-8"))
        callback(meta)
        path.write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")

    def test_maps_five_targets_and_keeps_source_provenance(self):
        rows = []
        for kind in ("role", "setting", "place", "worldrule", "plot"):
            row, _, _ = self.part(kind, kind, "测试" + kind, **({"variant": "小说"} if kind == "plot" else {}))
            rows.append(row)
        package = bridge.build(self.plan(rows), self.root)
        self.assertEqual([j["tplId"] for j in package["jobs"]], ["charV2", "setting", "place", "worldrule", "tlNovel"])
        self.assertEqual(len(package["sources"]), 5)
        self.assertEqual(package["review"]["facts"], "not_checked_for_generated_output")

    def test_rejects_missing_fact_acceptance(self):
        row, _, meta = self.part()
        self.change_meta(meta, lambda m: m["qc"].update(facts="checked_separately"))
        with self.assertRaisesRegex(ValueError, "qc.format"):
            bridge.build(self.plan([row]), self.root)

    def test_rejects_stale_payload(self):
        row, payload, _ = self.part()
        payload.write_text(payload.read_text(encoding="utf-8") + "\n改动", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "格式/台账失败"):
            bridge.build(self.plan([row]), self.root)

    def test_rejects_partial_reading(self):
        row, _, meta = self.part()
        self.change_meta(meta, lambda m: m["coverage"]["units"][0].update(status="partial"))
        with self.assertRaisesRegex(ValueError, "部分阅读"):
            bridge.build(self.plan([row]), self.root)

    def test_rejects_wrong_stage(self):
        row, _, meta = self.part()
        self.change_meta(meta, lambda m: m["scope"].update(time_anchor="另一阶段"))
        with self.assertRaisesRegex(ValueError, "阶段锚点"):
            bridge.build(self.plan([row]), self.root)

    def test_rejects_duplicate_character_stages_in_one_card(self):
        a, _, _ = self.part(pid="a")
        b, _, _ = self.part(pid="b")
        with self.assertRaisesRegex(ValueError, "重复人物"):
            bridge.build(self.plan([a, b]), self.root)

    def test_refuses_long_material_instead_of_truncating(self):
        row, payload, sidecar = self.part()
        text = payload.read_text(encoding="utf-8").replace("</角色资料:", "- " + "资料" * 7000 + " [E001]\n</角色资料:")
        payload.write_text(text, encoding="utf-8")
        self.change_meta(sidecar, lambda m: m.update(payload_sha256=hashlib.sha256(payload.read_bytes()).hexdigest()))
        with self.assertRaisesRegex(ValueError, "超过12000"):
            bridge.build(self.plan([row]), self.root)

    def test_rejects_dependency_cycle(self):
        a, _, _ = self.part(pid="a", name="甲", depends_on=["b"])
        b, _, _ = self.part(pid="b", name="乙", depends_on=["a"])
        with self.assertRaisesRegex(ValueError, "循环"):
            bridge.build(self.plan([a, b]), self.root)

    def test_auto_parts_order_is_independent_of_input_order(self):
        row, _, _ = self.part()
        for extras in itertools.permutations(["opening", "status", "topics"]):
            package = bridge.build(self.plan([row], auto_parts=list(extras)), self.root)
            order = [j["id"] for j in package["jobs"]]
            self.assertLess(order.index("auto-status"), order.index("auto-opening"))
            self.assertLess(order.index("auto-status"), order.index("auto-topics"))

    def test_psyfill_attaches_to_matching_role_only(self):
        role, _, _ = self.part(pid="role-a")
        psy, _, _ = self.part("psyfill", "psy-a", attach_to="role-a")
        package = bridge.build(self.plan([role, psy]), self.root)
        self.assertEqual(len(package["jobs"]), 1)
        self.assertIn("psy-a", package["jobs"][0]["sourceIds"])

    def test_money_variant_does_not_silently_become_combined(self):
        row, _, meta = self.part("worldrule", "money", "测试货币")
        self.change_meta(meta, lambda m: m.update(worldrule_variant="money"))
        with self.assertRaisesRegex(ValueError, "只支持 combined"):
            bridge.build(self.plan([row]), self.root)

    def test_missing_dependency_does_not_disappear(self):
        row, _, _ = self.part(depends_on=["missing"])
        with self.assertRaisesRegex(ValueError, "依赖不存在"):
            bridge.build(self.plan([row]), self.root)


if __name__ == "__main__":
    unittest.main()
