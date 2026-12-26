/**
 * LifeStorySave.test.ts — 生活圈事件紀錄（lifeStory）與八卦已看（lifeGossip）的存檔資料：
 * 舊檔相容、存讀來回、上限與丟棄順序、前因校正、壞資料、大小上限、同步旗標、伺服器白名單、版號、重置
 */
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService, PLAYER_SAVE_KEY } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { SAVE_VERSION_LATEST } from '../assets/scripts/core/storage/SaveVersion';
import { NEW_SAVE_ROOTS } from '../assets/scripts/core/systems/SyncDeltaDefer';
import {
    emptyLifeGossip, emptyLifeStory, LIFE_GOSSIP_MAX_BYTES, LIFE_GOSSIP_SEEN_MAX, LIFE_STORY_BIG_MAX, LIFE_STORY_MAX_BYTES, LIFE_STORY_PAIRS_MAX,
    LifeStoryCauseMemory, lastPairEvents, lifeStoryJsonBytes, lifePairKey, LIFE_STORY_SAVE_ROOTS, lifeStoryHeldBackRoots, isLifeStorySyncEnabled,
    markGossipSeen, normalizeLifeGossip, normalizeLifeStory, recentBig, recordLifeStory, recordLifeStoryDetailed, setLifeStorySyncEnabled,
    unionHeldBackRoots, type LifeStoryState,
} from '../assets/scripts/core/life/LifeStorySave';
import type { LifeHappening, LifeHappeningKind } from '../assets/scripts/core/life/LifeHappening';
import { isLifeBondsEnabled, lifeBondsHeldBackRoots, setLifeBondsEnabled } from '../assets/scripts/core/life/LifeBonds';
import { validateSyncFullSaveKeys, validateSyncPatchValues } from '../server/schema/sync06-patch-whitelist';
import {
    buildThreads, LETTER_GIFT_PERSONAL, LETTER_GIFT_SILVER, letterReplyOf, LifeLetterReplies, replyToLetter, type LifeChatBubble, type LifeChatLines,
} from '../assets/scripts/ui/life/LifeChatModel';
import { ECONOMY_SAVE_DEFAULT } from '../assets/scripts/core/shared-base/SharedBaseTypes';
import rules from '../assets/resources/data/life-story-rules.json';
import { TestSuite, assert } from './TestRunner';

const LINES: LifeChatLines = { has: () => true, line: (key) => key };

/** 目前存檔狀態下的信（兩人各一串） */
function lettersOf(s: GameSession): LifeChatBubble[] {
    const out: LifeChatBubble[] = [];
    buildThreads({ story: () => s.lifeStory, live: () => [], requests: () => [] }, LINES).forEach((t) => t.bubbles.forEach((b) => out.push(b)));
    return out;
}

async function reload(adapter: MemoryStorageAdapter): Promise<GameSession> {
    const r = new GameSession(72);
    r.setSaveService(new PlayerSaveService(adapter));
    assert.isTrue(await r.load());
    return r;
}

async function withLetters(events: LifeHappening[]): Promise<{ s: GameSession; adapter: MemoryStorageAdapter }> {
    const adapter = new MemoryStorageAdapter();
    const s = new GameSession(71);
    s.setSaveService(new PlayerSaveService(adapter));
    s.startNewGame(71);
    s.commitEconomySlice({ ...ECONOMY_SAVE_DEFAULT, treasury: { gold: 100, grain: 0 }, personalGold: {} });
    events.forEach((ev) => s.recordLifeStory(ev));
    await s.save();
    return { s, adapter };
}

let uid = 0;

/** 造一件事（與 LifeHappeningLog.emit 填的欄位一致） */
function happening(over: Partial<LifeHappening> & { actorId: string; targetId: string | null; weight: 'small' | 'big' }): LifeHappening {
    uid++;
    return {
        id: `h${uid}`,
        kind: 'chat' as LifeHappeningKind,
        outcome: 'success',
        sceneId: 'street',
        season: 1,
        slotSeq: uid,
        atSec: uid,
        causeId: null,
        reason: 'need.hunger',
        effects: {},
        extra: {},
        ...over,
    };
}

