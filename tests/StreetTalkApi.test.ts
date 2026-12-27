/** 大街台詞接口：動作清單、未成年、逾時用隨包、晚到存起來、firstEver、送出的鍵不含名字 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { normalizeDialogueRules, type DialogueStateSource } from '../assets/scripts/core/dialogue/DialogueContextBuilder';
import { StreetTalkService, streetActionsOf, type StreetRelationFacts, type StreetTalkDeps } from '../assets/scripts/core/dialogue/StreetTalkService';
import { STREET_TALK_LINES_ZH } from '../assets/scripts/core/dialogue/StreetTalkBundledLines';
import { createStreetDialogueStateSource, createStreetEnvironmentSource, createStreetRelationSource } from '../assets/scripts/core/dialogue/StreetTalkGameAdapter';
import { DialogueEventLog } from '../assets/scripts/core/dialogue/DialogueContextBuilder';
import { createGameDialogueStateSource } from '../assets/scripts/core/dialogue/GameDialogueStateSource';
import { NpcDialogueService } from '../assets/scripts/core/services/NpcDialogueService';
import type { FriendshipService } from '../assets/scripts/core/services/FriendshipService';
import type { NpcDialogueRequest, NpcDialogueResponse } from '../assets/scripts/core/services/NpcDialogueService';
import { dialogueCacheKeyOf } from '../assets/scripts/shared/dialogue/DialogueKey';
import rulesRaw from '../assets/resources/data/dialogue-mood-rules.json';

function same(expected: unknown, actual: unknown): void {
    assert.isTrue(Object.is(expected, actual), `expected ${String(expected)}, got ${String(actual)}`);
}

const facts = (over: Partial<StreetRelationFacts> = {}): StreetRelationFacts => ({ friendship: 0, kinship: null, adult: true, ...over });

const SOURCE: DialogueStateSource = {
    personalityOf: () => 'Brave',
    voiceOf: () => ({ gender: 'M', age: 30 }),
    mindMoodOf: () => 'NORMAL',
    friendshipOf: () => 45,
    worldHolders: () => [{ id: 'player', territories: 3 }, { id: 'wei', territories: 4 }],
    playerHolderId: () => 'player',
    recentActionOf: () => null,
};

function setup(over: Partial<StreetTalkDeps> = {}) {
    const sent: NpcDialogueRequest[] = [];
    const replies: Array<(r: Partial<NpcDialogueResponse>) => void> = [];
    let fire: () => void = () => undefined;
    const late: string[] = [];
    const lateFirst: boolean[] = [];
    const service = new StreetTalkService({
        port: {
            requestDialogue: (request) => {
                sent.push(request);
                return new Promise((resolve) => replies.push((r) => resolve({ generalId: request.generalId, text: '今日天色不錯。', evidenceRefs: [], usedKeywords: [], rejectedKeywordKeys: [], fallbackUsed: false, generationMode: 'llm', ...r })));
            },
        },
        source: SOURCE,
        rules: () => normalizeDialogueRules(rulesRaw),
        relationOf: () => facts({ friendship: 45 }),
        remoteEnabled: () => true,
        startTimer: (f) => { fire = f; return () => undefined; },
        onLateLine: (_id, _action, line, firstEver) => { late.push(line); lateFirst.push(firstEver); },
        ...over,
    });
    return { service, sent, replies, late, lateFirst, timeout: () => fire() };
}

export function createStreetTalkApiSuite(): TestSuite {
    const suite = new TestSuite('StreetTalkApi (大街台詞接口 1227b)');
    guardHangs(suite);

    suite.test('動作依關係出現', () => {
        const of = (o: Partial<StreetRelationFacts>) => streetActionsOf(facts(o)).join(',');
        same(of({ friendship: 0 }), 'talk,gift,greet,smile');
        same(of({ friendship: 20 }), 'talk,gift,greet,ask,handshake,smile');
        same(of({ friendship: 40 }), 'talk,gift,greet,hug,highfive,ask,handshake,smile');
        same(of({ friendship: -20, kinship: 'spouse' }), 'apologize,coldGlare,gift');
        same(of({ kinship: 'child', adult: false }), 'talk,gift,greet,patHead,hug,ask,handshake,smile');
    });

    suite.test('未滿 18 不出情愛類', () => {
        assert.isTrue(streetActionsOf(facts({ kinship: 'spouse' })).includes('special'));
        assert.isFalse(streetActionsOf(facts({ kinship: 'spouse', adult: false })).includes('special'));
        const relationOf = createStreetRelationSource({
            familyHost: { service: { members: () => [{ personId: 'kid', kind: 'biological' }, { personId: 'wife', kind: 'spouse' }] } },
            isAdultHousehold: () => true, isAdultGeneral: (id) => id === 'wife',
        }, () => 0);
        same(relationOf('kid').kinship, 'child');
        assert.isFalse(relationOf('kid').adult);
        same(relationOf('wife').kinship, 'spouse');
        same(relationOf('other').kinship, null);
    });

    suite.test('中台預設關：只用隨包、不送請求、firstEver false', async () => {
        const t = setup({ remoteEnabled: undefined });
        const r = await t.service.talk('zhang-fei', 'greet');
        same(r.source, 'bundled');
        assert.isFalse(r.firstEver);
        same(r.bondChange.delta, 0);
        assert.isFalse(r.bondChange.persisted);
        same(r.line, STREET_TALK_LINES_ZH[r.lineKey as string]);
        same(t.sent.length, 0);
    });

    suite.test('做不到的動作 reject', async () => {
        const t = setup();
        let failed = false;
        await t.service.talk('zhang-fei', 'patHead').catch(() => { failed = true; });
        assert.isTrue(failed);
    });

    suite.test('逾時用隨包，晚到的存起來下次用', async () => {
        const t = setup();
        const first = t.service.talk('zhang-fei', 'talk');
        t.timeout();
        const r = await first;
        same(r.source, 'bundled');
        assert.isFalse(r.firstEver);
        t.replies[0]({ firstEver: true });
        await new Promise((resolve) => setTimeout(resolve, 0));
        same(t.late.join(), '今日天色不錯。');
        same(t.lateFirst.join(), 'true');
        const next = await t.service.talk('zhang-fei', 'talk');
        same(next.source, 'cache');
        same(next.line, '今日天色不錯。');
        assert.isFalse(next.firstEver);
        same(t.sent.length, 1);
    });

    suite.test('時限內回來：generated 帶 firstEver；中台快取不算', async () => {
        const t = setup();
        const a = t.service.talk('zhang-fei', 'talk');
        t.replies[0]({ firstEver: true });
        const ra = await a;
        same(ra.source, 'generated');
        assert.isTrue(ra.firstEver);
        const b = t.service.talk('zhang-fei', 'greet');
        t.replies[1]({ firstEver: true, cacheHit: true });
        const rb = await b;
        same(rb.source, 'remoteCache');
        assert.isFalse(rb.firstEver);
    });

    suite.test('未成年不向中台要句子；超過 30 字的句子不用', async () => {
        const minor = setup({ relationOf: () => facts({ adult: false }) });
        same((await minor.service.talk('zhang-fei', 'talk')).source, 'bundled');
        same(minor.sent.length, 0);
        const t = setup();
        const a = t.service.talk('zhang-fei', 'talk');
        t.replies[0]({ text: '長'.repeat(31) });
        same((await a).source, 'bundled');
    });

    suite.test('家臣之子不算自己的孩子', () => {
        const relationOf = createStreetRelationSource({
            familyHost: { service: { members: () => [{ personId: 'r', kind: 'retainerChild' }, { personId: 'a', kind: 'adopted' }] } },
            isAdultHousehold: () => true, isAdultGeneral: () => false,
        }, () => 0);
        same(relationOf('r').kinship, null);
        same(relationOf('a').kinship, 'child');
    });

    suite.test('降級句改用隨包', async () => {
        const t = setup();
        const a = t.service.talk('zhang-fei', 'talk');
        t.replies[0]({ fallbackUsed: true });
        same((await a).source, 'bundled');
    });

    suite.test('送出的鍵只有分類代碼，不含名字與存檔', () => {
        const t = setup();
        void t.service.talk('zhang-fei', 'gift', { giftTaste: 'like', place: '王小明的家' as never, recentTags: ['won_together'] });
        const req = t.sent[0];
        assert.isTrue(req.saveId === undefined && req.memoryContext === undefined);
        const key = dialogueCacheKeyOf(req);
        assert.isTrue(key.includes('"giftTaste":"like"') && key.includes('"scope":"global"'));
        assert.isFalse(key.includes('targetName') || key.includes('王小明'));
    });

    suite.test('隨包底稿與翻譯申請一致', () => {
        const doc = JSON.parse(readFileSync(join(__dirname, '..', 'i18n-requests/street-talk-api-1227b.json'), 'utf8')) as { requests: Array<{ key: string; zhTW: string }> };
        same(JSON.stringify(Object.fromEntries(doc.requests.map((r) => [r.key, r.zhTW]))), JSON.stringify(STREET_TALK_LINES_ZH));
    });

    addStreetTalkAcceptance(suite);
    return suite;
}

// ── 驗收清單 R02～R05 ──

/** 假 port 沒回應時，await 會永遠不結束、node 可能靜默結束：每條測試加 6 秒上限，讓它紅 */
function guardHangs(suite: TestSuite): void {
    const add = suite.test.bind(suite);
    suite.test = (name, fn) => add(name, () => {
        let handle: ReturnType<typeof setTimeout>;
        const limit = new Promise<never>((_resolve, reject) => { handle = setTimeout(() => reject(new Error('測試卡住超過 6 秒')), 6000); });
        return Promise.race([Promise.resolve().then(fn), limit]).finally(() => clearTimeout(handle));
    });
}

