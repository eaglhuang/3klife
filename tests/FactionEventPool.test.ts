/**
 * FactionEventPool 單元測試（包 23 M2，P23-F02，PROG-2-10626）
 *
 * 驗證：事件池格式驗證（逐筆拒絕）、觸發條件邊界、冷卻、權重抽選、效果套用（經 F01）與介入選項。
 * 不測平衡數值；係數為 provisional。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    applyFactionEffects,
    isFactionEventCoolingDown,
    isFactionEventTriggered,
    loadFactionEventPool,
    resolveFactionEvent,
    selectFactionEvent,
    type FactionEventDef,
} from '../assets/scripts/core/faction/FactionEventPool';
import { createNeutralAttitude } from '../assets/scripts/core/faction/FactionRelationModel';
import type { FactionAttitude } from '../assets/scripts/core/shared-base/SharedBaseTypes';

function attitudeOf(partial: Partial<FactionAttitude>): FactionAttitude {
    return { ...createNeutralAttitude(), ...partial } as FactionAttitude;
}

function validEvent(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
        id: 'ev_test',
        layer: 'person',
        triggers: [{ axis: 'affinity', min: -10, max: 10 }],
        weight: 1,
        cooldownSeasons: 0,
        effects: [{ axis: 'affinity', delta: 1 }],
        choices: [{ id: 'a', label: '甲', effects: [{ axis: 'gratitude', delta: 2 }] }],
        ...overrides,
    };
}

function makeEvent(id: string, weight: number, triggers: FactionEventDef['triggers'] = [], cooldown = 0): FactionEventDef {
    return { id, layer: 'person', triggers, weight, cooldownSeasons: cooldown, effects: [], choices: [] };
}

export function createFactionEventPoolSuite(): TestSuite {
    const suite = new TestSuite('FactionEventPool (人物層事件池 PROG-2-10626)');

    suite.test('正式事件池 JSON 全數通過驗證且 provisional', () => {
        const file = path.resolve(__dirname, '../assets/resources/data/faction-event-pool.provisional.json');
        const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
        assert.isTrue(raw.provisional === true, '檔案需標 provisional');
        const result = loadFactionEventPool(raw);
        assert.lengthEquals(0, result.topLevelErrors, '頂層無錯誤');
        assert.lengthEquals(0, result.rejected, '事件皆通過');
        assert.lengthEquals(3, result.events, '三個人物層事件');
    });

    suite.test('頂層格式錯誤：非物件或缺 events 陣列', () => {
        assert.isTrue(loadFactionEventPool(null).topLevelErrors.length > 0, 'null 應報錯');
        assert.isTrue(loadFactionEventPool({}).topLevelErrors.length > 0, '缺 events 應報錯');
        assert.lengthEquals(0, loadFactionEventPool({ events: 'x' }).events, '非陣列不產生事件');
    });

    suite.test('格式錯誤的事件被拒，其餘事件照常保留', () => {
        const raw = {
            events: [
                validEvent({ id: 'ok_1' }),
                validEvent({ id: 'bad_layer', layer: 'war' }),
                validEvent({ id: 'bad_axis', effects: [{ axis: 'ambition', delta: 1 }] }),
                validEvent({ id: 'zero_weight', weight: 0 }),
                validEvent({ id: 'neg_cooldown', cooldownSeasons: -1 }),
                validEvent({ id: 'frac_cooldown', cooldownSeasons: 1.5 }),
                validEvent({ id: 'bad_range', triggers: [{ axis: 'affinity', min: 5, max: -5 }] }),
                validEvent({ id: 'nan_delta', effects: [{ axis: 'affinity', delta: Number.NaN }] }),
                validEvent({ id: 'dup_choice', choices: [{ id: 'x', label: 'a', effects: [] }, { id: 'x', label: 'b', effects: [] }] }),
                validEvent({ id: 'ok_1' }),
                validEvent({ id: 'ok_2' }),
            ],
        };
        const result = loadFactionEventPool(raw);
        assert.equals('ok_1,ok_2', result.events.map((e) => e.id).join(','));
        assert.equals(9, result.rejected.length, "共 9 筆被拒（含重複 id）");
        assert.isTrue(result.rejected.every((r) => r.errors.length > 0), '每筆拒絕都有原因');
        const dup = result.rejected.find((r) => r.id === 'ok_1');
        assert.isTrue(dup !== undefined && dup.errors.some((m) => m.includes('重複')), '重複 id 被拒');
    });

    suite.test('觸發條件邊界含端點；缺省一側不限制', () => {
        const a = attitudeOf({ affinity: 10 });
        assert.isTrue(isFactionEventTriggered(makeEvent('e', 1, [{ axis: 'affinity', max: 10 }]), a), '等於 max 成立');
        assert.isFalse(isFactionEventTriggered(makeEvent('e', 1, [{ axis: 'affinity', min: 11 }]), a), '低於 min 不成立');
        assert.isTrue(isFactionEventTriggered(makeEvent('e', 1, []), a), '無條件恆成立');
    });

    suite.test('冷卻：從未出現可選；出現後需滿足冷卻季數', () => {
        const ev = makeEvent('e', 1, [], 2);
        assert.isFalse(isFactionEventCoolingDown(ev, 5, undefined), '未出現過不在冷卻');
        assert.isTrue(isFactionEventCoolingDown(ev, 6, 5), '隔 1 季仍冷卻');
        assert.isFalse(isFactionEventCoolingDown(ev, 7, 5), '隔 2 季冷卻結束');
    });

    suite.test('抽選：無可選事件回傳 null；冷卻與觸發條件會被排除', () => {
        const rng = () => 0;
        const high = makeEvent('high', 1, [{ axis: 'hostility', min: 50 }]);
        assert.equals(null, selectFactionEvent([high], attitudeOf({ hostility: 0 }), 5, {}, rng), '觸發條件不符');
        const cool = makeEvent('cool', 1, [], 3);
        assert.equals(null, selectFactionEvent([cool], attitudeOf({}), 5, { cool: 4 }, rng), '冷卻中');
        const mixed = selectFactionEvent([high, cool], attitudeOf({ hostility: 0 }), 5, { cool: 4 }, rng);
        assert.equals(null, mixed, '冷卻與觸發同時排除');
        assert.equals('cool', selectFactionEvent([high, cool], attitudeOf({ hostility: 0 }), 7, { cool: 4 }, rng)?.id ?? '', '冷卻結束後可出現');
    });

    suite.test('加權抽選：rng 決定落點，權重 1:3 比例正確', () => {
        const events = [makeEvent('a', 1), makeEvent('b', 3)];
        const a = attitudeOf({});
        // 總權重 4：roll 0.2*4=0.8 落在 a；0.3*4=1.2 落在 b
        assert.equals('a', selectFactionEvent(events, a, 1, {}, () => 0.2)?.id ?? '', 'roll 0.8 → a');
        assert.equals('b', selectFactionEvent(events, a, 1, {}, () => 0.3)?.id ?? '', 'roll 1.2 → b');
        assert.equals('b', selectFactionEvent(events, a, 1, {}, () => 0.999999)?.id ?? '', '接近 1 落在最後');
    });

    suite.test('效果套用經 F01：上下限 clamp 且不修改輸入', () => {
        const input = attitudeOf({ gratitude: 98 });
        const out = applyFactionEffects(input, [{ axis: 'gratitude', delta: 5 }]);
        assert.equals(100, out.attitude.gratitude, '恩義夾在上限 100');
        assert.equals(98, input.gratitude, '輸入不被修改');
        assert.equals(1, out.changes.length, '實際變化量有一筆');
        assert.equals(2, out.changes[0].delta, '實際變化為 2 而非 5');
    });

    suite.test('結算：省略選項套用預設效果；指定選項套用該選項；未知選項回傳 null', () => {
        const ev = loadFactionEventPool({
            events: [validEvent({ id: 'res', effects: [{ axis: 'suspicion', delta: 4 }], choices: [{ id: 'k', label: '選', effects: [{ axis: 'affinity', delta: -3 }] }] })],
        }).events[0];
        const base = attitudeOf({});
        assert.equals(4, resolveFactionEvent(base, ev)?.attitude.suspicion ?? -1, '預設效果');
        assert.equals(-3, resolveFactionEvent(base, ev, 'k')?.attitude.affinity ?? 0, '選項效果');
        assert.equals(null, resolveFactionEvent(base, ev, 'nope'), '未知選項');
    });

    return suite;
}
