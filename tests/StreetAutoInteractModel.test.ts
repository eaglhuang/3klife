/**
 * StreetAutoInteractModel.test.ts — 武將自主互動（吵架／和好／喝茶）觸發判定
 */
import { TestSuite, assert } from './TestRunner';
import {
    AutoInteractBook, DEFAULT_AUTO_INTERACT, autoInteractFriendshipAction, autoInteractLineKey, decideAutoInteract, eligibleKinds, startAutoRun, startDuoRun, tickAutoRun, duoCandidatePairs,
} from '../assets/scripts/ui/life/StreetAutoInteractModel';
import type { AutoActorView, AutoDecideInput } from '../assets/scripts/ui/life/StreetAutoInteractModel';

import { createDuoLineProvider, castToDuoId } from '../assets/scripts/ui/life/StreetDuoLineAdapter';
import type { DuoLine } from '../assets/scripts/ui/life/LifeDuoLines';

const cfg = DEFAULT_AUTO_INTERACT;

function actor(id: string, o: Partial<AutoActorView> = {}): AutoActorView {
    return { id, x: 100, y: 500, venue: 'mkt_street', busy: false, needLow: false, ...o };
}

function input(actors: AutoActorView[], fr: number, o: Partial<AutoDecideInput> = {}): AutoDecideInput {
    return { now: 100, slotSeq: 3, actors, friendship: () => fr, teaVenueOpen: true, ...o };
}

const always = () => 0;
const never = () => 0.999;

