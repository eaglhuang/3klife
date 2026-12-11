// @spec-source → 武將台詞系統（PROG-2-9964）；招募／升星／初見／外派情境台詞（PROG-2-11247）
/**
 * RecruitLineSpeech.test.ts — 招募情境台詞的純邏輯：最高稀有度挑選、先載入再取句、失敗退回 null。純邏輯，不依賴 cc。
 */
import { TestSuite, assert } from './TestRunner';
import { topRarityGeneralId, loadRecruitLine, RecruitLineSource } from '../assets/scripts/core/dialogue/RecruitLineSpeech';
import type { GeneralConfig, GeneralDetailRarityTier } from '../assets/scripts/core/models/GeneralUnit';
import { pickFirstMeetGeneral, markFirstMet } from '../assets/scripts/core/dialogue/FirstMeet';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService, normalizeFirstMeetGeneralIds } from '../assets/scripts/core/services/PlayerSaveService';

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

    suite.test('pickFirstMeetGeneral 依在場順序挑第一位未初見者；全部見過或無人在場回 null', () => {
        assert.equals('b', pickFirstMeetGeneral(['a'], ['a', 'b', 'c']) ?? '');
        assert.equals('c', pickFirstMeetGeneral(['a', 'b'], ['a', 'b', 'c']) ?? '');
        assert.isTrue(pickFirstMeetGeneral(['a', 'b'], ['a', 'b']) === null);
        assert.isTrue(pickFirstMeetGeneral([], []) === null);
    });

    suite.test('markFirstMet 同一武將只新增一次，且不改原陣列', () => {
        const original = ['a'];
        const first = markFirstMet(original, 'b');
        assert.isTrue(first.added);
        assert.equals('a,b', first.ids.join(','));
        assert.equals('a', original.join(','));
        const again = markFirstMet(first.ids, 'b');
        assert.isFalse(again.added);
        assert.equals('a,b', again.ids.join(','));
        assert.isFalse(markFirstMet([], '').added);
    });

    suite.test('舊存檔沒有 firstMeetGeneralIds 時讀回空集合；壞資料去重並略過非字串', () => {
        assert.equals('', normalizeFirstMeetGeneralIds(undefined).join(','));
        assert.equals('', normalizeFirstMeetGeneralIds('cao_cao').join(','));
        assert.equals('a,b', normalizeFirstMeetGeneralIds(['a', 1, 'b', 'a', '']).join(','));
    });

    suite.test('初見旗標存讀檔往返：換新 session 讀回同一名單，重複標記不重複計', async () => {
        const storage = new MemoryStorageAdapter();
        const a = new GameSession(3);
        a.setSaveService(new PlayerSaveService(storage));
        assert.isTrue(await a.markGeneralFirstMet('cao_cao'));
        assert.isTrue(await a.markGeneralFirstMet('liu_bei'));
        assert.isFalse(await a.markGeneralFirstMet('cao_cao'));

        const b = new GameSession(3);
        b.setSaveService(new PlayerSaveService(storage));
        assert.isTrue(await b.load());
        assert.equals('cao_cao,liu_bei', b.firstMeetGeneralIds.join(','));
        assert.isFalse(await b.markGeneralFirstMet('liu_bei'));
    });

    suite.test('沒有初見紀錄的存檔讀回為空（舊檔相容）', async () => {
        const storage = new MemoryStorageAdapter();
        const a = new GameSession(3);
        a.setSaveService(new PlayerSaveService(storage));
        await a.save();
        const b = new GameSession(3);
        b.setSaveService(new PlayerSaveService(storage));
        assert.isTrue(await b.load());
        assert.equals(0, b.firstMeetGeneralIds.length);
    });

    return suite;
}
