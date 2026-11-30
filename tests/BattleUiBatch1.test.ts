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

const ROOT = path.resolve(__dirname, '..');

function readJson(rel: string): any {
    return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
}

export function createBattleUiBatch1Suite(): TestSuite {
    const suite = new TestSuite('BattleUiBatch1 (戰場 UI 第一批)');

    suite.test('殼戰法判定：殼（pendingEffect）為待補；已實作戰法與無綁定卡不待補', () => {
        assert.isTrue(isTallyCardPendingEffect({ battleSkillId: 'tally-shen-wei' }), '殼戰法應待補');
        assert.isFalse(isTallyCardPendingEffect({ battleSkillId: 'tally-charge' }), '已實作戰法不待補');
        assert.isFalse(isTallyCardPendingEffect({}), '沒有綁定戰法不待補');
        assert.isTrue(resolveBattleSkillProfile('tally-shen-wei')?.pendingEffect === true);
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

    return suite;
}
