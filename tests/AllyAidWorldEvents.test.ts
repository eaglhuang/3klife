/**
 * AllyAidWorldEvents.test.ts — 盟軍援兵世界事件（PROG-2-12158）
 *
 * 鎖住：階段→事件欄位、newsKey 對應、四語系字串齊全、答應後冷卻寫入且事件入列。
 */
import { TestSuite, assert } from './TestRunner';
import { allyAidHeadlineKey, allyAidStageFromNewsKey, buildAllyAidWorldEvent, type AllyAidEventStage } from '../assets/scripts/core/systems/diplomacy/AllyAidWorldEvents';
import { commitAidStart, loadAllyAidFlowTuning } from '../assets/scripts/core/systems/diplomacy/AllyAidFlow';
import { createDefaultAllyAidSave, type AllyAidTuning } from '../assets/scripts/core/systems/AllyAidDecision';
import { createWorldEventQueue, enqueueWorldEvents } from '../assets/scripts/core/systems/RivalWorldEvents';
import aidTuning from '../assets/resources/data/world-stage/ally-aid-tuning.json';
import strings from '../assets/resources/data/world-stage/world-event-strings.json';

const STAGES: AllyAidEventStage[] = ['invite', 'accept', 'decline', 'cooldown', 'arrived', 'retreated', 'defeated_rest', 'dragged'];

export function createAllyAidWorldEventsSuite(): TestSuite {
    const suite = new TestSuite('AllyAidWorldEvents (盟軍援兵世界事件 PROG-2-12158)');

    suite.test('每個階段都能組出事件，key 與變數齊全，不是互動事件', () => {
        for (const stage of STAGES) {
            const e = buildAllyAidWorldEvent({ stage, season: 5, nationId: 'wu', nationName: '東吳', generalName: '周瑜' });
            assert.equals('diplomacy', e.kind);
            assert.equals(allyAidHeadlineKey(stage), e.headlineKey!);
            assert.equals('東吳', e.headlineVars!.actor);
            assert.isTrue(!e.involvesPlayer, '只記錄不彈互動');
            assert.isTrue(e.message.length > 0, '要有繁中後備文字');
        }
    });

    suite.test('四語系每個階段都有字串且非空', () => {
        const table = strings as unknown as Record<string, Record<string, string>>;
        for (const loc of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            for (const stage of STAGES) {
                const v = table[loc][allyAidHeadlineKey(stage)];
                assert.isTrue(typeof v === 'string' && v.length > 0, `${loc} 缺 ${stage}`);
            }
        }
    });

    suite.test('settleAid 的 newsKey 對得到階段；未知 key 回 null', () => {
        assert.equals('arrived', allyAidStageFromNewsKey('ally.news.aid_arrived')!);
        assert.equals('dragged', allyAidStageFromNewsKey('ally_dragged')!);
        assert.isTrue(allyAidStageFromNewsKey('nope') === null);
    });

    suite.test('答應後冷卻寫入，事件進佇列；同武將冷卻中再答應被擋', () => {
        const tuning = aidTuning as unknown as AllyAidTuning;
        const first = commitAidStart(createDefaultAllyAidSave(), 'b1', 'wu', 'zhou_yu', 5, { nationTroops: 9999, aidTuning: tuning, flowTuning: loadAllyAidFlowTuning() });
        assert.isTrue(first.ok, '第一次應成功');
        if (!first.ok) return;
        assert.equals(5, first.allyAid.generalCooldowns.zhou_yu.lastAidSeason);
        const q = enqueueWorldEvents(createWorldEventQueue(), [
            buildAllyAidWorldEvent({ stage: 'accept', season: 5, nationId: 'wu', nationName: '東吳', generalName: '周瑜' }),
            buildAllyAidWorldEvent({ stage: 'cooldown', season: 5, nationId: 'wu', nationName: '東吳', generalName: '周瑜', cooldownUntilSeason: 9 }),
        ]);
        assert.equals(2, q.events.length);
        assert.equals('diplomacy', q.events[0].group);
        const again = commitAidStart(first.allyAid, 'b2', 'wu', 'zhou_yu', 6, { nationTroops: 9999, aidTuning: tuning, flowTuning: loadAllyAidFlowTuning() });
        assert.isFalse(again.ok, '冷卻中不能再請');
    });

    return suite;
}
