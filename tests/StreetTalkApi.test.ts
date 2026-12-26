/** 大街台詞接口：動作清單、未成年、逾時用隨包、晚到存起來、firstEver、送出的鍵不含名字 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { normalizeDialogueRules, type DialogueStateSource } from '../assets/scripts/core/dialogue/DialogueContextBuilder';
import { StreetTalkService, streetActionsOf, type StreetRelationFacts, type StreetTalkDeps } from '../assets/scripts/core/dialogue/StreetTalkService';
import { STREET_TALK_LINES_ZH } from '../assets/scripts/core/dialogue/StreetTalkBundledLines';
import { createStreetRelationSource } from '../assets/scripts/core/dialogue/StreetTalkGameAdapter';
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
            isAdultGeneral: (id) => id === 'wife',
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
            isAdultGeneral: () => false,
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
        void t.service.talk('zhang-fei', 'gift', { giftTaste: 'like', place: '王小明的家', recentTags: ['won_together'] });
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

    return suite;
}