type Body = Record<string, unknown> & { interaction: Record<string, unknown> };
interface Wire { url: string; headers: string[]; body: string }

/** 假中台：換掉 XMLHttpRequest，攔下真正送上線的字串 */
async function withFakeXhr(mode: 'ok' | 'down', run: (wire: Wire[]) => Promise<void>): Promise<void> {
    const wire: Wire[] = [];
    const g = globalThis as unknown as { XMLHttpRequest?: unknown };
    const before = g.XMLHttpRequest;
    g.XMLHttpRequest = class {
        status = 0; responseText = ''; timeout = 0;
        onload: () => void = () => undefined;
        onerror: () => void = () => undefined;
        ontimeout: () => void = () => undefined;
        private _url = '';
        private readonly _headers: string[] = [];
        open(_method: string, url: string): void { this._url = url; }
        setRequestHeader(k: string, v: string): void { this._headers.push(`${k}: ${v}`); }
        send(body: string): void {
            wire.push({ url: this._url, headers: this._headers, body });
            void Promise.resolve().then(() => {
                if (mode === 'down') { this.onerror(); return; }
                this.status = 200;
                this.responseText = JSON.stringify({ generalId: 'x', text: '今日天色不錯。', fallbackUsed: false, evidenceRefs: [], usedKeywords: [], rejectedKeywordKeys: [] });
                this.onload();
            });
        }
    };
    try { await run(wire); } finally { g.XMLHttpRequest = before; }
}

