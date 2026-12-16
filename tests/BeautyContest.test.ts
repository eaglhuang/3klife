/**
 * BeautyContest.test.ts — 美女大會比賽邏輯（doc_spec_1598）
 */
import { assert, TestSuite } from './TestRunner';
import {
    startBeautyContest, finishBeautyContest, generateCommoners, toBeautyContestSave, readBeautyContestSave,
    lockedActionsForContestSeason, type BeautyContestInput, type ContestStats,
} from '../assets/scripts/core/systems/BeautyContest';
import namesData from '../assets/resources/data/beauty-contest/beauty-contest-names.json';

const stats = (v: number): ContestStats => ({ talent: v, poetry: v, poise: v, popularity: v });
const names = namesData as unknown as { blockedSubstrings: string[] };

function input(season: number, extra: Partial<BeautyContestInput> = {}): BeautyContestInput {
    return {
        season,
        citySeed: 'changan',
        players: [{ id: 'p1', name: '玩家甲', stats: stats(70) }],
        npcs: Array.from({ length: 12 }, (_, i) => ({ id: `npc-${i}`, name: `NPC${i}`, stats: stats(50 + i) })),
        ...extra,
    };
}

export function createBeautyContestSuite(): TestSuite {
    const suite = new TestSuite('BeautyContest (doc_spec_1598)');

    suite.test('TC-BC-01 同種子同結果（可重現）', () => {
        const a = finishBeautyContest(startBeautyContest(input(3)));
        const b = finishBeautyContest(startBeautyContest(input(3)));
        assert.equals(JSON.stringify(a), JSON.stringify(b));
        const c = finishBeautyContest(startBeautyContest(input(4)));
        assert.isFalse(JSON.stringify(a) === JSON.stringify(c), '不同屆結果不同');
    });

    suite.test('TC-BC-02 名額：64 人＝玩家＋NPC＋素人；玩家最多 3 人', () => {
        const s = startBeautyContest(input(1));
        assert.equals(64, s.entrants.length);
        assert.equals(64 - 1 - 12, s.entrants.filter((e) => e.side === 'commoner').length);
        const four = [1, 2, 3, 4].map((i) => ({ id: `p${i}`, name: `玩家${i}`, stats: stats(60) }));
        let threw = false;
        try { startBeautyContest(input(1, { players: four })); } catch { threw = true; }
        assert.isTrue(threw, '四人應拒絕');
    });

    suite.test('TC-BC-03 賽制：初賽 32、複賽 16、8 強、冠亞季、16 強素人保底', () => {
        const r = finishBeautyContest(startBeautyContest(input(2)));
        assert.equals(32, r.stageRecords[0].advanced.length);
        assert.equals(16, r.stageRecords[1].advanced.length);
        assert.equals(16, r.finalOrder.length);
        assert.equals(8, r.topEight.length);
        assert.equals(3, r.podium.length);
    });

    suite.test('TC-BC-04 素人能力 20～100、姓名不含封鎖字、同屆不重名', () => {
        const list = generateCommoners(5, 'changan', 52);
        const seen = new Set<string>();
        for (const c of list) {
            for (const v of Object.values(c.stats)) assert.isTrue(v >= 20 && v <= 100, `能力 ${v} 超界`);
            assert.isFalse(names.blockedSubstrings.some((b) => c.name.includes(b)), `姓名 ${c.name} 含封鎖字`);
            assert.isFalse(seen.has(c.name), '同屆重名');
            seen.add(c.name);
        }
    });

    suite.test('TC-BC-05 璞玉約 5%，鄉野璞玉翻倍（統計區間）', () => {
        let total = 0;
        let jadeCount = 0;
        for (let season = 1; season <= 80; season++) {
            const list = generateCommoners(season, 'luoyang', 50);
            total += list.length;
            jadeCount += list.filter((c) => c.jade != null).length;
            for (const c of list.filter((x) => x.jade != null)) assert.isTrue((c.potential ?? 0) >= 4, '璞玉潛力保底 4');
        }
        const jade = jadeCount / total;
        assert.isTrue(jade > 0.03 && jade < 0.09, `璞玉比例 ${jade} 超出區間`);
    });

    suite.test('TC-BC-06 出身勢力：世家與道場掛捏造池；玩家道場弟子可掛入', () => {
        const dojos = [{ id: 'my_dojo', name: '我的道場' }];
        const list: ReturnType<typeof generateCommoners> = [];
        for (let season = 11; season <= 16; season++) list.push(...generateCommoners(season, 'xuchang', 60, dojos));
        assert.isTrue(list.some((c) => c.origin === 'noble' && c.factionName != null), '有世家');
        assert.isTrue(list.some((c) => c.factionId === 'my_dojo'), '玩家道場弟子偶爾參賽');
        assert.isTrue(list.filter((c) => c.origin === 'street').every((c) => c.factionId == null), '市井不掛勢力');
    });

    suite.test('TC-BC-07 16 強素人不足 6 名時保底補齊（無缺額時）', () => {
        for (let season = 1; season <= 8; season++) {
            const s = startBeautyContest(input(season));
            const commonersIn = s.finalists.filter((id) => s.entrants.find((e) => e.id === id)?.side === 'commoner').length;
            if (s.guaranteeShortfall === 0) assert.isTrue(commonersIn >= 6, `屆 ${season} 素人 ${commonersIn}`);
        }
    });

    suite.test('TC-BC-08 復活每屆最多 2 名', () => {
        const r = finishBeautyContest(startBeautyContest(input(6, { cheers: { 'commoner-6-0': 999 } })));
        assert.isTrue(r.revived.length <= 2, '復活上限 2');
    });

    suite.test('TC-BC-09 8 強寫入人脈池：只含素人、名次 1～8、可存讀', () => {
        const r = finishBeautyContest(startBeautyContest(input(7)));
        assert.isTrue(r.network.every((n) => n.id.startsWith('commoner-')), '只有素人');
        assert.isTrue(r.network.length <= 8);
        const save = toBeautyContestSave(r);
        assert.equals(1, save.version);
        assert.isTrue(readBeautyContestSave(JSON.parse(JSON.stringify(save))) !== null, '讀回成功');
        assert.isTrue(readBeautyContestSave({ version: 2 }) === null, '壞資料回 null');
    });

    suite.test('TC-BC-10 獎勵四種：依名次分級，8 強內有、冠軍有稱號', () => {
        const r = finishBeautyContest(startBeautyContest(input(10)));
        assert.equals(8, r.rewards.length);
        const first = r.rewards[0];
        assert.equals(1, first.rank);
        assert.equals('beautycontest.title.courtesan', first.title ?? '');
        assert.equals(300, first.lingyu);
        assert.isTrue(first.fame > r.rewards[7].fame, '名次越高名聲越多');
        assert.isTrue(r.rewards[7].treasure === undefined, '第 8 名無寶物');
    });

    suite.test('TC-BC-11 代價：參賽一季鎖內政、練習、戰場', () => {
        assert.equals(3, lockedActionsForContestSeason(1).length);
        assert.isTrue(lockedActionsForContestSeason(1).includes('battle'));
        assert.equals(0, lockedActionsForContestSeason(0).length);
    });

    suite.test('TC-BC-12 小動作：反制扣敵方、不理會扣玩家方，化解無損失', () => {
        const base = startBeautyContest(input(12));
        const actor = base.finalists[0];
        const target = base.finalists[1];
        const ev = { id: 'sm-x', kind: 'pre_book_musician', actorId: actor, targetId: target, headlineKey: 'h', counterKey: 'c' };
        const state = { ...base, pendingSmallMoves: [ev] };
        const score = (res: ReturnType<typeof finishBeautyContest>, id: string): number => res.finalOrder.find((x) => x.id === id)?.score ?? 0;
        const defuse = finishBeautyContest(state, { 'sm-x': 'defuse' });
        const counter = finishBeautyContest(state, { 'sm-x': 'counter' });
        assert.isTrue(Math.abs(score(counter, actor) - score(defuse, actor) + 4) < 0.001, '反制扣 4');
        assert.isTrue(Math.abs(score(counter, target) - score(defuse, target)) < 0.001, '反制不影響目標');
    });

    return suite;
}
