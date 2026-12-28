/**
 * TallyPickFilter 測試（武將詳情「挑選虎符」清單的全部／可裝上篩選）
 *
 * 驗證：開關預設關閉、代號解析、篩選結果（不改輸入）、籤上的張數與選中狀態。
 * 獨立執行：npx ts-node --project tsconfig.test.json tests/TallyPickFilter.test.ts
 */
import { assert, TestSuite } from './TestRunner';
import type { TallySlotCandidate } from '../assets/scripts/core/systems/TallySlotController';
import type { TigerTallyCard } from '../assets/scripts/core/models/TigerTallyCard';
import {
    applyTallyPickFilter,
    parseTallyPickFilter,
    tallyPickFilterGroups,
    TALLY_PICK_FILTER_ENABLED,
    TALLY_PICK_FILTER_GROUP,
} from '../assets/scripts/ui/general-detail/TallyPickFilter';

function cand(uid: string, holderName: string | null): TallySlotCandidate {
    return { card: { uid } as unknown as TigerTallyCard, holderName };
}

export function createTallyPickFilterSuite(): TestSuite {
    const suite = new TestSuite('TallyPickFilter (挑選虎符：全部／可裝上篩選)');

    suite.test('開關預設關閉，舊版畫面不變', () => {
        assert.isFalse(TALLY_PICK_FILTER_ENABLED);
    });

    suite.test('代號解析：只認 all 與 free，其他回傳 null', () => {
        assert.equals('all', parseTallyPickFilter('all'));
        assert.equals('free', parseTallyPickFilter('free'));
        assert.equals(null, parseTallyPickFilter('held'));
        assert.equals(null, parseTallyPickFilter(''));
    });

    suite.test('篩選：all 保留全部且順序不變；free 只留不在別人身上的', () => {
        const list = [cand('a', null), cand('b', '呂布'), cand('c', null)];
        const all = applyTallyPickFilter(list, 'all');
        assert.equals(3, all.length);
        assert.equals('b', all[1].card.uid);
        const free = applyTallyPickFilter(list, 'free');
        assert.equals(2, free.length);
        assert.equals('a', free[0].card.uid);
        assert.equals('c', free[1].card.uid);
    });

    suite.test('篩選不修改輸入陣列', () => {
        const list = [cand('a', null), cand('b', '呂布')];
        const snapshot = list.map((c) => c.card.uid).join(',');
        applyTallyPickFilter(list, 'free');
        applyTallyPickFilter(list, 'all');
        assert.equals(snapshot, list.map((c) => c.card.uid).join(','));
        assert.equals(2, list.length);
    });

    suite.test('籤：張數為篩前數量，選中狀態跟著 selected', () => {
        const list = [cand('a', null), cand('b', '呂布'), cand('c', '關羽')];
        const [group] = tallyPickFilterGroups('free', list);
        assert.equals(TALLY_PICK_FILTER_GROUP, group.id);
        assert.equals('free', group.selected);
        assert.equals(2, group.options.length);
        assert.equals('all', group.options[0].id);
        assert.equals(3, group.options[0].count);
        assert.equals('free', group.options[1].id);
        assert.equals(1, group.options[1].count);
    });

    suite.test('空清單：兩顆籤都是 0 張，篩選後仍為空', () => {
        const [group] = tallyPickFilterGroups('all', []);
        assert.equals(0, group.options[0].count);
        assert.equals(0, group.options[1].count);
        assert.equals(0, applyTallyPickFilter([], 'free').length);
    });

    return suite;
}
