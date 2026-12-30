/**
 * PROG-2-11674：Worker 台詞閘道（JWT、玩家每日配額、全域每日預算）與全球台詞庫（D1 索引＋KV 句子）。
 * 規格：SRV-04（doc_spec_1612）第 3～6、9 章；SRV-06（doc_spec_1614）第 5.9、6 章；SRV-10（doc_spec_1618）第 6 章。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { DialogueLookupKey, DialogueLookupResponse, TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { dialogueCacheKeyHash } from '../../assets/scripts/shared/dialogue/DialogueKey';
import { route } from '../src/worker';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { DEFAULT_DIALOGUE_POLICY, dialogueLinesKvKey, verifyLookupKeys, type DialoguePolicy, type NpcBrainClient } from '../src/dialogue/DialogueGateway';
import { FakeClock, deps, post, uniq } from './helpers';

function key(generalId: string, scene: string, vars: Record<string, string | number> = {}): DialogueLookupKey {
    return { generalId, scene, vars, keyHash: dialogueCacheKeyHash({ generalId, scene, ...vars }) };
}

class FakeBrain implements NpcBrainClient {
    calls: string[] = [];
    fail = false;
    async generate(keyHash: string): Promise<string[]> {
        this.calls.push(keyHash);
        if (this.fail) throw new Error('render down');
        return ['甲', '乙', '丙'];
    }
}

describe('台詞生成預設上限（總PM 2026-12-15 裁定，PROG-2-12345）', () => {
    it('全域每日 500 次、每人每日 30 次', () => {
        expect(DEFAULT_DIALOGUE_POLICY.globalDaily).toBe(500);
        expect(DEFAULT_DIALOGUE_POLICY.playerDaily).toBe(30);
    });
});

describe('verifyLookupKeys（純函式）', () => {
    it('伺服器重算 keyHash：一致才通過', () => {
        const k = key('guanyu', 'avatar_tap', { mood: 'calm', relationBucket: 2 });
        expect(verifyLookupKeys([k])).toMatchObject({ ok: true });
        expect(verifyLookupKeys([{ ...k, keyHash: 'f'.repeat(64) }])).toMatchObject({ ok: false, code: 'E773' });
    });

    it('vars 出現鍵定義以外的欄位，或帶個人內容（存檔、記憶）回 E773', () => {
        const odd = { generalId: 'g', scene: 's', vars: { freeText: '哈囉' }, keyHash: 'x' };
        expect(verifyLookupKeys([odd])).toMatchObject({ ok: false, code: 'E773' });
        const personal = key('g', 's', { saveId: 'save-1' });
        expect(verifyLookupKeys([personal])).toMatchObject({ ok: false, code: 'E773' });
    });

    it('超過 20 個鍵或格式錯誤回 E001', () => {
        const many = Array.from({ length: 21 }, (_, i) => key(`g${i}`, 's'));
        expect(verifyLookupKeys(many)).toMatchObject({ ok: false, code: 'E001' });
        expect(verifyLookupKeys('x')).toMatchObject({ ok: false, code: 'E001' });
    });
});

async function login(clock: FakeClock): Promise<TokenPair> {
    const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
    return ((await res.json()) as { result: TokenPair }).result;
}

function stub(pair: TokenPair) {
    return env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pair.playerId));
}

async function rig(pair: TokenPair, clock: FakeClock, brain: FakeBrain, policy: Partial<DialoguePolicy> = {}) {
    await runInDurableObject(stub(pair), async (inst: PlayerAuthority) => {
        inst.clock = clock;
        inst.npcBrain = brain;
        inst.dialoguePolicy = { ...inst.dialoguePolicy, ...policy };
    });
}

async function lookup(clock: FakeClock, pair: TokenPair, keys: DialogueLookupKey[]) {
    clock.advance(1_000);
    const res = await route(post('/api/v1/dialogue/lookup', { v: 1, reqId: uniq('r'), keys }, { authorization: `Bearer ${pair.accessToken}` }), env, deps(clock));
    const body = (await res.json()) as { ok: boolean; errorCode?: string; result: DialogueLookupResponse };
    await runInDurableObject(stub(pair), async (inst: PlayerAuthority) => { await inst.settleDialogueGeneration(); });
    return body;
}

describe('POST /api/v1/dialogue/lookup（PlayerAuthority）', () => {
    it('沒有存取權杖一律拒絕，只帶 Origin 不放行', async () => {
        const res = await route(post('/api/v1/dialogue/lookup', { v: 1, keys: [] }, { origin: 'https://3klife.example' }), env, deps());
        expect(((await res.json()) as { errorCode: string }).errorCode).toBe('E791');
    });

    it('全球庫命中：從 KV 回句子，不呼叫 NPC Brain，命中數可查', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        const brain = new FakeBrain();
        await rig(pair, clock, brain);
        const k = key(uniq('gen'), 'avatar_tap', { mood: 'happy' });
        await env.DB.prepare("INSERT INTO dialogue_index (key_hash, key_json, status, line_count, created_at, updated_at) VALUES (?, '{}', 'public', 2, 0, 0)").bind(k.keyHash).run();
        await env.HOT.put(dialogueLinesKvKey(k.keyHash), JSON.stringify({ lines: ['好', '妙'], ver: 'v1' }));
        const body = await lookup(clock, pair, [k]);
        expect(body.ok).toBe(true);
        expect(body.errorCode).toBeUndefined();
        expect(body.result.hits).toEqual([{ keyHash: k.keyHash, lines: ['好', '妙'], ver: 'v1' }]);
        expect(body.result.misses).toEqual([]);
        expect(brain.calls).toEqual([]);
        const day = new Date(clock.now()).toISOString().slice(0, 10);
        const stats = await env.DB.prepare('SELECT hits FROM dialogue_stats WHERE day = ?').bind(day).first<{ hits: number }>();
        expect(stats!.hits).toBeGreaterThanOrEqual(1);
    });

    it('沒命中：回 E770 並排入生成；生成者下次命中，同一個鍵只生成一次', async () => {
        const clock = new FakeClock();
        const a = await login(clock);
        const b = await login(clock);
        const brain = new FakeBrain();
        await rig(a, clock, brain);
        await rig(b, clock, brain);
        const k = key(uniq('gen'), 'street', { mood: 'sad' });
        const first = await lookup(clock, a, [k]);
        expect(first).toMatchObject({ ok: true, errorCode: 'E770' });
        expect(first.result.misses).toEqual([k.keyHash]);
        expect(brain.calls).toEqual([k.keyHash]);
        const again = await lookup(clock, a, [k]);
        expect(again.result.hits.map(h => h.lines)).toEqual([['甲', '乙', '丙']]);
        // 別的玩家：句子還沒審核公開，只回 miss、不再生成
        const other = await lookup(clock, b, [k]);
        expect(other.result.hits).toEqual([]);
        expect(other.result.misses).toEqual([k.keyHash]);
        expect(brain.calls).toHaveLength(1);
        const row = await env.DB.prepare('SELECT status, owner_player, line_count FROM dialogue_index WHERE key_hash = ?').bind(k.keyHash).first();
        expect(row).toMatchObject({ status: 'private', owner_player: a.playerId, line_count: 3 });
    });

    it('玩家每日配額用完：命中照回，不再生成，回 E771', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        const brain = new FakeBrain();
        await rig(pair, clock, brain, { playerDaily: 1 });
        const g = uniq('gen');
        const body = await lookup(clock, pair, [key(g, 'a'), key(g, 'b')]);
        expect(body.errorCode).toBe('E771');
        expect(body.result.quotaLeft).toBe(0);
        expect(brain.calls).toHaveLength(1);
    });

    it('全域每日預算用完：不呼叫 NPC Brain，回 E772', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        const brain = new FakeBrain();
        await rig(pair, clock, brain, { globalDaily: 0 });
        const body = await lookup(clock, pair, [key(uniq('gen'), 'x')]);
        expect(body.errorCode).toBe('E772');
        expect(brain.calls).toEqual([]);
    });

    it('NPC Brain 失敗：撤掉「生成中」，下次可以再試', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        const brain = new FakeBrain();
        brain.fail = true;
        await rig(pair, clock, brain);
        const k = key(uniq('gen'), 'y');
        await lookup(clock, pair, [k]);
        const row = await env.DB.prepare('SELECT status FROM dialogue_index WHERE key_hash = ?').bind(k.keyHash).first();
        expect(row).toBeNull();
        brain.fail = false;
        await lookup(clock, pair, [k]);
        expect(brain.calls).toHaveLength(2);
    });

    it('keyHash 對不上回 E773', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        await rig(pair, clock, new FakeBrain());
        const body = await lookup(clock, pair, [{ ...key('g', 's'), keyHash: 'bad' }]);
        expect(body).toMatchObject({ ok: false, errorCode: 'E773' });
    });
});
