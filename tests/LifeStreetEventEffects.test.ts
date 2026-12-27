/**
 * LifeStreetEventEffects.test.ts — 街頭小事「花費與效果列」與新效果（軍糧／親子／體力／機率）純邏輯測試
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    LifeStreetEventModel, canAffordStreetEffect, formatStreetEffectLines, resolveStreetChance, streetEffectShortfall,
    validateStreetEventData, type StreetEventData, type StreetEventEffect,
} from '../assets/scripts/ui/life/LifeStreetEventModel';
import { applyStreetEventOutcome, type StreetEventApplyDeps } from '../assets/scripts/ui/life/LifeStreetEventApply';

const RES = path.join(__dirname, '..', 'assets', 'resources');
const data = JSON.parse(fs.readFileSync(path.join(RES, 'data', 'life-street-events.json'), 'utf8')) as StreetEventData;
const tr = (k: string, ...a: string[]) => `${k}${a.length ? `[${a.join(',')}]` : ''}`;

function deps(log: string[], extra: Partial<StreetEventApplyDeps> = {}): StreetEventApplyDeps {
    return {
        hasGeneral: () => true,
        settle: async (a) => { log.push(`settle:${a.silver}:${a.friendship}`); return { ok: true }; },
        practice: () => ({ ok: true }),
        save: async () => undefined,
        ...extra,
    };
}

function outcome(effect: StreetEventEffect) {
    return { eventId: 'x', generalId: 'liu-bei', replyKey: 'k', effect };
}

export function createLifeStreetEventEffectsSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetEventEffects（街頭小事花費列與軍糧／機率）');
    suite.test('舊事件（無 detail）：選項文字與舊版相同，不加效果列', () => {
        const m = new LifeStreetEventModel(data);
        m.drawForDay('2026-12-28');
        assert.isFalse(m.detailed);
    });

    suite.test('花費不足：差額算得出，夠付就不差', () => {
        assert.equals(15, streetEffectShortfall({ silver: -40 }, { silver: 25, grain: 0 }).silver);
        assert.equals(0, streetEffectShortfall({ silver: -40 }, { silver: 40, grain: 0 }).silver);
        assert.equals(30, streetEffectShortfall({ grain: -50 }, { silver: 0, grain: 20 }).grain);
        assert.isFalse(canAffordStreetEffect({ grain: -50 }, 999, 20));
        assert.isTrue(canAffordStreetEffect({ silver: -10 }, 10));
    });

    suite.test('效果列：有機率的標「可能」，確定的不標', () => {
        const lines = formatStreetEffectLines({ silver: -30, grain: 50, chance: 60 }, tr);
        assert.equals(2, lines.length);
        assert.isTrue(lines[0].startsWith('life.street_event.maybe'));
        assert.isTrue(lines[0].includes('life.street_event.silver'));
        assert.isTrue(lines[1].startsWith('life.street_event.maybe'));
        const sure = formatStreetEffectLines({ friendship: 2, skill: { id: 'food', exp: 3 } }, tr);
        assert.equals(2, sure.length);
        assert.isTrue(sure.every((l) => !l.startsWith('life.street_event.maybe')));
    });

    suite.test('機率判定：未中整個效果不生效；中了原樣保留', () => {
        assert.equals(undefined, resolveStreetChance({ silver: 10, chance: 50 }, 0.9).silver);
        assert.equals(10, resolveStreetChance({ silver: 10, chance: 50 }, 0.1).silver ?? 0);
        assert.equals(10, resolveStreetChance({ silver: 10 }, 0.99).silver ?? 0);
    });

    suite.test('軍糧與舊的銀兩／好感共用同一套結算（grain 走 creditMilitaryFood 同一入帳）', async () => {
        const log: string[] = [];
        const grains: number[] = [];
        const r = await applyStreetEventOutcome(outcome({ friendship: 1, grain: 200 }), deps(log, {
            grain: (n) => { grains.push(n); return { applied: n }; },
        }));
        assert.isTrue(r.applied);
        assert.lengthEquals(1, grains);
        assert.equals(200, grains[0]);
    });

    suite.test('軍糧不夠付：整件不生效，不扣銀、不入帳', async () => {
        const log: string[] = [];
        const r = await applyStreetEventOutcome(outcome({ silver: -10, grain: -50 }), deps(log, { grainBalance: () => 20 }));
        assert.isFalse(r.applied);
        assert.equals(0, log.length);
    });

    suite.test('機率未中：效果不入帳，但仍算已生效（已選）', async () => {
        const log: string[] = [];
        const r = await applyStreetEventOutcome(outcome({ silver: 10, chance: 30 }), deps(log, { roll: () => 0.99 }));
        assert.isTrue(r.applied);
        assert.equals(0, log.length);
    });

    suite.test('驗資料：新欄位超界或 chance 不合法會報錯', () => {
        const bad = JSON.parse(JSON.stringify(data)) as StreetEventData;
        (bad.events[0].choices[0] as { effect: StreetEventEffect }).effect = { grain: 99999, chance: 0 };
        const errs = validateStreetEventData(bad);
        assert.isTrue(errs.some((e) => e.includes('grain out of range')));
        assert.isTrue(errs.some((e) => e.includes('chance out of range')));
    });

    return suite;
}