function pairEv(actor: string, target: string, season: number, kind: LifeHappeningKind = 'chat'): LifeHappening {
    return happening({ actorId: actor, targetId: target, weight: 'small', season, kind });
}

function bigEv(id: string, season: number, causeId: string | null = null, actor = 'g_a', target: string | null = 'g_b'): LifeHappening {
    return { ...happening({ actorId: actor, targetId: target, weight: 'big', season, kind: 'quarrel', causeId }), id };
}

function longId(prefix: string, n: number): string {
    const pad = 'x'.repeat(LONG_ID_LEN - prefix.length - String(n).length);
    return `${prefix}${pad}${n}`;
}
const LONG_ID_LEN = 64;

export function createLifeStorySaveSuite(): TestSuite {
    const suite = new TestSuite('LifeStorySave 存檔相容');

    suite.test('舊檔缺欄位讀入為空；沒有資料時不寫欄位', async () => {
        const adapter = new MemoryStorageAdapter();
        const s = new GameSession(51);
        s.setSaveService(new PlayerSaveService(adapter));
        s.startNewGame(51);
        await s.save();
        const raw = JSON.parse(JSON.stringify(await adapter.get<unknown>(PLAYER_SAVE_KEY)));
        assert.equals(undefined, raw.lifeStory);
        assert.equals(undefined, raw.lifeGossip);
        const r = new GameSession(52);
        r.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await r.load());
        assert.equals(0, Object.keys(r.lifeStory.pairs).length);
        assert.equals(0, r.lifeStory.big.length);
        assert.equals(0, r.lifeGossip.claimed.length);
        assert.equals(0, Object.keys(r.lifeGossip.seen).length);
    });

    suite.test('存讀來回一致；讀回再存仍保留', async () => {
        const adapter = new MemoryStorageAdapter();
        const s = new GameSession(53);
        s.setSaveService(new PlayerSaveService(adapter));
        s.startNewGame(53);
        s.recordLifeStory(pairEv('g_a', 'g_b', 2));
        s.recordLifeStory(bigEv('big1', 3));
        assert.isTrue(s.markLifeGossipSeen('gossip_1'));
        await s.save();
        const before = JSON.stringify(s.lifeStory);
        const r = new GameSession(54);
        r.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await r.load());
        assert.equals(before, JSON.stringify(r.lifeStory));
        assert.equals(JSON.stringify(s.lifeGossip), JSON.stringify(r.lifeGossip));
        await r.save();
        const again = new GameSession(55);
        again.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await again.load());
        assert.equals(before, JSON.stringify(again.lifeStory));
    });

    suite.test('重置（開新局）會清空事件紀錄與八卦已看', async () => {
        const s = new GameSession(56);
        s.startNewGame(56);
        s.recordLifeStory(pairEv('g_a', 'g_b', 2));
        s.recordLifeStory(bigEv('big2', 2));
        s.markLifeGossipSeen('gossip_2');
        assert.isFalse(s.lifeStory.big.length === 0);
        s.startNewGame(57);
        assert.equals(0, s.lifeStory.big.length);
        assert.equals(0, Object.keys(s.lifeStory.pairs).length);
        assert.equals(0, Object.keys(s.lifeGossip.seen).length);
    });

    suite.test('GameSession 的讀取是複本，改了不影響內部', async () => {
        const s = new GameSession(58);
        s.startNewGame(58);
        s.recordLifeStory(bigEv('big3', 1));
        const copy = s.lifeStory;
        copy.big.length = 0;
        assert.equals(1, s.lifeStory.big.length);
    });

    return suite;
}

