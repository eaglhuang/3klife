/**
 * AcademyFlowWiring — 學府支援編組輸入與童言收錄依賴的組裝（PROG-2-11754）
 *
 * 涵蓋：好友教官轉可借快照、編組輸入帶自有候選與規則、沒有自有候選不走編組、借用格確定後記進帳本且受學年次數限制、
 * 童言擁有者＝父母＋兩位傳承師（去重、略過空值）、收藏狀態寫入／讀回與存檔往返。
 */
import { assert, TestSuite } from './TestRunner';
import type { AcademyStateSnapshot } from '../assets/scripts/core/systems/nurture/AcademyTypes';
import type { AcademySummerEventPick } from '../assets/scripts/core/systems/nurture/AcademySummerEventPicker';
import { applyAcademySummerEvent, createBorrowRecorder, createKidQuoteDeps, createSupportFormationInput, npcFriendSnapshots, KID_QUOTE_TEACHER_COUNT } from '../assets/scripts/ui/core/AcademyFlowWiring';
import { DEFAULT_ACADEMY_BORROW_RULES, borrowedCardKeyOf, createEmptyAcademyBorrowLedger } from '../assets/scripts/core/systems/nurture/AcademyBorrowedSupport';
import { normalizeAcademyBorrowGroupRules } from '../assets/scripts/core/systems/nurture/AcademyBorrowCandidates';
import { normalizeKidQuoteTriggerConfig } from '../assets/scripts/core/systems/nurture/AcademyKidQuoteTrigger';
import { EMPTY_COLLECTION_STATE, isEmptyCollectionState, normalizeCollectionState, unlockedEntries } from '../assets/scripts/shared/collection/CollectionRules';
import { buildAcademyWhimsyCollectionDef } from '../assets/scripts/shared/collection/AcademyWhimsyCollection';
import type { NpcFriendMentor } from '../assets/scripts/core/systems/NpcFriendMentor';
import * as fs from 'fs';
import * as path from 'path';

const FRIENDS: NpcFriendMentor[] = [
    { friendId: 'F1', displayName: '好友甲', supportTemplateId: 'G_A', isSSR: false, star: 5 },
    { friendId: 'F2', displayName: '好友乙', supportTemplateId: 'G_B', isSSR: true, star: 2 },
];