export function createStreetAutoInteractModelSuite(): TestSuite {
    const suite = new TestSuite('StreetAutoInteractModel 武將自主互動');

    suite.test('預設好感 0、需求滿：不吵架也不喝茶（初始武將不會一見面就吵）', () => {
        const a = [actor('a'), actor('b'), actor('c', { x: 120 })];
        assert.equals(null, decideAutoInteract(input(a, 0), new AutoInteractBook(), always));
    });

    suite.test('好感低且相鄰：吵架；好感剛好在門檻也算', () => {
        const a = [actor('a'), actor('b', { x: 200 })];
        const d = decideAutoInteract(input(a, cfg.quarrel.friendshipMax), new AutoInteractBook(), always);
        assert.equals('quarrel', d?.kind as string);
        assert.equals(null, decideAutoInteract(input(a, cfg.quarrel.friendshipMax + 1), new AutoInteractBook(), always));
    });

    suite.test('雙方需求都低且好感不高：吵架；只有一方低不吵', () => {
        const both = [actor('a', { needLow: true }), actor('b', { needLow: true })];
        assert.equals('quarrel', decideAutoInteract(input(both, 0), new AutoInteractBook(), always)?.kind as string);
        const one = [actor('a', { needLow: true }), actor('b')];
        assert.equals(null, decideAutoInteract(input(one, 0), new AutoInteractBook(), always));
        // 好感高的朋友就算雙方都餓也不吵
        assert.equals(null, decideAutoInteract(input(both, cfg.quarrel.needBranchFriendshipMax + 1), new AutoInteractBook(), always));
    });

    suite.test('不相鄰也不同店不吵；同店即使很遠也可以', () => {
        const far = [actor('a'), actor('b', { x: 5000, venue: 'mkt_inn' })];
        assert.equals(null, decideAutoInteract(input(far, -50), new AutoInteractBook(), always));
        const sameVenue = [actor('a'), actor('b', { x: 900 })];
        assert.equals('quarrel', decideAutoInteract(input(sameVenue, -50), new AutoInteractBook(), always)?.kind as string);
    });

    suite.test('任一方忙碌（被抓、受指派、聊天、有泡泡）就不互動', () => {
        const a = [actor('a', { busy: true }), actor('b')];
        assert.equals(0, eligibleKinds(a[0], a[1], input(a, -50), new AutoInteractBook()).length);
    });

    suite.test('機率沒過就不發生；rng 固定可重現', () => {
        const a = [actor('a'), actor('b')];
        assert.equals(null, decideAutoInteract(input(a, -50), new AutoInteractBook(), never));
        const seq = () => { let i = 0; const v = [0.9, 0.1]; return () => v[i++ % 2]; };
        const r1 = decideAutoInteract(input(a, -50), new AutoInteractBook(), seq());
        const r2 = decideAutoInteract(input(a, -50), new AutoInteractBook(), seq());
        assert.equals(JSON.stringify(r1), JSON.stringify(r2));
    });

    suite.test('和好：先吵過且隔至少一個時段；同一時段不和好；和好後記憶清除', () => {
        const book = new AutoInteractBook();
        const a = [actor('a'), actor('b')];
        book.record({ kind: 'quarrel', aId: 'a', bId: 'b' }, 0, 3);
        const later = (slot: number) => input(a, 0, { now: 1000, slotSeq: slot });
        assert.equals(null, decideAutoInteract(later(3), book, always));
        const d = decideAutoInteract(later(4), book, always);
        assert.equals('reconcile', d?.kind as string);
        book.record(d!, 1000, 4);
        assert.equals(undefined, book.quarrelSlotOf('a', 'b'));
        // 沒吵過的一對不會和好
        assert.equals(null, decideAutoInteract(input(a, 0, { now: 5000, slotSeq: 9 }), new AutoInteractBook(), always));
    });

    suite.test('喝茶：好感高且茶館可去；茶館關著或好感不夠都不喝', () => {
        const a = [actor('a'), actor('b', { x: 900, venue: 'mkt_inn' })];
        assert.equals('tea', decideAutoInteract(input(a, cfg.tea.friendshipMin), new AutoInteractBook(), always)?.kind as string);
        assert.equals(null, decideAutoInteract(input(a, cfg.tea.friendshipMin - 1), new AutoInteractBook(), always));
        assert.equals(null, decideAutoInteract(input(a, 60, { teaVenueOpen: false }), new AutoInteractBook(), always));
        const tooFar = [actor('a'), actor('b', { x: 100 + cfg.tea.maxDistPx + 1 })];
        assert.equals(null, decideAutoInteract(input(tooFar, 60), new AutoInteractBook(), always));
    });

    suite.test('冷卻：同一對與同一個人互動後一段時間內不再觸發', () => {
        const book = new AutoInteractBook();
        const a = [actor('a'), actor('b'), actor('c')];
        book.record({ kind: 'quarrel', aId: 'a', bId: 'b' }, 100, 3);
        assert.equals(null, decideAutoInteract(input(a, -50, { now: 100 + cfg.actorCooldownSec - 1 }), book, always));
        // 冷卻過後（個人與配對都過）又可以
        const t = 100 + Math.max(cfg.pairCooldownSec, cfg.actorCooldownSec) + 1;
        assert.equals(true, decideAutoInteract(input(a, -50, { now: t, slotSeq: 4 }), book, always) !== null);
    });

    suite.test('每時段上限：單種與總數；換時段歸零', () => {
        const book = new AutoInteractBook();
        const a = [actor('a'), actor('b')];
        book.record({ kind: 'quarrel', aId: 'x', bId: 'y' }, 0, 3);
        assert.equals(null, decideAutoInteract(input(a, -50, { now: 5000 }), book, always)); // 吵架每時段 1 次
        assert.equals(true, decideAutoInteract(input(a, -50, { now: 5000, slotSeq: 4 }), book, always) !== null);
        const full = new AutoInteractBook();
        for (let i = 0; i < cfg.perSlotCap.total; i++) full.record({ kind: 'tea', aId: `p${i}`, bId: `q${i}` }, 0, 3);
        assert.equals(null, decideAutoInteract(input(a, 90, { now: 5000 }), full, always));
    });

    suite.test('好感只走友誼行為表：喝茶有對應行為，吵架／和好沒有（只演出）；台詞 key 預留', () => {
        assert.equals('idle_proposal_visit', autoInteractFriendshipAction('tea') as string);
        assert.equals(null, autoInteractFriendshipAction('quarrel'));
        assert.equals(null, autoInteractFriendshipAction('reconcile'));
        assert.equals('life.auto.quarrel', autoInteractLineKey('quarrel'));
        assert.equals('life.auto.tea', autoInteractLineKey('tea'));
    });

    suite.test('互動狀態機：吵架直接演出倒數完結束；喝茶先去、到齊才開始、逾時放棄', () => {
        const q = startAutoRun({ kind: 'quarrel', aId: 'a', bId: 'b' });
        assert.equals('act', q.phase);
        assert.equals('none', tickAutoRun(q, 1, false));
        assert.equals('finish', tickAutoRun(q, cfg.quarrel.durationSec, false));
        const t = startAutoRun({ kind: 'tea', aId: 'a', bId: 'b' });
        assert.equals('go', t.phase);
        assert.equals('none', tickAutoRun(t, 1, false));
        assert.equals('begin-act', tickAutoRun(t, 1, true));
        assert.equals('finish', tickAutoRun(t, cfg.tea.durationSec, true));
        const lost = startAutoRun({ kind: 'tea', aId: 'a', bId: 'b' });
        assert.equals('abort', tickAutoRun(lost, cfg.tea.goTimeoutSec, false));
    });

    suite.test('雙人台詞：只記總數與冷卻、不留吵架記憶', () => {
        const book = new AutoInteractBook();
        const run = startDuoRun({ id: 'd1', aId: 'a', bId: 'b', aKey: 'k.a', bKey: 'k.b', positive: false }, 2);
        assert.equals('duo', run.kind);
        assert.equals(4, run.left);
        book.recordDuo('a', 'b', 0, 3);
        assert.equals(1, book.countOf(3));
        assert.equals(undefined, book.quarrelSlotOf('a', 'b'));
        assert.equals(true, book.pairCooling('a', 'b', 1));
    });

    suite.test('雙人台詞候選對：忙碌、冷卻、不相鄰不同店者排除', () => {
        const book = new AutoInteractBook();
        const a = [actor('a'), actor('b'), actor('c', { busy: true }), actor('d', { x: 9000, venue: 'mkt_inn' })];
        const pairs = duoCandidatePairs(input(a, 0), book).map(([x, y]) => `${x.id}${y.id}`);
        assert.equals('ab', pairs.join(','));
        book.recordDuo('a', 'b', 100, 3);
        assert.equals(0, duoCandidatePairs(input(a, 0), book).length);
    });

    suite.test('雙人台詞轉接：連字號對應、無條件的一則有冷卻不會連續重播、先後手對調', () => {
        assert.equals('zhang-fei', castToDuoId('zhang_fei'));
        const line: DuoLine = { id: 'duo_01', no: 1, aId: 'zhang-fei', bId: 'zhuge-liang', venue: 'mkt_teahouse', when: {}, lines: { a: 'k.a', b: 'k.b' }, outcome: 'positive', disabled: false };
        let turn = 10;
        const p = createDuoLineProvider([line], { turn: () => turn, satietyOf: () => 100, energyOf: () => 100 });
        const q = (x: string, y: string) => ({ aId: x, bId: y, venueId: 'mkt_teahouse', needLow: false, friendship: 0, rng: () => 0 });
        const first = p(q('zhuge_liang', 'zhang_fei'));
        assert.equals('zhang_fei', first?.aId as string);
        assert.equals('k.a', first?.aKey as string);
        assert.equals(null, p(q('zhang_fei', 'zhuge_liang')));
        turn = 13;
        assert.equals(null, p(q('zhang_fei', 'zhuge_liang'))); // 上一則不連續重播
        assert.equals(null, p({ ...q('zhang_fei', 'zhuge_liang'), venueId: 'mkt_inn' }));
    });

    return suite;
}