export function createLifeStoryRecordSuite(): TestSuite {
    const suite = new TestSuite('LifeStorySave 記錄與上限');

    suite.test('兩人事進 pairs（最近 3 件，新的在前讀出）；不改傳入物件', () => {
        const base = emptyLifeStory();
        const snapshot = JSON.stringify(base);
        let st = base;
        for (let i = 1; i <= 4; i++) st = recordLifeStory(st, pairEv('g_b', 'g_a', i));
        assert.equals(snapshot, JSON.stringify(base));
        const key = lifePairKey('g_a', 'g_b');
        assert.equals('g_a|g_b', key);
        assert.equals(3, st.pairs[key].length);
        const last = lastPairEvents(st, 'g_a', 'g_b');
        assert.equals(3, last.length);
        assert.equals(4, last[0].season);
        assert.equals(2, last[2].season);
        assert.isFalse(last[0].actorIsFirst);
        assert.equals(0, lastPairEvents(st, 'g_a', 'g_zz').length);
    });

    suite.test('ruleId 存規則 id：認 extra.ruleId，其次 extra.rule（LifeStoryHost 送的），都沒有才用原因代號', () => {
        const ev = (extra: Record<string, string>): LifeHappening => happening({
            actorId: 'g_b', targetId: 'g_a', weight: 'small', season: 1, kind: 'quarrel', reason: 'story.jealous', extra,
        });
        const rule = (extra: Record<string, string>): string => lastPairEvents(recordLifeStory(emptyLifeStory(), ev(extra)), 'g_a', 'g_b')[0].ruleId;
        assert.equals('quarrel_after_jealous', rule({ rule: 'quarrel_after_jealous' }));
        assert.equals('x_rule', rule({ ruleId: 'x_rule', rule: 'y_rule' }));
        assert.equals('story.jealous', rule({}));
    });

    suite.test('大事進 big（最近 20 件，丟最舊）；小事不進 big', () => {
        let st = emptyLifeStory();
        for (let i = 1; i <= LIFE_STORY_BIG_MAX + 1; i++) st = recordLifeStory(st, bigEv(`big_${i}`, i));
        st = recordLifeStory(st, happening({ actorId: 'g_a', targetId: null, weight: 'small' }));
        assert.equals(LIFE_STORY_BIG_MAX, st.big.length);
        assert.equals(2, st.big[0].season);
        assert.equals(LIFE_STORY_BIG_MAX + 1, recentBig(st)[0].season);
        assert.equals(LIFE_STORY_BIG_MAX + 1, st.big[st.big.length - 1].season);
    });

    suite.test('pairs 最多 60 對，超過丟最久沒發生事的那一對', () => {
        let st = emptyLifeStory();
        for (let i = 0; i < LIFE_STORY_PAIRS_MAX; i++) st = recordLifeStory(st, pairEv(`g_${i}`, 'g_hub', i + 1));
        assert.equals(LIFE_STORY_PAIRS_MAX, Object.keys(st.pairs).length);
        // 讓 g_0 那一對重新發生，最久沒發生的就變成 g_1
        st = recordLifeStory(st, pairEv('g_0', 'g_hub', 100));
        st = recordLifeStory(st, pairEv('g_new', 'g_hub', 101));
        assert.equals(LIFE_STORY_PAIRS_MAX, Object.keys(st.pairs).length);
        assert.equals(0, lastPairEvents(st, 'g_1', 'g_hub').length);
        assert.equals(2, lastPairEvents(st, 'g_0', 'g_hub').length);
        assert.equals(101, lastPairEvents(st, 'g_new', 'g_hub')[0].season);
    });

    suite.test('recordLifeStoryDetailed 回報是否新增與丟掉幾筆；沒變動回原物件', () => {
        let st = emptyLifeStory();
        for (let i = 1; i <= LIFE_STORY_BIG_MAX; i++) st = recordLifeStory(st, bigEv(`b${i}`, i));
        const r = recordLifeStoryDetailed(st, bigEv('b21', 21), {});
        assert.isTrue(r.changed && r.bigAdded);
        assert.equals(1, r.bigDropped);
        const noop = recordLifeStoryDetailed(st, happening({ actorId: 'g_a', targetId: null, weight: 'small' }), {});
        assert.isFalse(noop.changed);
        assert.isTrue(noop.state === st);
    });

    suite.test('causeIndex 校正：丟棄前面的大事時前移，指到已丟的改 null', () => {
        const mem = new LifeStoryCauseMemory();
        let st = emptyLifeStory();
        const ids: string[] = [];
        for (let i = 1; i <= LIFE_STORY_BIG_MAX; i++) {
            const id = `c${i}`;
            ids.push(id);
            const cause = i === 1 ? null : ids[i - 2];
            const r = recordLifeStoryDetailed(st, bigEv(id, i, cause), { causeIndex: mem.causeIndexOf(cause) });
            st = r.state;
            if (r.bigAdded) mem.noted(id, r.bigDropped, st.big.length);
        }
        // c2 在位置 1；c21 以 c2 為前因。加入後丟 c1，c2 前移到 0，c21 的前因也跟著變 0
        const r21 = recordLifeStoryDetailed(st, bigEv('c21', 21, 'c2'), { causeIndex: mem.causeIndexOf('c2') });
        assert.equals(0, r21.state.big[LIFE_STORY_BIG_MAX - 1].causeIndex);
        assert.equals(1, r21.bigDropped);
        st = r21.state;
        mem.noted('c21', r21.bigDropped, st.big.length);
        assert.equals(0, mem.causeIndexOf('c2'));
        assert.equals(null, mem.causeIndexOf('c1'));
        // c22 以 c1（已丟）為前因 → null；加入後丟 c2，c3 的前因 c2 已丟 → c3 的 causeIndex 變 null
        const r22 = recordLifeStoryDetailed(st, bigEv('c22', 22, 'c1'), { causeIndex: mem.causeIndexOf('c1') });
        st = r22.state;
        mem.noted('c22', r22.bigDropped, st.big.length);
        assert.equals(null, st.big[st.big.length - 1].causeIndex);
        const c3 = st.big.filter((b) => b.season === 3)[0];
        assert.equals(null, c3.causeIndex);
        // c21 現在在位置 18；c23 以 c21 為前因 → 加入後丟 c3，c21 前移到 17
        assert.equals(18, mem.causeIndexOf('c21'));
        const r23 = recordLifeStoryDetailed(st, bigEv('c23', 23, 'c21'), { causeIndex: mem.causeIndexOf('c21') });
        assert.equals(17, r23.state.big[r23.state.big.length - 1].causeIndex);
        // c21 自己的前因 c2 已在更早丟掉，所以它的 causeIndex 仍是 null
        assert.equals(null, r23.state.big.filter((b) => b.season === 21)[0].causeIndex);
    });

    suite.test('causeIndex 超出清單或非整數一律視為 null', () => {
        const st = recordLifeStory(emptyLifeStory(), bigEv('x1', 1));
        assert.equals(null, recordLifeStoryDetailed(st, bigEv('x2', 2), { causeIndex: 5 }).state.big[1].causeIndex);
        assert.equals(null, recordLifeStoryDetailed(st, bigEv('x2', 2), { causeIndex: 0.5 }).state.big[1].causeIndex);
        assert.equals(0, recordLifeStoryDetailed(st, bigEv('x2', 2), { causeIndex: 0 }).state.big[1].causeIndex);
    });

    suite.test('LifeStoryCauseMemory：查不到回 null；清空後全部查無', () => {
        const mem = new LifeStoryCauseMemory();
        assert.equals(null, mem.causeIndexOf(null));
        assert.equals(null, mem.causeIndexOf('nope'));
        mem.noted('a', 0, 1);
        assert.equals(0, mem.causeIndexOf('a'));
        mem.clear();
        assert.equals(null, mem.causeIndexOf('a'));
    });

    suite.test('八卦已看：第一次記下季，重複不變；上限 120 條丟最早季的', () => {
        const g0 = emptyLifeGossip();
        const g1 = markGossipSeen(g0, 'entry_a', 4);
        assert.isFalse(g1 === g0);
        const g2 = markGossipSeen(g1, 'entry_a', 9);
        assert.isTrue(g2 === g1);
        assert.equals(4, g2.seen['entry_a']);
        assert.isTrue(markGossipSeen(g2, '', 1) === g2);
        let g = emptyLifeGossip();
        for (let i = 0; i < LIFE_GOSSIP_SEEN_MAX + 1; i++) g = markGossipSeen(g, `e_${i}`, i);
        assert.equals(LIFE_GOSSIP_SEEN_MAX, Object.keys(g.seen).length);
        assert.equals(undefined, g.seen['e_0']);
        assert.equals(LIFE_GOSSIP_SEEN_MAX, g.seen[`e_${LIFE_GOSSIP_SEEN_MAX}`]);
    });

    return suite;
}

