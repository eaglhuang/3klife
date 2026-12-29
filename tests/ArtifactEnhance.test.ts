/**
 * ArtifactEnhance — 神器強化計算純邏輯測試。
 * 數字為 provisional（除成功率上限 0.95 與暴擊率 ×0.04 外），本測試驗證規則與邊界，不驗數值是否合理。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ARTIFACT_ENHANCE_CONFIG,
    enhanceArtifact,
    enhanceChance,
    type ArtifactEnhanceConfig,
} from '../assets/scripts/core/systems/ArtifactEnhance';
import lifeSkillsJson from '../assets/resources/data/life-skills-config.json';
import artifactEnhanceJson from '../assets/resources/data/artifact-enhance.provisional.json';

/** 依序吐出固定亂數的 rng。 */
function seq(vals: number[]): () => number {
    let i = 0;
    return () => {
        const v = vals[i];
        i += 1;
        return v;
    };
}

const CFG = ARTIFACT_ENHANCE_CONFIG;

export function createArtifactEnhanceSuite(): TestSuite {
    const suite = new TestSuite('ArtifactEnhance (神器強化計算)');

    suite.test('設定檔格式：陣列長度與上限一致，成功率上限為 0.95，暴擊係數為 0.04', () => {
        assert.equals(CFG.maxArtifactLevel, (artifactEnhanceJson as unknown as ArtifactEnhanceConfig).maxArtifactLevel, '讀入值');
        assert.equals(CFG.maxArtifactLevel, CFG.baseSuccessByLevel.length, '基礎成功率表長度應等於神器最高級');
        assert.equals(CFG.maxArtifactLevel, CFG.materialCostByLevel.length, '材料表長度應等於神器最高級');
        assert.equals(CFG.maxShopLevel + 1, CFG.shopSuccessBonusByLevel.length, '店鋪表應含 0～最高級');
        assert.equals(lifeSkillsJson.maxLevel, CFG.maxSkillLevel, '技能最高級要和生活技能一致');
        assert.equals(0.95, CFG.successCap, '成功率上限');
        assert.equals(0.04, CFG.critPerSkillLevel, '暴擊每級 4%');
    });

    suite.test('暴擊率 = 技能等級 × 4%', () => {
        const r = enhanceChance({ artifactLevel: 0, skillLevel: 3, shopLevel: 0 });
        assert.isTrue(r.ok, '應成功計算');
        if (r.ok) assert.equals(0.12, r.critRate, '技能 3 應為 12%');
        const top = enhanceChance({ artifactLevel: 0, skillLevel: 5, shopLevel: 0 });
        if (top.ok) assert.equals(0.2, top.critRate, '技能 5（最高級）應為 20%');
    });

    suite.test('成功率組成：基礎 + 技能加成 + 店鋪加成', () => {
        // 等級 1 基礎 0.75；技能 2 → +0.04；店鋪 3 → +0.09；合計 0.88
        const r = enhanceChance({ artifactLevel: 1, skillLevel: 2, shopLevel: 3 });
        assert.isTrue(r.ok, '應成功計算');
        if (r.ok) assert.equals(0.88, r.successRate, '成功率組成');
    });

    suite.test('成功率上限 0.95（高技能高店鋪不超過上限）', () => {
        const r = enhanceChance({ artifactLevel: 0, skillLevel: 5, shopLevel: 5 });
        if (r.ok) assert.equals(0.95, r.successRate, '應被上限截住');
    });

    suite.test('非法輸入回 invalid_input，不丟錯（NaN、非整數、負數、超過上限）', () => {
        const bad: { artifactLevel: number; skillLevel: number; shopLevel: number }[] = [
            { artifactLevel: NaN, skillLevel: 0, shopLevel: 0 },
            { artifactLevel: 1.5, skillLevel: 0, shopLevel: 0 },
            { artifactLevel: -1, skillLevel: 0, shopLevel: 0 },
            { artifactLevel: 0, skillLevel: -2, shopLevel: 0 },
            { artifactLevel: 0, skillLevel: 6, shopLevel: 0 },
            { artifactLevel: 0, skillLevel: 0, shopLevel: 6 },
            { artifactLevel: 0, skillLevel: Infinity, shopLevel: 0 },
            { artifactLevel: 6, skillLevel: 0, shopLevel: 0 },
        ];
        for (const input of bad) {
            const r = enhanceChance(input);
            assert.isFalse(r.ok, `應拒絕 ${JSON.stringify(input)}`);
            if (!r.ok) assert.equals('invalid_input', r.reason, `原因應為 invalid_input：${JSON.stringify(input)}`);
        }
    });

    suite.test('已達最高級回 max_level，不可強化', () => {
        const input = { artifactLevel: CFG.maxArtifactLevel, skillLevel: 5, shopLevel: 2 };
        const r = enhanceChance(input);
        assert.isFalse(r.ok, '最高級應拒絕');
        if (!r.ok) assert.equals('max_level', r.reason, '原因應為 max_level');
        const e = enhanceArtifact(input, seq([0, 0]));
        assert.isFalse(e.ok, '強化也應拒絕');
    });

    suite.test('rng 超出 [0, 1) 丟錯（呼叫端錯誤）', () => {
        assert.throws(() => enhanceArtifact({ artifactLevel: 0, skillLevel: 0, shopLevel: 0 }, seq([1, 0])), 'rng 回傳 1 應丟錯');
        assert.throws(() => enhanceArtifact({ artifactLevel: 0, skillLevel: 0, shopLevel: 0 }, seq([NaN, 0])), 'rng 回傳 NaN 應丟錯');
    });

    suite.test('擲骰順序：先成功、後暴擊；r < 機率 即命中', () => {
        // 等級 0、技能 0、店鋪 0：成功率 0.9，暴擊率 0
        const input = { artifactLevel: 0, skillLevel: 0, shopLevel: 0 };
        const hit = enhanceArtifact(input, seq([0.89, 0.99]));
        assert.isTrue(hit.ok && hit.success, '0.89 < 0.9 應成功');
        const miss = enhanceArtifact(input, seq([0.9, 0.0]));
        assert.isTrue(miss.ok && !miss.success, '0.9 不小於 0.9 應失敗');
        assert.isTrue(hit.ok && !hit.crit, '暴擊率 0 時不應暴擊');
    });

    suite.test('成功：等級 +1，不超過最高級', () => {
        const r = enhanceArtifact({ artifactLevel: 2, skillLevel: 0, shopLevel: 0 }, seq([0, 0.99]));
        assert.isTrue(r.ok, '應成功');
        if (r.ok) {
            assert.isTrue(r.success, '應成功');
            assert.equals(2, r.levelBefore, '強化前等級');
            assert.equals(3, r.levelAfter, '成功後 +1');
        }
    });

    suite.test('失敗：只扣材料，不掉級、不壞', () => {
        const r = enhanceArtifact({ artifactLevel: 3, skillLevel: 0, shopLevel: 0 }, seq([0.99, 0.99]));
        assert.isTrue(r.ok, '應回傳結果');
        if (r.ok) {
            assert.isFalse(r.success, '應失敗');
            assert.equals(3, r.levelAfter, '失敗等級不變');
            assert.equals(CFG.materialCostByLevel[3], r.materialSpent, '失敗扣全額材料（無暴擊）');
            assert.equals(0, r.materialRefund, '無暴擊不退材料');
        }
    });

    suite.test('暴擊退一半材料：偶數材料', () => {
        // 等級 0 材料 10；技能 5 → 暴擊 20%；第二次擲 0.1 < 0.2 暴擊
        const r = enhanceArtifact({ artifactLevel: 0, skillLevel: 5, shopLevel: 0 }, seq([0.99, 0.1]));
        assert.isTrue(r.ok && r.crit, '應暴擊');
        if (r.ok) {
            assert.equals(10, r.materialCost, '材料 10');
            assert.equals(5, r.materialRefund, '退回 5');
            assert.equals(5, r.materialSpent, '實際消耗 5');
        }
    });

    suite.test('暴擊退一半材料：奇數材料向下取整（退 floor，消耗 ceil）', () => {
        // 等級 3 材料 45 → 退 22、消耗 23
        const r = enhanceArtifact({ artifactLevel: 3, skillLevel: 5, shopLevel: 0 }, seq([0.99, 0.0]));
        assert.isTrue(r.ok && r.crit, '應暴擊');
        if (r.ok) {
            assert.equals(45, r.materialCost, '材料 45');
            assert.equals(22, r.materialRefund, '奇數退回向下取整為 22');
            assert.equals(23, r.materialSpent, '實際消耗 23');
            assert.equals(45, r.materialRefund + r.materialSpent, '退回加消耗應等於材料');
        }
    });

    suite.test('暴擊與成功可同時發生：成功升級，且仍退一半材料', () => {
        const r = enhanceArtifact({ artifactLevel: 1, skillLevel: 5, shopLevel: 5 }, seq([0.0, 0.0]));
        assert.isTrue(r.ok, '應回傳結果');
        if (r.ok) {
            assert.isTrue(r.success && r.crit, '兩者皆發生');
            assert.equals(2, r.levelAfter, '成功升級');
            assert.equals(10, r.materialRefund, '材料 20 退 10');
        }
    });

    suite.test('同一組輸入與亂數必得同一結果（可重現）', () => {
        const input = { artifactLevel: 2, skillLevel: 4, shopLevel: 2 };
        const a = enhanceArtifact(input, seq([0.42, 0.07]));
        const b = enhanceArtifact(input, seq([0.42, 0.07]));
        assert.equals(JSON.stringify(a), JSON.stringify(b), '相同輸入應相同輸出');
    });

    return suite;
}