function realPort(): NpcDialogueService {
    const port = new NpcDialogueService();
    port.setBaseUrl('http://fake-brain.test');
    return port;
}

interface Variant {
    generalId?: string; action?: 'talk' | 'greet' | 'gift';
    facts?: Partial<StreetRelationFacts>;
    mindMood?: string; voiceAge?: number; locale?: 'zh-TW' | 'ja';
    options?: Parameters<StreetTalkService['talk']>[2];
}

/** 送一次，回傳實際送出的內容與快取鍵 */
async function sendOnce(v: Variant): Promise<{ body: Body; key: string }> {
    let out: { body: Body; key: string } | undefined;
    await withFakeXhr('ok', async (wire) => {
        const port = realPort();
        let key = '';
        const t = setup({
            port: { requestDialogue: (req) => { key = dialogueCacheKeyOf(req); return port.requestDialogue(req); } },
            source: { ...SOURCE, mindMoodOf: () => v.mindMood ?? 'NORMAL', voiceOf: () => ({ gender: 'M', age: v.voiceAge ?? 30 }) },
            relationOf: () => facts({ friendship: 45, ...v.facts }),
            locale: () => v.locale ?? 'zh-TW',
        });
        await t.service.talk(v.generalId ?? 'zhang-fei', v.action ?? 'talk', v.options ?? BASE_OPTIONS);
        same(wire.length, 1);
        out = { body: JSON.parse(wire[0].body) as Body, key };
    });
    return out as { body: Body; key: string };
}

const BASE_OPTIONS = { season: 'spring', period: 'morning', place: 'street', recentTags: ['won_together'] } as const;

