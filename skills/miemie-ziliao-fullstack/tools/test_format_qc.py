# -*- coding: utf-8 -*-
"""咩咩资料台格式自检回归：用中性夹具检查结构规则，不代表任何原作事实。

运行：python -B -m unittest discover -s tools -p "test_*.py" -v
"""
import hashlib
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SPEC = importlib.util.spec_from_file_location("ziliao_qc", ROOT / "tools" / "资料自检.py")
qc = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(qc)

ROLE_TEXT = """<角色资料:测试角色>
## 基本身份
- 姓名：测试角色 [E001]
- 阶段：第一篇章，采用版本为测试动画 [E002]

## 外观与穿着
- 发色：深色短发 [E003]

## 性格特征
- 谨慎（2 个独立场景：E004,E005）—— 场景各写一句具体表现

## 行为与表达
- 动作：在特定场合反复核对清单 [E004]

## 心理四槽素材
- 应对素材：在压力场合先沉默再回应 [E005]

## 原典引语
- 「测试台词」——测试动画第一集 [E006]

## 待补与冲突
- 待补：身高 —— 来源未载【待补】
</角色资料:测试角色>
"""

PLOT_TEXT = """<剧情资料:测试作品>
## 覆盖表
- 单位：第一集｜状态：已读并覆盖｜实际读到：全片｜对应事件：事件一
- 单位：第二集｜状态：部分读到｜实际读到：仅官方梗概｜缺口：正片未取到【待补】

## 事件流
- 事件一：在场人物甲｜行动：完成某件事｜过程：关键选择｜结果：局势变化 [E010]

## 日期与因果
- 日期：【待补】仅有相对先后，原精度记录为「几天后」

## 待补与冲突
- 待补：第二集事件 —— 正片未读【待补】
</剧情资料:测试作品>
"""

PSYFILL_TEXT = """<自填资料:测试角色>
## 心结素材
- 记事起被单独留在某个地方，后来一直自己找回去的办法 [E020]
- 【缺素材：建议补查早期篇章】

## 应对素材
- 在团体场合先记下所有人的说法再回话 [E021]

## 触发素材
- 【推测】对被留下的话题可能反应激烈【推测】

## 需求素材
- 「测试引语」——测试动画第二集 [E022]

## 原型对照
- 属性：测试属性（主）
- 排雷提醒：类型零件不算心结。

## 出处清单
- 早期篇章 → S001，测试动画，第二集 [E020]
- 团体场合 → S001，测试动画，第二集 [E021]
- 第二集 → S001，测试动画，第二集 [E022]
</自填资料:测试角色>
"""


def meta_for(kind, template_id, payload_name, payload_text, units, unit_type, evidence_ids, source_type="secondary"):
    return {
        "part_id": f"{kind}-test",
        "template_id": template_id,
        "payload_path": payload_name,
        "payload_sha256": hashlib.sha256(payload_text.encode("utf-8")).hexdigest(),
        "status": "candidate",
        "scope": {"work": "测试作品", "version": "测试动画", "excluded_versions": [], "spoiler_limit": "第一篇章", "time_anchor": "开篇"},
        "coverage": {"unit_type": unit_type, "requested_units": [u["id"] for u in units], "units": units, "unread_or_partial": []},
        "research": {
            "queries": ["测试作品 测试角色 设定"],
            "opened_sources": [{"id": "S001", "url": "https://example.invalid/page", "source_type": source_type,
                                "edition": "测试动画", "checked_at": "2026-01-01T00:00:00+08:00", "read_scope": "性格小节"}],
            "evidence": [
                {"id": eid, "source_id": "S001", "locator": "测试动画第一集 00:01-00:30",
                 "claim": f"来源直接支持的事实要点 {eid}", "type": "direct", "stance": "observed",
                 "status": "supported", "maps_to": ["性格特征"]}
                for eid in evidence_ids
            ],
            "failed": [], "pending": [],
        },
        "qc": {"format": "not_run", "coverage": "not_run", "facts": "checked_separately", "report_path": ""},
    }


