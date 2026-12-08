// @spec-source → 武將台詞系統（PROG-2-9964）；招募／升星／初見／外派情境台詞（PROG-2-11247）
/**
 * RecruitLineSpeech.test.ts — 招募情境台詞的純邏輯：最高稀有度挑選、先載入再取句、失敗退回 null。純邏輯，不依賴 cc。
 */
import { TestSuite, assert } from './TestRunner';
import { topRarityGeneralId, loadRecruitLine, RecruitLineSource } from '../assets/scripts/core/dialogue/RecruitLineSpeech';
import type { GeneralConfig, GeneralDetailRarityTier } from '../assets/scripts/core/models/GeneralUnit';

function general(id: string, rarityTier: GeneralDetailRarityTier): GeneralConfig {
    return { id, name: id, rarityTier } as unknown as GeneralConfig;
}

export function createRecruitLineSpeechSuite(): TestSuite {
    const suite = new TestSuite('RecruitLineSpeech (招募情境台詞挑選 PROG-2-11247)');

    suite.test('topRarityGeneralId 挑稀有度最高的一位', () => {
        const generals = [general('a', 'common'), general('b', 'legendary'), general('c', 'epic')];
        assert.equals('b', topRarityGeneralId(['a', 'b', 'c'], generals));
    });

    suite.test('同稀有度取先出現的；找不到資料的 id 略過；全部找不到回 null', () => {
        const generals = [general('a', 'rare'), general('b', 'rare')];
        assert.equals('a', topRarityGeneralId(['x', 'a', 'b'], generals));
        assert.isTrue(topRarityGeneralId(['x', 'y'], generals) === null);
        assert.isTrue(topRarityGeneralId([], generals) === null);
    });

    suite.test('loadRecruitLine 先 ensure 再 pick，並把上一句 id 傳下去', async () => {
        const calls: string[] = [];
        const source: RecruitLineSource = {
            ensure: async (s) => { calls.push(`ensure:${s}`); return true; },
            pick: (id, s, last) => { calls.push(`pick:${id}:${s}:${last ?? 'null'}`); return { text: '好', lineId: 'recruit:recruit_intro:0' }; },
        };
        const got = await loadRecruitLine(source, 'zhang-fei', 'recruit_intro', 'recruit:recruit_intro:1');
        assert.equals('好', got?.text ?? '');
        assert.equals('ensure:recruit_intro|pick:zhang-fei:recruit_intro:recruit:recruit_intro:1', calls.join('|'));
    });

    suite.test('ensure 失敗或拋錯時回 null，不丟例外', async () => {
        const throwing: RecruitLineSource = {
            ensure: async () => { throw new Error('io'); },
            pick: () => null,
        };
        assert.isTrue((await loadRecruitLine(throwing, 'x', 'star_up')) === null);
        const empty: RecruitLineSource = { ensure: async () => false, pick: () => null };
        assert.isTrue((await loadRecruitLine(empty, 'x', 'star_up')) === null);
    });

    return suite;
}