export function createLifeStoryNormalizeSuite(): TestSuite {
    const suite = new TestSuite('LifeStorySave 讀檔整理與壞資料');

    suite.test('壞資料略過、不丟例外', () => {
        const junk: unknown[] = [null, undefined, 42, 'x', [], { pairs: 'no', big: 'no' }];
        junk.forEach((j) => {
            assert.equals(0, Object.keys(normalizeLifeStory(j).pairs).length);
            assert.equals(0, normalizeLifeStory(j).big.length);
            assert.equals(0, normalizeLifeGossip(j).claimed.length);
        });
        const st = normalizeLifeStory({
            pairs: {
                'g_a|g_b': [
                    { kind: 'chat', outcome: 'success', season: 1, actorIsFirst: true, ruleId: 'r' },
                    { kind: 'chat', outcome: 'bogus', season: 1, actorIsFirst: true, ruleId: 'r' },
                    null,
                    { kind: 'chat', outcome: 'fail', season: -1, actorIsFirst: true, ruleId: 'r' },
                ],
                'b|a': [{ kind: 'chat', outcome: 'fail', season: 2, actorIsFirst: false, ruleId: 'r' }],
                'a|a': [{ kind: 'chat', outcome: 'fail', season: 2, actorIsFirst: false, ruleId: 'r' }],
                'no_bar': [{ kind: 'chat', outcome: 'fail', season: 2, actorIsFirst: false, ruleId: 'r' }],
                '__proto__|x': [{ kind: 'chat', outcome: 'fail', season: 2, actorIsFirst: false, ruleId: 'r' }],
                'g_c|g_d': 'nope',
            },
            big: [
                { kind: 'quarrel', outcome: 'fail', actorId: 'g_a', targetId: null, sceneId: 's', season: 1, slotSeq: 1, reason: 'r', ruleId: 'r' },
                { kind: 'quarrel', outcome: 'fail', actorId: '', targetId: null, sceneId: 's', season: 1, slotSeq: 2, reason: 'r', ruleId: 'r' },
                { kind: 'quarrel', outcome: 'fail', actorId: 'g_a', targetId: null, sceneId: 's', season: 1, slotSeq: 3, reason: 'r', ruleId: 'r', causeIndex: 0 },
            ],
        });
        assert.equals(JSON.stringify(['g_a|g_b']), JSON.stringify(Object.keys(st.pairs)));
        assert.equals(1, st.pairs['g_a|g_b'].length);
        assert.equals(2, st.big.length);
        assert.equals(null, st.big[0].causeIndex);
        // 原本指向第 0 筆（有效）；第 1 筆被略過後，第 2 筆的前因仍指向新的第 0 筆
        assert.equals(0, st.big[1].causeIndex);
    });

    suite.test('前因位置在略過壞項目後會重新對齊；指向壞項目的改 null', () => {
        const good = { kind: 'quarrel', outcome: 'fail', actorId: 'g_a', targetId: null, sceneId: 's', season: 1, slotSeq: 1, reason: 'r', ruleId: 'r' };
        const st = normalizeLifeStory({
            big: [{ ...good, slotSeq: 1 }, { ...good, actorId: '' }, { ...good, slotSeq: 3, causeIndex: 1 }, { ...good, slotSeq: 4, causeIndex: 2 }],
        });
        // 有效項目：slot1（新 0）、slot3（新 1）、slot4（新 2）
        assert.equals(3, st.big.length);
        assert.equals(null, st.big[1].causeIndex);
        assert.equals(1, st.big[2].causeIndex);
    });

    suite.test('超量截斷：pairs 超過 60 對、大事超過 20 筆、八卦超過上限', () => {
        const pairs: Record<string, unknown[]> = {};
        for (let i = 0; i < 70; i++) pairs[`g_${String(i).padStart(3, '0')}|g_z`] = [{ kind: 'chat', outcome: 'success', season: i, actorIsFirst: true, ruleId: 'r' }];
        const big: unknown[] = [];
        for (let i = 0; i < 25; i++) big.push({ kind: 'quarrel', outcome: 'fail', actorId: 'g_a', targetId: null, sceneId: 's', season: i, slotSeq: i, reason: 'r', ruleId: 'r' });
        const st = normalizeLifeStory({ pairs, big });
        assert.equals(LIFE_STORY_PAIRS_MAX, Object.keys(st.pairs).length);
        assert.equals(20, st.big.length);
        assert.equals(5, st.big[0].season);
        const seen: Record<string, number> = {};
        for (let i = 0; i < LIFE_GOSSIP_SEEN_MAX + 30; i++) seen[`e_${i}`] = i;
        const g = normalizeLifeGossip({ seen, claimed: Array.from({ length: 30 }, (_v, i) => `c_${i}`) });
        assert.isTrue(Object.keys(g.seen).length <= LIFE_GOSSIP_SEEN_MAX);
        assert.equals(20, g.claimed.length);
    });

    suite.test('防禁用鍵：__proto__、constructor 不寫入也不污染原型', () => {
        const raw = JSON.parse('{"seen":{"__proto__":3,"constructor":4,"ok_1":2},"claimed":["__proto__","ok"]}');
        const g = normalizeLifeGossip(raw);
        assert.isFalse(Object.prototype.hasOwnProperty.call(g.seen, '__proto__'));
        assert.equals(1, Object.keys(g.seen).length);
        assert.equals(2, g.seen['ok_1']);
        assert.equals(1, g.claimed.length);
        assert.equals(undefined, (({} as Record<string, unknown>)['polluted']));
    });

    return suite;
}

