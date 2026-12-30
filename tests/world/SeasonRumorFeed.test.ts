/**
 * 季末天下傳聞餵入（PROG-2-12297）：低可信度 C 級進傳聞紀錄、到期揭曉、S 級不進傳聞。
 */
import { assert, TestSuite } from '../TestRunner';
import { EMPTY_RUMOR_FEED, feedRumorSeason, type RumorFeedState } from '../../assets/scripts/core/world/SeasonRumorFeed';
import type { CredibilityParams } from '../../assets/scripts/core/world/SeasonShowCredibility';
import type { RumorParams } from '../../assets/scripts/core/world/SeasonShowRumor';
import type { GradedEvent, ShowGrade } from '../../assets/scripts/core/world/SeasonShowTypes';

const CRED: CredibilityParams = {
    decay: 0.5,
    earStrength: { ownCity: 0.5, retainer: 0.5, kin: 0.5, sworn: 0.5, heir: 0.5, student: 0.5, shop: 0.5, ally: 0.5, courier: 0.5, intel: 0.5 },
    courierUpgradeBonus: 0,
    intelTiers: [0.5, 0.8, 1],
    floorPublic: 0.2,
    floorOther: 0.1,
    publicKinds: [],
    bands: { detailed: 0.8, reliable: 0.5, rumor: 0.2 },
} as unknown as CredibilityParams;

const RUMOR: RumorParams = {
    gradesEligible: ['C'],
    distortBelow: 0.5,
    distortFactor: 0.4,
    kinds: ['flip'],
    inflateRange: [1, 2],
    resolveDelays: [1],
    fabricatedPerSeason: 0,
};

function ev(id: string, grade: ShowGrade): GradedEvent {
    return { event: { id, kind: 'war', cityId: 'c1', outcome: 'win', actorIds: ['a'] }, grade, ruleId: 'r' } as unknown as GradedEvent;
}

const NO_HOPS = () => null;

export function createSeasonRumorFeedSuite(): TestSuite {
    const suite = new TestSuite('SeasonRumorFeed');

    suite.test('C 級低可信度事件進傳聞紀錄並留待揭曉；S 級不進', () => {
        const r = feedRumorSeason({
            saveId: 'save-a', seasonIndex: 3, graded: [ev('e_c', 'C'), ev('e_s', 'S')],
            ears: [], hops: NO_HOPS, credibility: CRED, rumor: RUMOR, swapPool: ['wei', 'shu'], state: EMPTY_RUMOR_FEED,
        });
        assert.equals(1, r.rumorRecords.length);
        assert.equals('e_c', r.rumorRecords[0].sourceEventId);
        assert.equals(3, r.rumorRecords[0].season);
        assert.equals(1, r.state.pending.length);
        assert.equals(0, r.revealed.length);
    });

    suite.test('到期揭曉：resolveAtSeason 到了就進 revealed 並移出待揭曉', () => {
        const first = feedRumorSeason({
            saveId: 'save-a', seasonIndex: 3, graded: [ev('e_c', 'C')],
            ears: [], hops: NO_HOPS, credibility: CRED, rumor: RUMOR, swapPool: [], state: EMPTY_RUMOR_FEED,
        });
        const later: RumorFeedState = first.state;
        const r = feedRumorSeason({
            saveId: 'save-a', seasonIndex: 4, graded: [],
            ears: [], hops: NO_HOPS, credibility: CRED, rumor: RUMOR, swapPool: [], state: later,
        });
        assert.equals(1, r.revealed.length);
        assert.equals(first.rumorRecords[0].rumorId, r.revealed[0].record.rumorId);
        assert.equals(0, r.state.pending.length);
    });

    suite.test('同一存檔同一季結果確定；空事件季不新增傳聞', () => {
        const input = {
            saveId: 'save-b', seasonIndex: 7, graded: [ev('e_c', 'C')],
            ears: [], hops: NO_HOPS, credibility: CRED, rumor: RUMOR, swapPool: ['wei'], state: EMPTY_RUMOR_FEED,
        };
        const a = feedRumorSeason(input);
        const b = feedRumorSeason(input);
        assert.equals(JSON.stringify(a.rumorRecords), JSON.stringify(b.rumorRecords));
        const none = feedRumorSeason({ ...input, graded: [] });
        assert.equals(0, none.rumorRecords.length);
    });

    return suite;
}
