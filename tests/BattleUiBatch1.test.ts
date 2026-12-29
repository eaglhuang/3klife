/**
 * BattleUiBatch1 — 戰場 UI 第一批（殼戰法灰態、名牌攻擊不淡出、骨架檔刪除、暫定數值）
 *
 * - 殼戰法（pendingEffect）在虎符卡上灰掉並標示「效果待補」；已實作戰法不受影響。
 * - 名牌戰鬥淡出的預設值為 1（攻擊時不再淡到 12%）；data 與內建預設一致。
 * - 未使用骨架 BattleHudOverlayCompositePanel.ts 已刪除。
 * - 對酒當歌攻速幅度 +15% 只以 provisional 資料存在，不接入戰鬥規則。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { isBattleSkillImplemented, resolveBattleSkillProfile } from '../assets/scripts/battle/skills/BattleSkillProfiles';
import { buildTallyCardFaceB } from '../assets/scripts/core/systems/TallyCardStyle';
import { isTallyCardPendingEffect } from '../assets/scripts/ui/shared/TallyPendingEffect';
import { DEFAULT_BATTLE_UI_FEEDBACK } from '../assets/scripts/battle/shared/BattleUiFeedback';
import { FORTRESS_BAR_ROW } from '../assets/scripts/core/systems/FortressBarView';
import { keepNameplateForReducedDebuff, nameplateShown, plateFocusIdsForTargeting } from '../assets/scripts/battle/shared/NameplateVisibility';

const ROOT = path.resolve(__dirname, '..');

function readJson(rel: string): any {
    return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
}

export function createBattleUiBatch1Suite(): TestSuite {
    const suite = new TestSuite('BattleUiBatch1 (戰場 UI 第一批)');

    suite.test('殼戰法判定：殼（pendingEffect）為待補；已實作戰法與無綁定卡不待補', () => {
        assert.isTrue(isTallyCardPendingEffect({ battleSkillId: 'tally-nan-man-yong-shi' }), '殼戰法應待補');
        assert.isFalse(isTallyCardPendingEffect({ battleSkillId: 'tally-charge' }), '已實作戰法不待補');
        assert.isFalse(isTallyCardPendingEffect({}), '沒有綁定戰法不待補');
        assert.isTrue(resolveBattleSkillProfile('tally-nan-man-yong-shi')?.pendingEffect === true);
        assert.isTrue(isBattleSkillImplemented("tally-charge"));
    });

    suite.test('殼卡面：灰態＋「效果待補」；已實作卡不灰、不顯示待補字', () => {
        const base = { unitName: '測試兵', rarity: 'normal', cost: 10, collectionState: 'ACQUIRED' as const };
        const pending = buildTallyCardFaceB({ ...base, pendingEffect: true });
        assert.isTrue(pending.grayed, '殼卡應灰態');
        assert.equals('效果待補', pending.pendingText);
        const ok = buildTallyCardFaceB({ ...base, pendingEffect: false });
        assert.isFalse(ok.grayed, '已實作卡不灰');
        assert.equals('', ok.pendingText);
    });

    suite.test('殼卡與出戰中共用標籤位時，殼卡不被「出戰中」蓋掉邏輯錯誤（pendingText 獨立存在）', () => {
        const face = buildTallyCardFaceB({ unitName: '測試兵', rarity: 'normal', cost: 10, collectionState: 'ACQUIRED', pendingEffect: true, deployed: false });
        assert.equals('', face.deployedText);
        assert.equals('效果待補', face.pendingText);
    });

    suite.test('名牌戰鬥淡出預設為 1（攻擊不淡到 12%）；data 與內建預設一致', () => {
        assert.equals(1, DEFAULT_BATTLE_UI_FEEDBACK.nameplate.combatAlpha);
        const data = readJson('assets/resources/data/battle-ui-feedback.json');
        assert.equals(1, data.nameplate.combatAlpha);
    });

    suite.test('未使用骨架 BattleHudOverlayCompositePanel.ts 已刪除（含 .meta）', () => {
        const rel = 'assets/scripts/ui/components/BattleHudOverlayCompositePanel.ts';
        assert.isFalse(fs.existsSync(path.join(ROOT, rel)), `${rel} 應已刪除`);
        assert.isFalse(fs.existsSync(path.join(ROOT, rel + '.meta')), `${rel}.meta 應已刪除`);
    });

    suite.test('對酒當歌攻速 +15% 只存在 provisional 資料；戰法 profile 不含攻速欄位', () => {
        const data = readJson('assets/resources/data/battle-provisional-values.json');
        const entry = (data.entries as any[]).find((e) => e.battleSkillId === 'cao-cao-revelry' && e.key === 'attackSpeedBonusRatio');
        assert.isTrue(!!entry, '應有對酒當歌攻速暫定條目');
        assert.equals(0.15, entry.value);
        assert.equals('provisional', entry.status);
        const profile = resolveBattleSkillProfile('cao-cao-revelry') as unknown as Record<string, unknown>;
        assert.isFalse('attackSpeedBonusRatio' in profile, '暫定攻速不得接入戰法 profile');
    });

    suite.test('陣地雙條版面：位於資源條（帶 108–184）之下、我方左與敵方右互不重疊，812 寬內可容納', () => {
        const L = FORTRESS_BAR_ROW;
        assert.isTrue(L.top >= L.resourceBarBottom, `陣地條頂 ${L.top} 應在資源條底 ${L.resourceBarBottom} 之下`);
        const center = 812 / 2;
        const playerRight = center - L.gap / 2;
        const playerLeft = playerRight - L.barWidth;
        const enemyLeft = center + L.gap / 2;
        const enemyRight = enemyLeft + L.barWidth;
        assert.isTrue(playerRight <= enemyLeft, `我方右緣 ${playerRight} 不得超過敵方左緣 ${enemyLeft}`);
        assert.isTrue(playerLeft >= 0 && enemyRight <= 812, '812 寬下兩條都應在畫面內');
    });

    suite.test('名牌規則：血量未滿或瞄準中才顯示；滿血且未瞄準隱藏', () => {
        assert.isFalse(nameplateShown(500, 500, false), '滿血未瞄準應隱藏');
        assert.isTrue(nameplateShown(499, 500, false), '受傷應顯示');
        assert.isTrue(nameplateShown(500, 500, true), '瞄準中滿血也要顯示');
        assert.isTrue(nameplateShown(0, 500, false), '血量歸零仍不隱藏（死亡流程另管）');
    });

    suite.test('減少動態減益保底：滿血有減益時名牌（含狀態圖示）仍顯示；未開減少動態行為不變', () => {
        assert.isTrue(keepNameplateForReducedDebuff(true, true), '減少動態＋有減益應保底');
        assert.isFalse(keepNameplateForReducedDebuff(true, false), '減少動態但無減益不保底');
        assert.isFalse(keepNameplateForReducedDebuff(false, true), '未開減少動態不保底（行為與原規則相同）');
        assert.isTrue(nameplateShown(500, 500, false, keepNameplateForReducedDebuff(true, true)), '滿血減益應顯示名牌');
        assert.isFalse(nameplateShown(500, 500, false, keepNameplateForReducedDebuff(false, true)), '未開減少動態的滿血減益仍隱藏');
    });

    suite.test('瞄準焦點：敵方瞄準只取存活敵軍與該方主將 key，不含我方與陣亡者', () => {
        const units = [
            { id: 'e1', faction: 2, isDead: () => false },
            { id: 'e2', faction: 2, isDead: () => true },
            { id: 'p1', faction: 1, isDead: () => false },
        ];
        const ids = plateFocusIdsForTargeting(units, 2, ['general:2']);
        assert.equals(['e1', 'general:2'].join(','), ids.join(','));
    });

    return suite;
}
