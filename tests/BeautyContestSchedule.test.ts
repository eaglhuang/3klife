/**
 * BeautyContestSchedule.test.ts — 美女大會排程與諸侯派員（doc_spec_1598）
 */
import { assert, TestSuite } from './TestRunner';
import {
    buildAnnouncementEvent, buildBeautyContestRoster, holdSeasonForYear, isAnnounceSeason, isHoldSeason,
    nextHoldSeason, selectNpcEntrants, type LordWoman,
} from '../assets/scripts/core/systems/world/BeautyContestSchedule';
import { startBeautyContest, finishBeautyContest } from '../assets/scripts/core/systems/BeautyContest';
import type { ContestPlayerEntry } from '../assets/scripts/core/systems/BeautyContest';

const player = (id: string, v = 70): ContestPlayerEntry => ({
    id, name: `玩家${id}`, stats: { talent: v, poetry: v, poise: v, popularity: v },
});

/** 4 位諸侯，每位 6 名女將，分數依序遞減。 */
function lordWomen(): LordWoman[] {
    const out: LordWoman[] = [];
    for (let l = 0; l < 4; l++) {
        for (let i = 0; i < 6; i++) {
            out.push({
                id: `w-${l}-${i}`, name: `女將${l}${i}`, lordId: `lord-${l}`,
                talent: 90 - i * 5, charm: 85 - i * 4,
            });
        }
    }
    return out;
}

export function createBeautyContestScheduleSuite(): TestSuite {
    const suite = new TestSuite('BeautyContestSchedule (doc_spec_1598)');

    suite.test('TC-BS-01 每年第 3 季開辦（暫定，取自 JSON）', () => {
        assert.equals(3, holdSeasonForYear(1));
        assert.equals(7, holdSeasonForYear(2));
        assert.isTrue(isHoldSeason(3));
        assert.isTrue(isHoldSeason(7));
        assert.isTrue(!isHoldSeason(1) && !isHoldSeason(4) && !isHoldSeason(8));
    });

    suite.test('TC-BS-02 開辦前一季發預告，且只發一次', () => {
        assert.isTrue(isAnnounceSeason(2));
        assert.isTrue(!isAnnounceSeason(3));
        const ev = buildAnnouncementEvent(2);
        assert.isTrue(ev !== null, '第 2 季應有預告');
        assert.equals(3, ev?.holdSeason ?? -1);
        assert.equals(1, ev?.holdYear ?? -1);
        assert.equals('BEAUTYSCHED.announce.headline', ev?.headlineKey ?? '');
        assert.isTrue(buildAnnouncementEvent(1) === null, '第 1 季不是預告季');
    });

    suite.test('TC-BS-03 下一次開辦季計算', () => {
        assert.equals(3, nextHoldSeason(1));
        assert.equals(3, nextHoldSeason(3));
        assert.equals(7, nextHoldSeason(4));
    });

    suite.test('TC-BS-04 非開辦季組名單會被拒絕', () => {
        let threw = false;
        try {
            buildBeautyContestRoster({ season: 4, citySeed: 'changan', playerEntries: [], lordWomen: lordWomen() });
        } catch (e) {
            threw = e instanceof RangeError;
        }
        assert.isTrue(threw, '第 4 季不應組名單');
    });

    suite.test('TC-BS-05 玩家超過 3 人或 id 重複會被拒絕，3 人可通過', () => {
        let overflow = false;
        try {
            buildBeautyContestRoster({
                season: 3, citySeed: 'changan', lordWomen: lordWomen(),
                playerEntries: [player('a'), player('b'), player('c'), player('d')],
            });
        } catch (e) { overflow = e instanceof RangeError; }
        assert.isTrue(overflow, '4 人應被拒絕');

        let dup = false;
        try {
            buildBeautyContestRoster({
                season: 3, citySeed: 'changan', lordWomen: lordWomen(),
                playerEntries: [player('a'), player('a')],
            });
        } catch (e) { dup = e instanceof RangeError; }
        assert.isTrue(dup, '重複 id 應被拒絕');

        const ok = buildBeautyContestRoster({
            season: 3, citySeed: 'changan', lordWomen: lordWomen(),
            playerEntries: [player('a'), player('b'), player('c')],
        });
        assert.equals(3, ok.players.length);
    });

    suite.test('TC-BS-06 諸侯派員：同種子同結果，每位諸侯不超過上限，總數不超過 12', () => {
        const a = selectNpcEntrants(lordWomen(), 3, 'changan');
        const b = selectNpcEntrants(lordWomen(), 3, 'changan');
        assert.equals(JSON.stringify(a), JSON.stringify(b));
        assert.isTrue(a.length <= 12, '不超過 NPC 紅顏人數');
        const perLord = new Map<string, number>();
        for (const e of a) {
            const lord = e.id.split('-')[1];
            perLord.set(lord, (perLord.get(lord) ?? 0) + 1);
        }
        perLord.forEach((n) => assert.isTrue(n <= 2, '每位諸侯最多 2 人'));
    });

    suite.test('TC-BS-07 報名者能力值落在 0～100', () => {
        const npcs = selectNpcEntrants(lordWomen(), 3, 'changan');
        for (const e of npcs) {
            for (const v of Object.values(e.stats)) {
                assert.isTrue(v >= 0 && v <= 100, `能力值越界：${v}`);
            }
        }
    });

    suite.test('TC-BS-08 名單可直接餵給 startBeautyContest 與 finishBeautyContest', () => {
        const input = buildBeautyContestRoster({
            season: 7, citySeed: 'luoyang', lordWomen: lordWomen(),
            playerEntries: [player('p1'), player('p2')],
        });
        const result = finishBeautyContest(startBeautyContest(input));
        assert.equals(8, result.topEight.length);
        assert.isTrue(input.players.length === 2 && input.npcs.length <= 12, '名單組成正確');
    });

    suite.test('TC-BS-09 諸侯女將 id 與玩家重複時略過，不產生重複 id', () => {
        const women = lordWomen();
        const input = buildBeautyContestRoster({
            season: 3, citySeed: 'changan', lordWomen: women,
            playerEntries: [player('w-0-0')],
        });
        const ids = [...input.players, ...input.npcs].map((p) => p.id);
        assert.equals(ids.length, new Set(ids).size);
    });

    return suite;
}