function flat(body: Body): Record<string, string> {
    const { interaction, ...top } = body;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(top)) out[k] = JSON.stringify(v);
    for (const [k, v] of Object.entries(interaction)) out[`interaction.${k}`] = JSON.stringify(v);
    return out;
}

function addStreetTalkAcceptance(suite: TestSuite): void {
    // [類別, 基準, 只改這一類, 送出內容裡一定要跟著變的欄位]
    const CASES: Array<[string, Variant, Variant, string]> = [
        ['說話的人', {}, { generalId: 'guan-yu' }, 'generalId'],
        ['關係', {}, { facts: { kinship: 'sworn' } }, 'interaction.relation'],
        ['心情', {}, { mindMood: 'LOW' }, 'mood'],
        ['動作', {}, { action: 'greet' }, 'interaction.action'],
        ['禮物', { action: 'gift', options: { ...BASE_OPTIONS, giftTaste: 'like' } }, { action: 'gift', options: { ...BASE_OPTIONS, giftTaste: 'dislike' } }, 'interaction.giftTaste'],
        ['最近互動', {}, { options: { ...BASE_OPTIONS, recentTags: ['quarrel_recent'] } }, 'interaction.memoryTags'],
        ['季節', {}, { options: { ...BASE_OPTIONS, season: 'winter' } }, 'interaction.season'],
        ['時段', {}, { options: { ...BASE_OPTIONS, period: 'night' } }, 'interaction.period'],
        ['地點', {}, { options: { ...BASE_OPTIONS, place: 'market' } }, 'interaction.place'],
        ['年齡', {}, { voiceAge: 65 }, 'age'],
        ['語言', {}, { locale: 'ja' }, 'locale'],
    ];
    for (const [name, from, to, field] of CASES) {
        suite.test(`R03 只改「${name}」：快取鍵與實際送出內容都變`, async () => {
            const a = await sendOnce(from);
            const b = await sendOnce(to);
            assert.isTrue(a.key !== b.key);
            const fa = flat(a.body);
            const fb = flat(b.body);
            assert.isTrue(fa[field] !== undefined && fb[field] !== undefined && fa[field] !== fb[field]);
        });
    }

    suite.test('R03 九類欄位全部在送出內容裡；沒給地點時段也有值', async () => {
        const sent = flat((await sendOnce({ action: 'gift', options: BASE_OPTIONS })).body);
        for (const f of ['generalId', 'interaction.relation', 'mood', 'interaction.action', 'interaction.giftTaste', 'interaction.memoryTags',
            'interaction.season', 'interaction.period', 'interaction.place', 'age', 'interaction.ageBand', 'locale']) assert.isTrue(sent[f] !== undefined);
        const env = createStreetEnvironmentSource({ gameTime: { currentSeason: 3 } }, () => 18)();
        same(`${env.season},${env.period}`, 'autumn,evening');
        const t = setup({ environment: () => env });
        void t.service.talk('zhang-fei', 'talk');
        const i = t.sent[0].interaction as Record<string, unknown>;
        same(`${i.season},${i.period},${i.place}`, 'autumn,evening,street');
    });

    suite.test('R04 手機快取→中台快取→現場產生：第二次送出 0 次；關掉中台仍讀手機快取', async () => {
        let on = true;
        const t = setup({ remoteEnabled: () => on });
        const a = t.service.talk('zhang-fei', 'talk');
        t.replies[0]({ cacheHit: true, firstEver: true });
        const ra = await a;
        same(ra.source, 'remoteCache');
        assert.isFalse(ra.firstEver);
        const b = await t.service.talk('zhang-fei', 'talk');
        same(b.source, 'cache');
        same(t.sent.length, 1);
        on = false;
        same((await t.service.talk('zhang-fei', 'talk')).source, 'cache');
        same((await t.service.talk('zhang-fei', 'greet')).source, 'bundled');
        same(t.sent.length, 1);
    });

    suite.test('R04 中台斷線：仍有隨包台詞、不給徽章', async () => {
        await withFakeXhr('down', async (wire) => {
            const t = setup({ port: realPort() });
            for (let n = 0; n < 2; n++) {
                const r = await t.service.talk('zhang-fei', 'talk');
                same(r.source, 'bundled');
                assert.isTrue(r.line.length > 0);
                assert.isFalse(r.firstEver);
            }
            same(wire.length, 1);
        });
    });

    suite.test('R04 逾時毫秒鎖 1200', async () => {
        const waits: number[] = [];
        const t = setup({ startTimer: (fire, ms) => { waits.push(ms); void Promise.resolve().then(fire); return () => undefined; } });
        same((await t.service.talk('zhang-fei', 'talk')).source, 'bundled');
        same(waits.join(), '1200');
    });

    suite.test('R04 超過 30 字的回句：同參數第二次送出 0 次（時限內與晚到都算）', async () => {
        const t = setup();
        const a = t.service.talk('zhang-fei', 'talk');
        t.replies[0]({ text: '長'.repeat(31) });
        same((await a).source, 'bundled');
        const b = t.service.talk('zhang-fei', 'talk');
        same(t.sent.length, 1);
        same((await b).source, 'bundled');
        const late = t.service.talk('zhang-fei', 'greet');
        t.timeout();
        await late;
        t.replies[1]({ text: '長'.repeat(31) });
        await new Promise((resolve) => setTimeout(resolve, 0));
        const again = t.service.talk('zhang-fei', 'greet');
        same(t.sent.length, 2);
        same((await again).source, 'bundled');
    });

    suite.test('徽章：逾時後才到的中台快取句（cacheHit＋firstEver）→ false', async () => {
        const t = setup();
        const a = t.service.talk('zhang-fei', 'talk');
        t.timeout();
        await a;
        t.replies[0]({ cacheHit: true, firstEver: true });
        await new Promise((resolve) => setTimeout(resolve, 0));
        same(t.late.length, 1);
        same(t.lateFirst.join(), 'false');
    });

    suite.test('R03 夫妻／子女／結拜兩兩得不同鍵與不同送出內容', async () => {
        const kinds = ['spouse', 'child', 'sworn'] as const;
        const sent = [];
        for (const kinship of kinds) sent.push(await sendOnce({ facts: { kinship } }));
        for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) {
            assert.isTrue(sent[i].key !== sent[j].key);
            assert.isTrue(sent[i].body.interaction.kinship !== sent[j].body.interaction.kinship);
        }
    });

    suite.test('不在名冊的訪客用 generals 原型，仍向中台要句子', async () => {
        const session = {
            roster: [], rivals: { nations: [{ id: 'wei', territories: 4 }] }, territories: [{}],
            gameTime: { totalSeasonsElapsed: 1 }, mindMoodOf: () => undefined,
            adultTemplateOf: (id: string) => (id === 'cao-cao' ? { id, gender: '男', age: 40 } : undefined),
        };
        const friendship = () => ({ get: () => 45, getPair: () => 0 }) as unknown as FriendshipService;
        const t = setup({ source: createStreetDialogueStateSource(session, friendship, new DialogueEventLog()) });
        const a = t.service.talk('cao-cao', 'talk');
        same(t.sent.length, 1);
        t.replies[0]({});
        same((await a).source, 'generated');
        same((await t.service.talk('nobody', 'talk')).source, 'bundled');
        same(t.sent.length, 1);
    });

    suite.test('R02 未滿 18 送禮沒說送什麼就拒絕', async () => {
        const t = setup({ relationOf: () => facts({ adult: false }) });
        for (const options of [{}, { gift: {} }]) {
            let rejected = false;
            await t.service.talk('kid', 'gift', options).catch(() => { rejected = true; });
            assert.isTrue(rejected);
        }
        same((await t.service.talk('kid', 'gift', { gift: { tag: null } })).source, 'bundled');
        assert.isTrue(setup().service.canGift('zhang-fei', {}));
    });

    suite.test('R04 中台沒回：真計時器 1.2 秒後出隨包台詞', async () => {
        const t = setup({ startTimer: undefined });
        const started = Date.now();
        const r = await t.service.talk('zhang-fei', 'talk');
        const took = Date.now() - started;
        same(r.source, 'bundled');
        assert.isFalse(r.firstEver);
        assert.isTrue(took >= 1150 && took < 2500);
    });

    suite.test('R05 送出的完整內容沒有玩家名字或帳號', async () => {
        const secrets = ['ZzPlayerName', '假玩家阿明', 'acct-998877', 'zz@example.test', 'save-slot-4321'];
        const session = {
            playerName: secrets[0], lordName: secrets[1], accountId: secrets[2], email: secrets[3], saveId: secrets[4],
            roster: [{ id: 'zhang-fei', gender: 'M', age: 30, ownerName: secrets[0], accountId: secrets[2] }],
            rivals: { nations: [{ id: secrets[1], territories: 4 }] },
            territories: [{ owner: secrets[0] }],
            gameTime: { totalSeasonsElapsed: 1, currentSeason: 1 },
            familyHost: { service: { members: () => [{ personId: 'zhang-fei', kind: 'spouse', name: secrets[1] }] } },
            mindMoodOf: () => 'NORMAL',
            isAdultHousehold: () => true, isAdultGeneral: () => true,
        };
        const friendship = () => ({ get: () => 45, getPair: () => 0 }) as unknown as FriendshipService;
        await withFakeXhr('ok', async (wire) => {
            for (const s of secrets) {
                // 每個假值用新的服務（不被快取擋住）
                const make = () => setup({
                    port: realPort(),
                    source: createStreetDialogueStateSource({ ...session, adultTemplateOf: () => undefined }, friendship, new DialogueEventLog()),
                    relationOf: createStreetRelationSource(session, () => 45),
                    environment: createStreetEnvironmentSource(session),
                }).service;
                const extra = { playerName: s, accountId: s, saveId: s, name: s, targetName: s, memoryContext: { saveId: s }, interactionTags: { name: s } };
                // 合法 gift 夾帶多餘欄位
                await make().talk('zhang-fei', 'gift', { ...extra, gift: { tag: 'tag_toy', romantic: false, ...extra } } as never);
                // 每個欄位本身就是假值
                await make().talk('zhang-fei', 'gift', { ...extra, place: s, season: s, period: s, giftTaste: s, recentTags: [s, 'won_together'], gift: { tag: s, romantic: s, ...extra } } as never);
            }
            same(wire.length, secrets.length * 2);
            const all = JSON.stringify(wire);
            for (const s of secrets) assert.isFalse(all.includes(s));
        });
    });

    const LOCKED: Array<[string, Partial<StreetRelationFacts>, string, string]> = [
        ['陌生', { friendship: 0 }, 'talk,gift,greet,smile', 'talk,gift,greet,smile'],
        ['相識', { friendship: 20 }, 'talk,gift,greet,ask,handshake,smile', 'talk,gift,greet,ask,handshake,smile'],
        ['好友', { friendship: 40 }, 'talk,gift,greet,hug,highfive,ask,handshake,smile', 'talk,gift,greet,hug,highfive,ask,handshake,smile'],
        ['家人', { friendship: 40, kinship: 'spouse' }, 'talk,gift,greet,special,hug,highfive,ask,handshake,smile', 'talk,gift,greet,hug,highfive,ask,handshake,smile'],
        ['交惡', { friendship: -20 }, 'apologize,coldGlare,gift', 'apologize,coldGlare,gift'],
    ];
    for (const [name, over, adult, minor] of LOCKED) {
        suite.test(`R02 ${name}：動作清單（成年／未滿 18）與送禮過濾`, async () => {
            same(streetActionsOf(facts(over)).join(), adult);
            same(streetActionsOf(facts({ ...over, adult: false })).join(), minor);
            const t = setup({ relationOf: () => facts({ ...over, adult: false }) });
            for (const gift of [{ tag: 'tag_wine' as const }, { romantic: true }]) {
                assert.isFalse(t.service.canGift('kid', gift));
                let rejected = false;
                await t.service.talk('kid', 'gift', { gift }).catch(() => { rejected = true; });
                assert.isTrue(rejected);
            }
            assert.isTrue(t.service.canGift('kid', { tag: 'tag_toy' }));
            same((await t.service.talk('kid', 'gift', { gift: { tag: 'tag_toy' } })).source, 'bundled');
            same(t.sent.length, 0);
            assert.isTrue(setup().service.canGift('zhang-fei', { tag: 'tag_wine' }));
        });
    }

    suite.test('隨包台詞：每個動作至少 3 句、30 字內', () => {
        const groups = ['talk', 'greet', 'smile', 'handshake', 'ask', 'highfive', 'hug', 'special', 'pathead', 'apologize', 'coldglare', 'gift_like', 'gift_normal', 'gift_dislike'];
        for (const g of groups) assert.isTrue(Object.keys(STREET_TALK_LINES_ZH).filter((k) => k.startsWith(`life.street_talk.line.${g}.`)).length >= 3);
        for (const line of Object.values(STREET_TALK_LINES_ZH)) assert.isTrue([...line].length <= 30);
    });
}