export function createLifeStorySizeSuite(): TestSuite {
    const suite = new TestSuite('LifeStorySave JSON 大小上限');

    suite.test('長 id 塞滿：lifeStory 不超過 20 KB，超出時先丟最久沒發生的對', () => {
        let st = emptyLifeStory();
        for (let i = 0; i < LIFE_STORY_PAIRS_MAX; i++) {
            const a = longId('a', i);
            const b = longId('b', i);
            for (let k = 0; k < 3; k++) st = recordLifeStory(st, happening({ actorId: a, targetId: b, weight: 'small', season: i * 10 + k, reason: 'r'.repeat(40), extra: { ruleId: 'q'.repeat(40) } }));
        }
        for (let i = 0; i < LIFE_STORY_BIG_MAX; i++) st = recordLifeStory(st, bigEv(`big_${i}`, i, null, longId('a', i), longId('b', i)));
        assert.isTrue(lifeStoryJsonBytes(st) <= LIFE_STORY_MAX_BYTES, `size ${lifeStoryJsonBytes(st)}`);
        const back = normalizeLifeStory(JSON.parse(JSON.stringify(st)));
        assert.isTrue(lifeStoryJsonBytes(back) <= LIFE_STORY_MAX_BYTES);
        assert.equals(JSON.stringify(st), JSON.stringify(back));
    });

    suite.test('長 id 八卦：lifeGossip 不超過 5 KB', () => {
        let g = emptyLifeGossip();
        for (let i = 0; i < LIFE_GOSSIP_SEEN_MAX; i++) g = markGossipSeen(g, longId('entry', i), i);
        const claimed: string[] = [];
        for (let i = 0; i < 20; i++) claimed.push(longId('claim', i));
        const n = normalizeLifeGossip({ seen: g.seen, claimed });
        assert.isTrue(lifeStoryJsonBytes(n) <= LIFE_GOSSIP_MAX_BYTES, `size ${lifeStoryJsonBytes(n)}`);
        assert.isTrue(Object.keys(n.seen).length > 0);
    });

    return suite;
}

