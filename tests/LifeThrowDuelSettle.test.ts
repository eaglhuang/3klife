/**
 * LifeThrowDuelSettle.test.ts — 丟擲單挑確認後的結算（段三 B 純邏輯部分）
 * 覆蓋：確認→結算→次數寫入（recordDuel）與認真單挑輸方輕傷（recordLightInjury）；切磋不受傷；
 * 演武場點到為止不計次數；輕傷休 1 季、季末痊癒；存檔經 lifeThrowSaveOf 後仍保留。
 */
import { assert, TestSuite } from './TestRunner';
import { settleThrowDuel, throwDuelFighter, checkThrowDuel } from '../assets/scripts/core/life/duel/DuelThrowInvite';
import { emptyLifeThrowSave, isLightInjured, lifeThrowSaveOf, type LifeThrowSave } from '../assets/scripts/core/life/throw/LifeThrowSave';
import { duelRemainingOf, duelsThisQuarterOf } from '../assets/scripts/core/life/duel/DuelInvite';
import type { DuelFighter } from '../assets/scripts/shared/presentation/duel/DuelTypes';

const SEASON = 3;
const inviter: DuelFighter = { id: 'guanyu', force: 97, intellect: 75 };
const weak: DuelFighter = { id: 'weak', force: 40, intellect: 40 };

/** 找一個會讓 a（inviter）輸的種子（serious 模式下輸方有輕傷） */
function seedWhere(pred: (r: ReturnType<typeof settleThrowDuel>['result']) => boolean, mode: 'serious' | 'friendly', a: DuelFighter, b: DuelFighter): number {
    for (let s = 1; s <= 500; s++) {
        const out = settleThrowDuel({ save: emptyLifeThrowSave(), season: SEASON, mode, atArena: false, inviter: a, target: b, seed: s });
        if (pred(out.result)) return s;
    }
    throw new Error('找不到符合條件的種子');
}

export function createLifeThrowDuelSettleSuite(): TestSuite {
    const suite = new TestSuite('LifeThrowDuelSettle 丟擲單挑結算 (段三 B)');

    suite.test('認真單挑：次數 +1、輸方（被邀者）記輕傷、本季仍受限', () => {
        const seed = seedWhere((r) => r.winner === 'a', 'serious', inviter, weak);
        const out = settleThrowDuel({ save: emptyLifeThrowSave(), season: SEASON, mode: 'serious', atArena: false, inviter, target: weak, seed });
        assert.equals(1, duelsThisQuarterOf(out.save, weak.id, SEASON));
        assert.equals(2, duelRemainingOf(out.save, weak.id, SEASON));
        assert.isTrue(out.result.injury !== null, '認真單挑輸方應有傷勢');
        assert.equals(weak.id, out.result.injury!.targetId);
        assert.isTrue(isLightInjured(out.save, weak.id, SEASON), '輸方應輕傷');
    });

    suite.test('認真單挑：輸的是邀約者時，邀約者記輕傷；被邀者不受傷', () => {
        // 邀約者弱、被邀者強：被邀者勝，邀約者（輸方）記輕傷
        const seed = seedWhere((r) => r.winner === 'b', 'serious', weak, inviter);
        const out = settleThrowDuel({ save: emptyLifeThrowSave(), season: SEASON, mode: 'serious', atArena: false, inviter: weak, target: inviter, seed });
        assert.equals(weak.id, out.result.injury!.targetId);
        assert.isTrue(isLightInjured(out.save, weak.id, SEASON));
        assert.isFalse(isLightInjured(out.save, inviter.id, SEASON));
        assert.equals(1, duelsThisQuarterOf(out.save, inviter.id, SEASON), '次數仍記在被邀者（此例為 guanyu）身上');
    });

    suite.test('切磋（friendly）不受傷：injury 為 null、不記輕傷，次數照計', () => {
        for (let s = 1; s <= 60; s++) {
            const out = settleThrowDuel({ save: emptyLifeThrowSave(), season: SEASON, mode: 'friendly', atArena: false, inviter, target: weak, seed: s });
            assert.isTrue(out.result.injury === null, '切磋不應有傷勢');
            assert.isFalse(isLightInjured(out.save, weak.id, SEASON));
            assert.equals(1, duelsThisQuarterOf(out.save, weak.id, SEASON));
        }
    });

    suite.test('演武場點到為止不計本季次數（與 checkDuelInvite 同規則）', () => {
        const out = settleThrowDuel({ save: emptyLifeThrowSave(), season: SEASON, mode: 'friendly', atArena: true, inviter, target: weak, seed: 5 });
        assert.equals(0, duelsThisQuarterOf(out.save, weak.id, SEASON));
    });

    suite.test('次數用到上限後，資格檢查擋下（quarterCap）；結算不再加次數', () => {
        let save: LifeThrowSave = emptyLifeThrowSave();
        for (let i = 0; i < 3; i++) save = settleThrowDuel({ save, season: SEASON, mode: 'friendly', atArena: false, inviter, target: weak, seed: i + 1 }).save;
        assert.equals(3, duelsThisQuarterOf(save, weak.id, SEASON));
        const check = checkThrowDuel({ save, season: SEASON, mode: 'friendly', atArena: false, inviterAge: 30, targetId: weak.id, targetAge: 30 });
        assert.isFalse(check.ok);
        assert.equals('quarterCap', check.reason);
        const again = settleThrowDuel({ save, season: SEASON, mode: 'friendly', atArena: false, inviter, target: weak, seed: 9 }).save;
        assert.equals(3, duelsThisQuarterOf(again, weak.id, SEASON));
    });

    suite.test('輕傷休 1 季：下一季痊癒，資格檢查不再擋輕傷', () => {
        const seed = seedWhere((r) => r.winner === 'a', 'serious', inviter, weak);
        const out = settleThrowDuel({ save: emptyLifeThrowSave(), season: SEASON, mode: 'serious', atArena: false, inviter, target: weak, seed });
        assert.isTrue(isLightInjured(out.save, weak.id, SEASON));
        assert.isFalse(isLightInjured(out.save, weak.id, SEASON + 1), '休 1 季後應痊癒');
        const saved = lifeThrowSaveOf(out.save, SEASON + 1, 1);
        assert.isFalse(isLightInjured(saved, weak.id, SEASON + 1));
    });

    suite.test('存檔整理後次數與輕傷仍保留（同季）', () => {
        const seed = seedWhere((r) => r.winner === 'a', 'serious', inviter, weak);
        const out = settleThrowDuel({ save: emptyLifeThrowSave(), season: SEASON, mode: 'serious', atArena: false, inviter, target: weak, seed });
        const saved = lifeThrowSaveOf(out.save, SEASON, 1);
        assert.equals(1, duelsThisQuarterOf(saved, weak.id, SEASON));
        assert.isTrue(isLightInjured(saved, weak.id, SEASON));
    });

    suite.test('throwDuelFighter：輕傷中帶 light、缺屬性給 50', () => {
        const f = throwDuelFighter('x', undefined, true);
        assert.equals('light', f.injury ?? 'none');
        assert.equals(50, f.force);
        assert.equals(50, f.intellect);
    });

    return suite;
}