export function createAcademyFlowWiringSuite(): TestSuite {
    const suite = new TestSuite('AcademyFlowWiring');

    suite.test('好友教官轉成可借快照：原主、武將、顯示名、羈絆（星等）都帶上', () => {
        const snaps = npcFriendSnapshots(FRIENDS);
        assert.equals(2, snaps.length);
        assert.equals('F1', snaps[0].ownerId);
        assert.equals('G_A', snaps[0].generalId);
        assert.equals('好友甲', snaps[0].displayName);
        assert.equals(5, snaps[0].bond);
    });

    suite.test('編組輸入：帶自有候選、好友快照與規則；沒有自有候選時回 null（不走編組）', () => {
        const rec = createBorrowRecorder({ rules: DEFAULT_ACADEMY_BORROW_RULES, snapshots: () => npcFriendSnapshots(FRIENDS), borrowerId: () => 'player', turn: () => 1 });
        const make = createSupportFormationInput({
            rules: DEFAULT_ACADEMY_BORROW_RULES, groupRules: normalizeAcademyBorrowGroupRules({}), ledger: rec.ledger,
            snapshots: () => npcFriendSnapshots(FRIENDS), borrowerId: () => 'player', turn: () => 1,
        });
        assert.equals(null, make('c1', []));
        const input = make('c1', [{ generalId: 'G_MINE', displayName: '自己人' }])!;
        assert.equals(1, input.ownCandidates.length);
        assert.equals(2, input.snapshots.length);
        assert.equals('player', input.borrowerId);
        assert.equals(1, input.turn);
    });

    suite.test('借用格確定後記進帳本；本學年次數滿了就不再記；沒選借用格不記', () => {
        let turn = 1;
        const rec = createBorrowRecorder({ rules: DEFAULT_ACADEMY_BORROW_RULES, snapshots: () => npcFriendSnapshots(FRIENDS), borrowerId: () => 'player', turn: () => turn });
        const empty = { ownSlots: [null, null, null, null, null], borrowedCardKey: null, borrowedGeneralId: null };
        assert.isTrue(rec.onConfirm(empty), '沒借人視為成功');
        assert.equals(0, rec.ledger().records.length);
        const pick = (owner: string, general: string) => ({ ...empty, borrowedCardKey: borrowedCardKeyOf(owner, general), borrowedGeneralId: general });
        rec.onConfirm(pick('F1', 'G_A'));
        assert.equals(1, rec.ledger().records.length);
        turn = 5;
        rec.onConfirm(pick('F2', 'G_B'));
        assert.equals(2, rec.ledger().records.length);
        turn = 6;
        assert.isFalse(rec.onConfirm(pick('F1', 'G_A')), '同學年第三次借用被擋要回 false 讓控制器提示');
        assert.equals(2, rec.ledger().records.length, '同學年第三次借用被擋，不記');
        assert.isFalse(rec.onConfirm(pick('NOBODY', 'G_X')), '快照裡沒有的借用卡回 false');
        assert.equals(2, rec.ledger().records.length, '快照裡沒有的借用卡不記');
    });

    suite.test('童言依賴：擁有者＝父母加前兩位傳承師，去重並略過空值；收錄交給 unlock', async () => {
        const whimsy = { collectionId: 'collection.childWhimsy', entries: [{ id: 'W1', category: 'object' }] };
        const writes: unknown[] = [];
        const cfg = normalizeKidQuoteTriggerConfig(JSON.parse(fs.readFileSync(path.resolve(__dirname, '../assets/resources/data/academy-kid-quote-trigger.json'), 'utf8')));
        const deps = createKidQuoteDeps({
            state: () => EMPTY_COLLECTION_STATE,
            def: buildAcademyWhimsyCollectionDef(whimsy.collectionId, whimsy.entries),
            entries: whimsy.entries,
            config: cfg,
            parentIdsOf: () => ['dad', undefined, 'dad'],
            unlock: (w) => { writes.push(w); },
        });
        assert.equals(2, KID_QUOTE_TEACHER_COUNT);
        assert.equals('dad,t1,t2', deps.owners('c1', ['t1', 't2', 't3']).join(','));
        assert.equals('dad,t1', deps.owners('c1', ['dad', 't1']).join(','), '傳承師與父母同一人只算一份');
        await deps.collect({ collectionId: 'c', subject: 's', entryId: 'e' });
        assert.equals(1, writes.length);
        assert.equals(1, deps.candidates().length);
        assert.equals(cfg, deps.config());
    });

    suite.test('收藏狀態存檔往返：空狀態判斷、壞資料補空、解鎖內容保留', () => {
        assert.isTrue(isEmptyCollectionState(EMPTY_COLLECTION_STATE));
        assert.isTrue(isEmptyCollectionState(normalizeCollectionState(undefined)));
        assert.isTrue(isEmptyCollectionState(normalizeCollectionState({ unlocked: 'x', claimed: 5 })));
        const def = buildAcademyWhimsyCollectionDef('collection.childWhimsy', [{ id: 'W1' }]);
        const saved = normalizeCollectionState({ unlocked: { 'collection.childWhimsy@dad': ['W1', 7] }, claimed: { k: [0, 'x'] } });
        assert.isFalse(isEmptyCollectionState(saved));
        assert.equals('W1', unlockedEntries(saved, def, 'dad').join(','));
        assert.equals('0', saved.claimed.k.join(','));
    });

    suite.test('借用帳本可由存檔帶入，記帳成功時回呼寫回；被規則擋下不回呼', () => {
        let saved = 0;
        let last = -1;
        const seed = { schema: createEmptyAcademyBorrowLedger().schema, records: [{ borrowerId: 'player', ownerId: 'F1', generalId: 'G_A', turn: 1 }] };
        const rec = createBorrowRecorder({
            rules: DEFAULT_ACADEMY_BORROW_RULES, snapshots: () => npcFriendSnapshots(FRIENDS), borrowerId: () => 'player', turn: () => 2,
            initial: seed, onChange: (l) => { saved++; last = l.records.length; },
        });
        assert.equals(1, rec.ledger().records.length);
        const empty = { ownSlots: [null, null, null, null, null], borrowedCardKey: null, borrowedGeneralId: null };
        // 同卡冷卻中：重開遊戲後帶入的帳本仍擋得住，不回呼
        rec.onConfirm({ ...empty, borrowedCardKey: borrowedCardKeyOf('F1', 'G_A'), borrowedGeneralId: 'G_A' });
        assert.equals(0, saved);
        assert.equals(1, rec.ledger().records.length);
    });

    suite.test('夏訓事件套數值：五維夾在 0～上限、心情與精力夾限，不改傳入快照', () => {
        const base = { stats: { str: 498, lea: 2, int: 100, pol: 100, cha: 100 }, energy: 98, mood: 99 } as unknown as AcademyStateSnapshot;
        const pick = { id: 'E', venue: 'WU', titleKey: 't', lineKey: 'l', statDelta: { str: 10, lea: -10 }, moodDelta: 8, energyDelta: 9 } as unknown as AcademySummerEventPick;
        const out = applyAcademySummerEvent(base, pick);
        assert.equals(500, out.stats.str);
        assert.equals(0, out.stats.lea);
        assert.equals(100, out.energy);
        assert.equals(100, out.mood);
        assert.equals(498, base.stats.str, '原快照不被修改');
        const low = applyAcademySummerEvent({ ...base, energy: 1, mood: 1 } as AcademyStateSnapshot, { ...pick, moodDelta: -50, energyDelta: -50 } as AcademySummerEventPick);
        assert.equals(0, low.energy);
        assert.equals(0, low.mood);
    });

    suite.test('夏訓事件的精力上限跟著快照（祠堂 110），不反扣', () => {
        const base = { stats: { str: 1, lea: 1, int: 1, pol: 1, cha: 1 }, energy: 108, energyMax: 110, mood: 50 } as unknown as AcademyStateSnapshot;
        const pick = { id: 'E', venue: 'WU', titleKey: 't', lineKey: 'l', statDelta: {}, moodDelta: 0, energyDelta: 9 } as unknown as AcademySummerEventPick;
        assert.equals(110, applyAcademySummerEvent(base, pick).energy);
        assert.equals(105, applyAcademySummerEvent(base, { ...pick, energyDelta: -3 } as AcademySummerEventPick).energy);
    });

    return suite;
}