export function createLifeStorySyncSuite(): TestSuite {
    const suite = new TestSuite('LifeStorySave 同步旗標與白名單');

    suite.test('旗標預設關；關閉時 lifeStory、lifeGossip 留本機；開啟時不留', () => {
        setLifeStorySyncEnabled(null);
        assert.isFalse(isLifeStorySyncEnabled());
        assert.equals('lifeStory,lifeGossip', lifeStoryHeldBackRoots().join(','));
        setLifeStorySyncEnabled(true);
        try {
            assert.equals(0, lifeStoryHeldBackRoots().length);
        } finally { setLifeStorySyncEnabled(null); }
        assert.equals('lifeStory,lifeGossip', LIFE_STORY_SAVE_ROOTS.join(','));
    });

    suite.test('獨立旗標：事件紀錄旗標不影響結親旗標的 held-back', () => {
        setLifeBondsEnabled(null);
        setLifeStorySyncEnabled(true);
        try {
            assert.equals('lifeBonds,lifeChildren', lifeBondsHeldBackRoots().join(','));
            assert.isFalse(isLifeBondsEnabled());
        } finally { setLifeStorySyncEnabled(null); }
        setLifeStorySyncEnabled(false);
        try {
            assert.equals('lifeBonds,lifeChildren', lifeBondsHeldBackRoots().join(','));
            assert.equals('lifeBonds,lifeChildren,lifeStory,lifeGossip', unionHeldBackRoots(lifeBondsHeldBackRoots(), lifeStoryHeldBackRoots()).join(','));
        } finally { setLifeStorySyncEnabled(null); }
        setLifeBondsEnabled(true);
        try {
            assert.equals(0, lifeBondsHeldBackRoots().length);
            assert.equals('lifeStory,lifeGossip', unionHeldBackRoots(lifeBondsHeldBackRoots(), lifeStoryHeldBackRoots()).join(','));
        } finally { setLifeBondsEnabled(null); }
    });

    suite.test('旗標關閉時本機照常存讀（GameSession 存讀不受旗標影響）', async () => {
        setLifeStorySyncEnabled(false);
        try {
            const adapter = new MemoryStorageAdapter();
            const s = new GameSession(61);
            s.setSaveService(new PlayerSaveService(adapter));
            s.startNewGame(61);
            s.recordLifeStory(bigEv('local1', 2));
            await s.save();
            const r = new GameSession(62);
            r.setSaveService(new PlayerSaveService(adapter));
            assert.isTrue(await r.load());
            assert.equals(1, r.lifeStory.big.length);
        } finally { setLifeStorySyncEnabled(null); }
    });

    suite.test('伺服器白名單驗證通過（整份與 patch）；型別錯誤被擋', () => {
        assert.isTrue(validateSyncFullSaveKeys({ lifeStory: {}, lifeGossip: {} }) === null);
        assert.isTrue(validateSyncPatchValues([
            { op: 'replace', path: '/lifeStory', value: { pairs: {}, big: [] } },
            { op: 'replace', path: '/lifeGossip', value: { seen: {}, claimed: [] } },
        ]) === null);
        assert.isTrue(validateSyncPatchValues([{ op: 'replace', path: '/lifeStory', value: [] }]) !== null);
        assert.isTrue(validateSyncPatchValues([{ op: 'replace', path: '/lifeGossip', value: 'x' }]) !== null);
        assert.isTrue(NEW_SAVE_ROOTS.indexOf('lifeStory') >= 0 && NEW_SAVE_ROOTS.indexOf('lifeGossip') >= 0);
    });

    suite.test('舊檔沒有回覆標記＝沒回過', async () => {
        const { adapter } = await withLetters([pairEv('g_a', 'g_b', 1), bigEv('o1', 2)]);
        const letters = lettersOf(await reload(adapter));
        assert.isTrue(letters.length > 0);
        assert.isTrue(letters.every((b) => !!b.ref && b.replied === null));
    });

    suite.test('送錢：扣款與標記同一份存檔；重載後同一封（兩邊串、pairs 與 big 副本）都不能再送', async () => {
        const { s, adapter } = await withLetters([bigEv('g1', 2)]);
        const memory = new LifeLetterReplies();
        const first = lettersOf(s).find((b) => b.speakerId === 'g_a')!;
        const snapshots: any[] = [];
        let silver = 100;
        const purse = { balance: () => silver, spend: (_c: string, n: number) => { if (silver < n) return false; silver -= n; return true; } };
        const spy = {
            get economySlice() { return s.economySlice; },
            replyLifeLetter: s.replyLifeLetter.bind(s),
            commitEconomySlice: s.commitEconomySlice.bind(s),
            save: async () => { snapshots.push(await s.save()); },
        };
        assert.isTrue((await replyToLetter(spy, first, 'gift', memory, purse)).ok);
        assert.equals(1, snapshots.length);
        assert.equals(100, snapshots[0].economy.treasury.gold);
        assert.equals(100 - LETTER_GIFT_SILVER, silver);
        assert.equals('gift', snapshots[0].lifeStory.big[0].ra);
        assert.equals('gift', snapshots[0].lifeStory.pairs['g_a|g_b'][0].ra);
        const r = await reload(adapter);
        const same = lettersOf(r).filter((b) => b.speakerId === 'g_a');
        assert.equals(2, same.length);
        assert.isTrue(same.every((b) => letterReplyOf(b, new LifeLetterReplies()) === 'gift'));
        for (const b of same) assert.isTrue((await replyToLetter(r, b, 'gift', new LifeLetterReplies(), purse)).ok === false);
        // 畫面拿舊泡泡再按一次也不扣
        assert.isTrue((await replyToLetter(r, first, 'gift', new LifeLetterReplies(), purse)).ok === false);
        assert.equals(100, r.economySlice!.treasury.gold);
        assert.equals(LETTER_GIFT_PERSONAL, r.economySlice!.personalGold['g_a']);
        assert.isTrue(lettersOf(r).filter((b) => b.speakerId === 'g_b').every((b) => b.replied === null));
        // pairs 被新事件擠掉後，big 副本仍記得
        [3, 4, 5].forEach((season) => r.recordLifeStory(pairEv('g_a', 'g_b', season)));
        assert.isTrue(lettersOf(r).some((b) => b.ref!.season === 2 && b.speakerId === 'g_a' && b.replied === 'gift'));
    });

    suite.test('知道了、叫他回來也記進存檔；銀兩不足不記', async () => {
        // 要雙方都有台詞，用真的規則 id
        const { s, adapter } = await withLetters([{ ...pairEv('g_a', 'g_b', 1), extra: { ruleId: rules.rules[0].id } }]);
        const of = (g: GameSession, id: string): LifeChatBubble => lettersOf(g).find((b) => b.speakerId === id)!;
        const purse = { balance: () => 0, spend: () => false };
        assert.isTrue((await replyToLetter(s, of(s, 'g_a'), 'ack', new LifeLetterReplies(), purse)).ok);
        assert.isTrue((await replyToLetter(s, of(s, 'g_b'), 'gift', new LifeLetterReplies(), purse)).ok === false);
        assert.equals(null, of(s, 'g_b').replied);
        assert.isTrue((await replyToLetter(s, of(s, 'g_b'), 'recall', new LifeLetterReplies(), purse)).ok);
        const r = await reload(adapter);
        assert.equals('ack', of(r, 'g_a').replied);
        assert.equals('recall', of(r, 'g_b').replied);
    });

    suite.test('內容相同的兩件事各自記；回覆標記經整理與同步驗證保留', async () => {
        const { s } = await withLetters([pairEv('g_a', 'g_b', 1), pairEv('g_a', 'g_b', 1)]);
        const mine = (): LifeChatBubble[] => lettersOf(s).filter((b) => b.speakerId === 'g_a' && b.id.indexOf('g_a#') === 0);
        assert.equals(2, mine().length);
        await replyToLetter(s, mine()[0], 'ack', new LifeLetterReplies(), { balance: () => 0, spend: () => false });
        assert.equals('ack', mine()[0].replied);
        assert.equals(null, mine()[1].replied);
        const story = JSON.parse(JSON.stringify(s.lifeStory));
        assert.equals(JSON.stringify(story), JSON.stringify(normalizeLifeStory(story)));
        assert.isTrue(validateSyncPatchValues([{ op: 'replace', path: '/lifeStory', value: story }]) === null);
    });

    suite.test('SAVE_VERSION 沒變（1.3.0）', () => {
        assert.equals('1.3.0', SAVE_VERSION_LATEST);
    });

    return suite;
}
