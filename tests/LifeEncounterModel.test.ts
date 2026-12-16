/**
 * LifeEncounterModel.test.ts — 地點偶遇：資料結構、每季每地點次數、待選鎖、選項結算、換季與存檔（PROG-2-10822）
 * 覆蓋：資料檢查（至少 12 個地點、選項 2～3、數值範圍、sceneId 皆為已登記場景）、抽選可重現、次數用盡與換季重置、
 *       有待選偶遇時不能再開、選項 id 錯誤不結算、存檔往返不退次數。
 */
import { TestSuite, assert } from './TestRunner';
import eventsJson from '../assets/resources/data/life-encounter-events.json';
import areaMapsJson from '../assets/resources/data/life-area-maps.json';
import {
    LifeEncounterModel, fillEncounterName, validateEncounterData,
} from '../assets/scripts/ui/life/LifeEncounterModel';
import type { EncounterData } from '../assets/scripts/ui/life/LifeEncounterModel';

const DATA = eventsJson as unknown as EncounterData;
const SCENE_IDS = new Set<string>();
for (const area of (areaMapsJson as unknown as { areas: Array<{ scenes: Array<{ id: string }> }> }).areas) {
    for (const sc of area.scenes) SCENE_IDS.add(sc.id);
}
const FIRST = DATA.locations[0].sceneId;
const FIRST_POOL = DATA.locations[0].pool;

const rngZero = () => 0;
const rngHigh = () => 0.999;

export function createLifeEncounterModelSuite(): TestSuite {
    const suite = new TestSuite('LifeEncounterModel (PROG-2-10822)');

    suite.test('資料結構合法，地點數至少 12，且每個 sceneId 都是已登記場景', () => {
        const errors = validateEncounterData(DATA, SCENE_IDS);
        assert.equals(errors.length, 0, errors.join('; '));
        assert.isTrue(DATA.locations.length >= 12);
    });

    suite.test('每個地點選項數為 2～3，且至少有一個選項會動到好感或銀兩', () => {
        for (const loc of DATA.locations) {
            assert.isTrue(loc.choices.length >= 2 && loc.choices.length <= 3, loc.sceneId);
            const touches = loc.choices.some((c) => (c.effect.friendship ?? 0) !== 0 || (c.effect.silver ?? 0) !== 0);
            assert.isTrue(touches, loc.sceneId);
        }
    });

    suite.test('非法資料會被驗出（選項過少、數值超界、sceneId 未登記）', () => {
        const bad: EncounterData = {
            schema: 'life-encounter-events.v1',
            limits: { perSeasonPerLocation: 1 },
            locations: [{
                sceneId: 'nope_x', pool: ['a'], line: 'hi',
                choices: [{ id: 'one', label: 'x', reply: 'y', effect: { friendship: 9 } }],
            }],
        };
        const errors = validateEncounterData(bad, SCENE_IDS);
        assert.isTrue(errors.some((e) => e.includes('unknown sceneId')));
        assert.isTrue(errors.some((e) => e.includes('2-3 choices')));
        assert.isTrue(errors.some((e) => e.includes('friendship out of range')));
    });

    suite.test('抽選依 rng 從 pool 取人，結果可重現', () => {
        const m1 = new LifeEncounterModel(DATA);
        const v1 = m1.encounter(FIRST, rngZero);
        assert.equals(v1?.generalId, FIRST_POOL[0]);
        const m2 = new LifeEncounterModel(DATA);
        const v2 = m2.encounter(FIRST, rngHigh);
        assert.equals(v2?.generalId, FIRST_POOL[FIRST_POOL.length - 1]);
    });

    suite.test('每季每地點只能一次，用掉後同季再開被擋（exhausted）', () => {
        const m = new LifeEncounterModel(DATA);
        assert.isTrue(m.encounter(FIRST, rngZero) !== null);
        m.choose(DATA.locations[0].choices[0].id);
        assert.equals(m.blockedReason(FIRST), 'exhausted');
        assert.equals(m.encounter(FIRST, rngZero), null);
    });

    suite.test('不同地點各自計次數', () => {
        const m = new LifeEncounterModel(DATA);
        const second = DATA.locations[1].sceneId;
        m.encounter(FIRST, rngZero);
        m.choose(DATA.locations[0].choices[0].id);
        assert.isTrue(m.encounter(second, rngZero) !== null);
    });

    suite.test('有待選偶遇時不能開新的（pending），選完才解鎖', () => {
        const m = new LifeEncounterModel(DATA);
        m.encounter(FIRST, rngZero);
        const second = DATA.locations[1].sceneId;
        assert.equals(m.blockedReason(second), 'pending');
        assert.equals(m.encounter(second, rngZero), null);
        m.choose(DATA.locations[0].choices[0].id);
        assert.equals(m.blockedReason(second), null);
    });

    suite.test('選項結算回傳回應與效果；選項 id 錯誤不結算也不解鎖', () => {
        const m = new LifeEncounterModel(DATA);
        m.encounter(FIRST, rngZero);
        assert.equals(m.choose('no-such-choice'), null);
        assert.equals(m.blockedReason(DATA.locations[1].sceneId), 'pending');
        const picked = DATA.locations[0].choices[0];
        const out = m.choose(picked.id);
        assert.equals(out?.generalId, FIRST_POOL[0]);
        assert.equals(out?.reply, picked.reply);
        assert.equals(out?.effect.friendship ?? 0, picked.effect.friendship ?? 0);
    });

    suite.test('換季整季重置次數；同季或倒退不重置', () => {
        const m = new LifeEncounterModel(DATA);
        m.encounter(FIRST, rngZero);
        m.choose(DATA.locations[0].choices[0].id);
        assert.isFalse(m.onSeasonChange(0));
        assert.equals(m.blockedReason(FIRST), 'exhausted');
        assert.isTrue(m.onSeasonChange(1));
        assert.equals(m.blockedReason(FIRST), null);
    });

    suite.test('存檔往返不退次數，待選偶遇也保留', () => {
        const m = new LifeEncounterModel(DATA);
        m.encounter(FIRST, rngZero);
        const saved = JSON.parse(JSON.stringify(m.serialize()));
        const restored = new LifeEncounterModel(DATA, saved);
        assert.equals(restored.state.pending?.sceneId, FIRST);
        assert.equals(restored.blockedReason(DATA.locations[1].sceneId), 'pending');
        restored.choose(DATA.locations[0].choices[0].id);
        assert.equals(restored.remainingAt(FIRST), 0);
    });

    suite.test('{name} 替換為武將名', () => {
        assert.equals(fillEncounterName('{name}來了，{name}說好。', '張飛'), '張飛來了，張飛說好。');
    });

    return suite;
}
