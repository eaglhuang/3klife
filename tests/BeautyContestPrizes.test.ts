/**
 * BeautyContestPrizes.test.ts — 美女大會獎品轉接讀取層（doc_spec_1598，PROG-2-12187）
 */
import { assert, TestSuite } from './TestRunner';
import {
    loadBeautyContestPrizes, getBeautyContestPrizes, getRankPrize, getStageSpec,
    getScoringWeights, getCrowdCheers, pickCrowdCheer, PRIZE_LANGS,
} from '../assets/scripts/core/systems/BeautyContestPrizes';
import prizesJson from '../assets/resources/data/beauty-contest-prizes.json';

function cloneRaw(): Record<string, any> {
    return JSON.parse(JSON.stringify(prizesJson));
}

export function createBeautyContestPrizesSuite(): TestSuite {
    const suite = new TestSuite('BeautyContestPrizes (doc_spec_1598)');

    suite.test('TC-BCP-01 正式資料可通過驗證並解析', () => {
        const d = getBeautyContestPrizes();
        assert.equals(d.version, 1);
        assert.equals(d.stages.length, 4);
        assert.equals(d.prizes.ranks.length, 3);
    });

    suite.test('TC-BCP-02 名次 1～3 取個別獎品，冠軍為 600 銀兩', () => {
        const p = getRankPrize(1);
        assert.isTrue(p !== null, '第 1 名應有獎品');
        assert.equals((p as { silver: number }).silver, 600);
        assert.equals((getRankPrize(3) as { silver: number }).silver, 250);
    });

    suite.test('TC-BCP-03 名次 4～8 取四強列，9 名以後與 0 為 null', () => {
        const p4 = getRankPrize(4) as { silver: number; rankRange?: number[] } | null;
        const p8 = getRankPrize(8) as { silver: number } | null;
        assert.isTrue(p4 !== null && p4.silver === 100, '第 4 名應為四強列 100 銀');
        assert.isTrue(p8 !== null && p8.silver === 100, '第 8 名應為四強列');
        assert.isTrue(getRankPrize(9) === null, '第 9 名無獎');
        assert.isTrue(getRankPrize(0) === null, '0 名無獎');
        assert.isTrue(getRankPrize(1.5) === null, '非整數無獎');
    });

    suite.test('TC-BCP-04 賽程依 id 查得，未知 id 為 null', () => {
        const s = getStageSpec('final');
        assert.isTrue(s !== null && s.advance === 8, '決賽取 8 人');
        assert.isTrue(getStageSpec('nope') === null, '未知賽程為 null');
    });

    suite.test('TC-BCP-05 評分權重合計為 1，依 id 查得', () => {
        const w = getScoringWeights();
        assert.isTrue(Math.abs(w.talent - 0.35) < 1e-9, '才藝 0.35');
        assert.isTrue(Math.abs(w.judgePreference - 0.5) < 1e-9, '評審偏好 0.5');
        assert.isTrue(Math.abs(w.popularity - 0.15) < 1e-9, '人氣 0.15');
    });

    suite.test('TC-BCP-06 四語歡呼語齊全，各語至少一句', () => {
        for (const lang of PRIZE_LANGS) {
            assert.isTrue(getCrowdCheers(lang).length > 0, `${lang} 應有歡呼語`);
        }
    });

    suite.test('TC-BCP-07 pickCrowdCheer 由外部亂數決定，可重現', () => {
        const a = pickCrowdCheer('zh-TW', () => 0.0);
        const b = pickCrowdCheer('zh-TW', () => 0.0);
        assert.equals(a, b);
        assert.equals(a, getCrowdCheers('zh-TW')[0]);
        const last = pickCrowdCheer('zh-TW', () => 0.999999);
        const list = getCrowdCheers('zh-TW');
        assert.equals(last, list[list.length - 1]);
    });

    suite.test('TC-BCP-08 壞資料：權重合計不為 1 會丟錯', () => {
        const raw = cloneRaw();
        raw.scoring.components[0].weight = 0.9;
        let threw = false;
        try { loadBeautyContestPrizes(raw); } catch { threw = true; }
        assert.isTrue(threw, '權重不合計應丟錯');
    });

    suite.test('TC-BCP-09 壞資料：缺少第 2 名獎品會丟錯', () => {
        const raw = cloneRaw();
        raw.prizes.ranks = raw.prizes.ranks.filter((r: { rank: number }) => r.rank !== 2);
        let threw = false;
        try { loadBeautyContestPrizes(raw); } catch { threw = true; }
        assert.isTrue(threw, '缺第 2 名應丟錯');
    });

    suite.test('TC-BCP-10 壞資料：某語系歡呼語缺失會丟錯', () => {
        const raw = cloneRaw();
        delete raw.crowdCheers.ja;
        let threw = false;
        try { loadBeautyContestPrizes(raw); } catch { threw = true; }
        assert.isTrue(threw, '缺 ja 應丟錯');
    });

    return suite;
}