class RolePackTests(unittest.TestCase):
    def test_valid_role_pack_passes(self):
        report = qc.check_text("role", ROLE_TEXT)
        self.assertTrue(report.as_dict()["ok"], report.as_dict()["errors"])

    def test_missing_section_is_blocking_error(self):
        text = ROLE_TEXT.replace("## 心理四槽素材\n- 应对素材：在压力场合先沉默再回应 [E005]\n", "")
        report = qc.check_text("role", text)
        codes = [item["code"] for item in report.errors]
        self.assertIn("missing-section", codes)

    def test_unclosed_shell_is_error(self):
        report = qc.check_text("role", ROLE_TEXT.replace("</角色资料:测试角色>", ""))
        self.assertIn("unclosed-tag", [item["code"] for item in report.errors])

    def test_name_mismatch_is_error(self):
        report = qc.check_text("role", ROLE_TEXT.replace("</角色资料:测试角色>", "</角色资料:别的角色>"))
        self.assertIn("mismatched-name", [item["code"] for item in report.errors])

    def test_wrong_shell_kind_is_error(self):
        text = ROLE_TEXT.replace("角色资料:", "地点资料:").replace("</角色资料:", "</地点资料:")
        report = qc.check_text("role", text)
        self.assertIn("wrong-kind", [item["code"] for item in report.errors])

    def test_leftover_placeholder_is_error(self):
        text = ROLE_TEXT.replace("## 待补与冲突\n", "## 待补与冲突\n- [发色：待填写]\n")
        report = qc.check_text("role", text)
        self.assertIn("placeholder-left", [item["code"] for item in report.errors])

    def test_loose_eid_is_error(self):
        text = ROLE_TEXT.replace("[E006]", "E006")
        report = qc.check_text("role", text)
        self.assertIn("loose-eid", [item["code"] for item in report.errors])

    def test_inference_without_evidence_is_error(self):
        text = ROLE_TEXT.replace("- 动作：在特定场合反复核对清单 [E004]",
                                 "- 动作：在特定场合反复核对清单（推断）")
        report = qc.check_text("role", text)
        self.assertIn("inference-without-evidence", [item["code"] for item in report.errors])

    def test_fact_gap_marks_are_warnings_not_errors(self):
        report = qc.check_text("role", ROLE_TEXT)
        codes = [item["code"] for item in report.warnings]
        self.assertIn("fact-gap", codes)
        self.assertTrue(report.as_dict()["ok"])


class PlotPackTests(unittest.TestCase):
    def test_valid_plot_passes(self):
        report = qc.check_text("plot", PLOT_TEXT, variant="TV按天")
        self.assertTrue(report.as_dict()["ok"], report.as_dict()["errors"])

    def test_bad_variant_is_error(self):
        report = qc.check_text("plot", PLOT_TEXT, variant="广播电视")
        self.assertIn("variant", [item["code"] for item in report.errors])

    def test_coverage_row_without_status_is_error(self):
        text = PLOT_TEXT.replace("｜状态：已读并覆盖", "")
        report = qc.check_text("plot", text)
        self.assertIn("coverage-status", [item["code"] for item in report.errors])

    def test_missing_coverage_section_is_error(self):
        start = PLOT_TEXT.index("## 覆盖表")
        end = PLOT_TEXT.index("## 事件流")
        report = qc.check_text("plot", PLOT_TEXT[:start] + PLOT_TEXT[end:])
        self.assertIn("missing-section", [item["code"] for item in report.errors])


class PsyfillPackTests(unittest.TestCase):
    def test_valid_psyfill_passes(self):
        report = qc.check_text("psyfill", PSYFILL_TEXT)
        self.assertTrue(report.as_dict()["ok"], report.as_dict()["errors"])

    def test_prototype_section_required(self):
        start = PSYFILL_TEXT.index("## 原型对照")
        end = PSYFILL_TEXT.index("## 出处清单")
        report = qc.check_text("psyfill", PSYFILL_TEXT[:start] + PSYFILL_TEXT[end:])
        self.assertIn("missing-section", [item["code"] for item in report.errors])


