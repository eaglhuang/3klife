/**
 * LifeThrowInjury.test.ts — 生活層切磋傷勢（PROG-2-12564 段二 B）與存檔上限（C 之前的整包 4KB 最壞情況）
 * 覆蓋：切磋不受傷；認真單挑輸方只有輕傷、休 1 季、屬性×0.9、診所可治；輕傷表 16 筆上限、季末過期清除；
 * 整包最壞情況（兩表與帳本都滿）仍 ≤ 4KB。
 */
import { assert, TestSuite } from './TestRunner';
import { simulateDuel } from '../assets/scripts/core/life/duel/DuelSim';
import type { DuelFighter, DuelInput } from '../assets/scripts/shared/presentation/duel/DuelTypes';
import { emptyLedger } from '../assets/scripts/core/life/throw/LifeThrow';
import {
    LIFE_THROW_DUEL_TRACK_MAX, LIFE_THROW_INJURY_TRACK_MAX, LIFE_THROW_SAVE_MAX_BYTES, clinicCure, emptyLifeThrowSave,
    guardLifeThrowSave, injuredStatMul, isLightInjured, lifeThrowSaveOf, recordLightInjury, type LifeThrowSave,
} from '../assets/scripts/core/life/throw/LifeThrowSave';

const guan: DuelFighter = { id: 'guanyu', force: 97, intellect: 75 };
const weak: DuelFighter = { id: 'weak', force: 40, intellect: 40 };
const input = (over: Partial<DuelInput> = {}): DuelInput => ({ a: guan, b: weak, mode: 'serious', seed: 1, ...over });
const silent = { warn: (_m: string): void => undefined };

/** 最壞情況：48 位武將各單挑、16 位輕傷、丟擲帳本 14 次各表全滿（id 取接近實際長度） */
export function worstCase(season: number, day: number): LifeThrowSave {
    let save = emptyLifeThrowSave();
    for (let i = 0; i < LIFE_THROW_DUEL_TRACK_MAX; i++) {
        save = { ...save, duelSeason: season, duelByGeneral: { ...save.duelByGeneral, [`general_${String(i).padStart(3, '0')}_x`]: 3 } };
    }
    for (let i = 0; i < LIFE_THROW_INJURY_TRACK_MAX; i++) save = recordLightInjury(save, `general_${String(i).padStart(3, '0')}_x`, season);
    const led = emptyLedger(day, season);
    led.throwsToday = 14;
    led.romanceDay = 3; led.duelDay = 2; led.matchSeason = 6;
    for (let i = 0; i < 14; i++) {
        const k = `person_${String(i).padStart(3, '0')}_aa`;
        led.subject[k] = 3;
        led.pair[`${k}>target_${String(i).padStart(3, '0')}_bb`] = 2;
        led.zone[`${k}|zone_sam_cc`] = 3;
        led.eventDay[`life_throw_event_${i}`] = 1;
        led.eventSeason[`life_throw_event_${i}`] = 2;
        led.eventLast[`life_throw_event_${i}`] = 100 + i;
    }
    return { ...save, ledger: led };
}

export function createLifeThrowInjurySuite(): TestSuite {
    const suite = new TestSuite('LifeThrowInjury 切磋傷勢與存檔上限 (PROG-2-12564 B)');

    suite.test('切磋（friendly）不受傷：強弱對打也只是 draw、無傷勢', () => {
        for (let s = 1; s <= 200; s++) {
            const r = simulateDuel(input({ mode: 'friendly', a: guan, b: weak, seed: s }));
            assert.equals('draw', r.outcomeTier);
            assert.isTrue(r.injury === null && r.capturedId === null);
        }
    });

    suite.test('認真單挑輸方只有輕傷，且一律輕傷（不升重傷）', () => {
        let kos = 0;
        for (let s = 1; s <= 200; s++) {
            const r = simulateDuel(input({ seed: s }));
            if (!r.ko) continue;
            kos++;
            assert.equals('lightInjury', r.outcomeTier);
            assert.equals('light', r.injury!.level);
        }
        assert.isTrue(kos > 0);
    });

    suite.test('輕傷休 1 季：當季未痊癒，下一季可再上場', () => {
        const save = recordLightInjury(emptyLifeThrowSave(), 'weak', 5);
        assert.isTrue(isLightInjured(save, 'weak', 5));
        assert.isFalse(isLightInjured(save, 'weak', 6));
        assert.isFalse(isLightInjured(save, 'nobody', 5));
        assert.equals(0.9, injuredStatMul(save, 'weak', 5));
        assert.equals(1, injuredStatMul(save, 'weak', 6));
        // 季末存檔整理即清除
        assert.equals(undefined, lifeThrowSaveOf(save, 6).lightInjury['weak']);
        assert.equals(6, lifeThrowSaveOf(save, 5).lightInjury['weak']);
    });

    suite.test('診所可治：治療後立即痊癒，屬性倍率回 1', () => {
        const save = recordLightInjury(emptyLifeThrowSave(), 'weak', 5);
        const cured = clinicCure(save, 'weak');
        assert.isFalse(isLightInjured(cured, 'weak', 5));
        assert.equals(1, injuredStatMul(cured, 'weak', 5));
        assert.isTrue(clinicCure(cured, 'weak') === cured);
    });

    suite.test('輕傷表上限 16：第 17 位輕傷丟掉恢復最早的一筆，表內人數不超過 16', () => {
        let save = emptyLifeThrowSave();
        for (let i = 0; i < LIFE_THROW_INJURY_TRACK_MAX; i++) save = recordLightInjury(save, 'g' + i, 3);
        save = recordLightInjury(save, 'extra', 3);
        assert.equals(LIFE_THROW_INJURY_TRACK_MAX, Object.keys(save.lightInjury).length);
        assert.isTrue(isLightInjured(save, 'extra', 3));
    });

    suite.test('讀檔守衛：輕傷超過 16 筆時只留 16 筆', () => {
        const raw: Record<string, number> = {};
        for (let i = 0; i < 20; i++) raw['g' + i] = 1 + i;
        const g = guardLifeThrowSave({ lightInjury: raw }, silent);
        assert.equals(LIFE_THROW_INJURY_TRACK_MAX, Object.keys(g.lightInjury).length);
    });

    suite.test('整包最壞情況（兩表與帳本都滿）序列化 ≤ 4KB', () => {
        const save = lifeThrowSaveOf(worstCase(2, 3), 2, 3);
        const size = JSON.stringify(save).length;
        assert.isTrue(size <= LIFE_THROW_SAVE_MAX_BYTES, `最壞情況 ${size} bytes`);
        assert.equals(LIFE_THROW_INJURY_TRACK_MAX, Object.keys(save.lightInjury).length);
        assert.equals(LIFE_THROW_DUEL_TRACK_MAX, Object.keys(save.duelByGeneral).length);
    });

    return suite;
}