class MetaTests(unittest.TestCase):
    def run_meta(self, kind, text, meta):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / meta.get("payload_path", "件.md")
            path.write_text(text, encoding="utf-8", newline="\n")
            report = qc.check_text(kind, text)
            qc.check_meta(meta, kind, text, report, path)
            return report

    def test_consistent_meta_passes(self):
        text = ROLE_TEXT
        meta = meta_for("role", "rolePack", "角色资料包_测试.md", text,
                        [{"id": "第一篇章", "status": "fully_read", "read_scope": "全篇", "payload_ids": ["基本身份"]}],
                        "stage_or_arc", ["E001", "E002", "E003", "E004", "E005", "E006"])
        report = self.run_meta("role", text, meta)
        result = report.as_dict()
        self.assertTrue(result["ok"], result["errors"])
        self.assertEqual(result["info"]["coverage"]["done"], 1)

    def test_missing_requested_unit_is_error(self):
        text = ROLE_TEXT
        meta = meta_for("role", "rolePack", "角色资料包_测试.md", text,
                        [{"id": "第一篇章", "status": "fully_read", "read_scope": "全篇"}],
                        "stage_or_arc", ["E001"])
        meta["coverage"]["requested_units"].append("第二篇章")
        report = self.run_meta("role", text, meta)
        self.assertIn("coverage-missing-unit", [item["code"] for item in report.errors])

    def test_empty_queries_is_error(self):
        text = ROLE_TEXT
        meta = meta_for("role", "rolePack", "角色资料包_测试.md", text,
                        [{"id": "第一篇章", "status": "fully_read", "read_scope": "全篇"}],
                        "stage_or_arc", ["E001"])
        meta["research"]["queries"] = []
        report = self.run_meta("role", text, meta)
        self.assertIn("research-queries", [item["code"] for item in report.errors])

    def test_unknown_evidence_id_is_error(self):
        text = ROLE_TEXT
        meta = meta_for("role", "rolePack", "角色资料包_测试.md", text,
                        [{"id": "第一篇章", "status": "fully_read", "read_scope": "全篇"}],
                        "stage_or_arc", ["E001"])
        report = self.run_meta("role", text, meta)
        self.assertIn("evidence-unknown", [item["code"] for item in report.errors])

    def test_stale_payload_hash_is_error(self):
        text = ROLE_TEXT
        meta = meta_for("role", "rolePack", "角色资料包_测试.md", text + "\n",
                        [{"id": "第一篇章", "status": "fully_read", "read_scope": "全篇"}],
                        "stage_or_arc", [f"E00{i}" for i in range(1, 7)])
        report = self.run_meta("role", text, meta)
        self.assertIn("stale-payload", [item["code"] for item in report.errors])

    def test_template_id_mismatch_is_error(self):
        text = PLOT_TEXT
        meta = meta_for("plot", "rolePack", "剧情资料_测试.md", text,
                        [{"id": "第一集", "status": "fully_read", "read_scope": "全片"},
                         {"id": "第二集", "status": "partial", "read_scope": "梗概"}],
                        "episode_or_chapter", ["E010"])
        report = self.run_meta("plot", text, meta)
        self.assertIn("meta-template", [item["code"] for item in report.errors])

    def test_coverage_unit_type_mismatch_is_error(self):
        text = PLOT_TEXT
        meta = meta_for("plot", "plotPack", "剧情资料_测试.md", text,
                        [{"id": "第一集", "status": "fully_read", "read_scope": "全片"},
                         {"id": "第二集", "status": "partial", "read_scope": "梗概"}],
                        "stage_or_arc", ["E010"])
        report = self.run_meta("plot", text, meta)
        self.assertIn("coverage-unit-type", [item["code"] for item in report.errors])

    def test_generic_claim_is_error(self):
        text = ROLE_TEXT
        meta = meta_for("role", "rolePack", "角色资料包_测试.md", text,
                        [{"id": "第一篇章", "status": "fully_read", "read_scope": "全篇"}],
                        "stage_or_arc", [f"E00{i}" for i in range(1, 7)])
        meta["research"]["evidence"][0]["claim"] = "支持角色设定"
        report = self.run_meta("role", text, meta)
        self.assertIn("evidence-claim", [item["code"] for item in report.errors])

    def test_missing_stance_is_warning(self):
        text = ROLE_TEXT
        meta = meta_for("role", "rolePack", "角色资料包_测试.md", text,
                        [{"id": "第一篇章", "status": "fully_read", "read_scope": "全篇"}],
                        "stage_or_arc", [f"E00{i}" for i in range(1, 7)])
        del meta["research"]["evidence"][0]["stance"]
        report = self.run_meta("role", text, meta)
        self.assertIn("evidence-stance", [item["code"] for item in report.warnings])

    def test_bad_source_type_is_error(self):
        text = ROLE_TEXT
        meta = meta_for("role", "rolePack", "角色资料包_测试.md", text,
                        [{"id": "第一篇章", "status": "fully_read", "read_scope": "全篇"}],
                        "stage_or_arc", [f"E00{i}" for i in range(1, 7)])
        meta["research"]["opened_sources"][0]["source_type"] = "blog"
        report = self.run_meta("role", text, meta)
        self.assertIn("source-type", [item["code"] for item in report.errors])


class ContractStaticTests(unittest.TestCase):
    def test_contract_lists_all_pieces_with_templates(self):
        contract = qc.CONTRACT
        self.assertEqual(set(contract["pieces"]), {"role", "plot", "setting", "place", "worldrule", "psyfill"})
        for key, piece in contract["pieces"].items():
            with self.subTest(piece=key):
                self.assertTrue((ROOT / piece["path"]).is_file(), piece["path"])

    def test_piece_sections_match_checker_expectation(self):
        for key, piece in qc.CONTRACT["pieces"].items():
            with self.subTest(piece=key):
                self.assertTrue(piece["sections"], "每个类型都要有分类清单")
                self.assertEqual(piece["coverage_unit_type"], piece["coverage_unit_type"].strip())

    def test_route_documents_load_the_search_protocol(self):
        routes = [
            "SKILL.md", "资料台.md", "台账与覆盖门槛.md", "规范/资料格式.md", "命令/ziliao.md",
            "templates/role-pack.md", "templates/plot-pack.md", "templates/setting-pack.md",
            "templates/place-pack.md", "templates/worldrule-pack.md", "templates/psyfill-pack.md",
        ]
        for relative in routes:
            with self.subTest(file=relative):
                text = (ROOT / relative).read_text(encoding="utf-8")
                self.assertTrue("实际联网" in text or "打开来源正文" in text,
                                f"{relative} 没有接入联网核验要求")
                for required in ("dsh-free-search", "web_fetch", "摘要不算", "搜索范围与完整度.md"):
                    self.assertIn(required, text, f"{relative} 缺少执行要求 {required}")

    def test_search_protocol_keeps_hard_rules(self):
        text = (ROOT / "搜索规程.md").read_text(encoding="utf-8")
        for required in ("搜索摘要不代替正文", "打开来源正文", "`S`", "`E`", "fully_read",
                         "stance", "不凭模型记忆", "请求范围单位清单"):
            with self.subTest(required=required):
                self.assertIn(required, text)

    def test_skill_forbids_menu_skipping_network_check(self):
        text = (ROOT / "SKILL.md").read_text(encoding="utf-8")
        for required in ("实际调用联网", "搜索摘要不代替正文", "不能通过选「默认」跳过", "格式通过不代表后二者通过"):
            with self.subTest(required=required):
                self.assertIn(required, text)

    def test_gate_documents_sidecar_example_is_valid_json(self):
        text = (ROOT / "台账与覆盖门槛.md").read_text(encoding="utf-8")
        blocks = text.split("```json")
        self.assertGreaterEqual(len(blocks), 3, "台账文档应包含结构与空白两份 JSON 示例")
        for block in blocks[1:]:
            body = block.split("```")[0]
            parsed = json.loads(body)
            self.assertIn("coverage", parsed)
            self.assertIn("research", parsed)

    def test_search_protocol_names_plugin_tools_and_engine_owner(self):
        text = (ROOT / "搜索规程.md").read_text(encoding="utf-8")
        for required in ("dsh-free-search", "web_search", "multi_search", "advanced_search",
                         "platform_search", "domain_search", "research", "cache_search", "web_fetch",
                         "/free-search-engine", "不修改引擎偏好", "搜索与抓取正文是同一个插件"):
            with self.subTest(required=required):
                self.assertIn(required, text)

    def test_scope_gate_covers_entities_and_does_not_equate_saturation_with_reading(self):
        text = (ROOT / "搜索范围与完整度.md").read_text(encoding="utf-8")
        for required in ("人物全表与分期", "人际关系与知情边界", "剧情、旁线与历史", "大地理与路线",
                         "场景与生活空间", "力量、技能与成长", "物品、设备与资源", "种族、生态与异常",
                         "组织、家族与权力", "社会制度与生活文化", "经济、旅行与服务", "纪年、语言与世界边界",
                         "维度与范围表", "实体与分期表", "关联与知情表", "查询、缺口与下一批表",
                         "拆批只改变执行顺序，不缩小全局请求范围", "part_id::E001",
                         "不能替代原作通读或事实通过", "本批完整、全局未完", "运行配置",
                         "不自动执行全域搜索", "不判定事实真假"):
            with self.subTest(required=required):
                self.assertIn(required, text)

    def test_templates_keep_type_specific_scope_checks(self):
        required_by_kind = {
            "role": ("人物盘点", "身份与关系", "能力与资源", "按阶段分别成件", "反例"),
            "plot": ("完整目录", "重要人物支线", "前置条件", "持续影响", "拆批不缩小全局范围"),
            "setting": ("组织与制度", "加入退出", "惩罚", "失败与副作用", "种族与生态"),
            "place": ("逐层盘点", "入口出口", "入境费", "分期", "物理空间"),
            "worldrule": ("纪年/历法", "经济与通行", "地区", "年代", "边界与反例"),
            "psyfill": ("日常", "反例", "阶段变化", "同一场景", "留缺口"),
        }
        for kind, terms in required_by_kind.items():
            text = (ROOT / qc.CONTRACT["pieces"][kind]["path"]).read_text(encoding="utf-8")
            for term in terms:
                with self.subTest(kind=kind, term=term):
                    self.assertIn(term, text)

    def test_default_search_all_routes_and_templates(self):
        for relative in ("SKILL.md", "资料台.md", "搜索范围与完整度.md", "搜索规程.md", "命令/ziliao.md"):
            with self.subTest(file=relative):
                text = (ROOT / relative).read_text(encoding="utf-8")
                self.assertIn("搜索全部", text)
        skill = (ROOT / "SKILL.md").read_text(encoding="utf-8")
        for required in ("默认模式：搜索全部", "六类资料", "不逐件等待子菜单", "剧透边界优先"):
            self.assertIn(required, skill)
        command = (ROOT / "命令/ziliao.md").read_text(encoding="utf-8")
        self.assertIn("只给作品名或泛化", command)
        self.assertIn("默认搜索全部 →", command)
        self.assertNotIn("作品名 → 剧情资料包", command)
        for piece in qc.CONTRACT["pieces"].values():
            with self.subTest(template=piece["path"]):
                text = (ROOT / piece["path"]).read_text(encoding="utf-8")
                self.assertIn("搜索全部模式直接采用全量默认值，不逐件等待子菜单", text)
                self.assertNotIn("默认只查当前阶段", text)
        role = (ROOT / "templates/role-pack.md").read_text(encoding="utf-8")
        self.assertIn("全部人物与全部阶段", role)
        scope = (ROOT / "搜索范围与完整度.md").read_text(encoding="utf-8")
        self.assertIn("分版本建表、分批检索", scope)
        self.assertIn("不改引擎选择", scope)

    def test_command_copy_matches_skill_command(self):
        outer_command = ROOT.parent / "commands" / "ziliao.md"
        if not outer_command.is_file():
            self.skipTest("outer command copy is not part of the installed skill")
        self.assertEqual((ROOT / "命令" / "ziliao.md").read_bytes(),
                         outer_command.read_bytes())

    def test_all_six_template_examples_preserve_format_compatibility(self):
        for kind, piece in qc.CONTRACT["pieces"].items():
            with self.subTest(kind=kind):
                template = (ROOT / piece["path"]).read_text(encoding="utf-8")
                payload = template.split("```\n", 1)[1].split("```", 1)[0].strip()
                report = qc.check_text(kind, payload)
                self.assertTrue(report.as_dict()["ok"], report.as_dict()["errors"])
                self.assertEqual(report.as_dict()["facts"], "not_checked")


if __name__ == "__main__":
    unittest.main()
