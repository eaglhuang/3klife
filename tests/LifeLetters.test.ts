/**
 * LifeLetters 測試 — 武將寫信給主公的純邏輯：來信封數、離線事件、選信規則。
 */
import { assert, TestSuite } from './TestRunner';
import type { LifeHappening } from '../assets/scripts/core/life/LifeHappening';
import {
    letterCountFor,
    makeAwayHappenings,
    planLetters,
    type LifeLetterPair,
    type LifeLetterTemplate,
    type PlanLettersInput,
} from '../assets/scripts/core/life/LifeLetters';

const HOUR = 3600000;

const hp = (over: Partial<LifeHappening> = {}): LifeHappening => ({
    id: 'h1', kind: 'brawl', weight: 'big', actorId: 'zhang-fei', targetId: 'zhao-yun', outcome: 'fail',
    sceneId: 'street', season: 5, slotSeq: 2, atSec: 10, causeId: null, reason: 'relation.rival',
    effects: {}, extra: {}, ...over,
});

const tpl = (over: Partial<LifeLetterTemplate> & { id: string }): LifeLetterTemplate => ({
    kind: 'brawl', side: 'actor', bodyKey: `letter.${over.id}`, ...over,
});

/** 一對武將的雙方通用樣板 */
const bothSides = (kind: LifeLetterTemplate['kind'] = 'brawl'): LifeLetterTemplate[] => [
    tpl({ id: 'gen.actor', kind, side: 'actor' }),
    tpl({ id: 'gen.target', kind, side: 'target' }),
];

const noPersona = (): string | undefined => undefined;

const plan = (over: Partial<PlanLettersInput> = {}) => planLetters({
    happenings: [], templates: [], count: 3, personaOf: noPersona, excludePairs: [], recentTemplateIds: [],
    seed: 'seed-a', ...over,
});

const pairs: LifeLetterPair[] = [
    { a: 'liu-bei', b: 'guan-yu', relation: 'sworn' },
    { a: 'zhang-fei', b: 'lu-bu', relation: 'rival' },
];
const cast = ['liu-bei', 'guan-yu', 'zhang-fei', 'lu-bu'];

const away = (over: Partial<Parameters<typeof makeAwayHappenings>[0]> = {}) => makeAwayHappenings({
    leftAtMs: 0, returnedAtMs: 12 * HOUR, season: 5, slotSeq: 2, pairs, cast, seed: 'seed-a', ...over,
});

export function createLifeLettersSuite(): TestSuite {
    const suite = new TestSuite('LifeLetters (武將寫信給主公)');

    // ---- 來信封數 ----

    suite.test('封數門檻：未滿 4 小時為 0，之後逐級增加，48 小時以上為 5', () => {
        assert.equals(0, letterCountFor(0));
        assert.equals(0, letterCountFor(4 * HOUR - 1));
        assert.equals(1, letterCountFor(4 * HOUR));
        assert.equals(1, letterCountFor(8 * HOUR - 1));
        assert.equals(2, letterCountFor(8 * HOUR));
        assert.equals(3, letterCountFor(12 * HOUR));
        assert.equals(4, letterCountFor(24 * HOUR));
        assert.equals(5, letterCountFor(48 * HOUR));
        assert.equals(5, letterCountFor(200 * HOUR));
    });

    suite.test('封數：負數、NaN、Infinity 都是 0', () => {
        assert.equals(0, letterCountFor(-1));
        assert.equals(0, letterCountFor(-48 * HOUR));
        assert.equals(0, letterCountFor(Number.NaN));
        assert.equals(0, letterCountFor(Number.POSITIVE_INFINITY));
    });

    // ---- 離線事件 ----

    suite.test('離線事件：未滿 4 小時或無可用武將對時回傳空陣列', () => {
        assert.lengthEquals(0, away({ returnedAtMs: 3 * HOUR }));
        assert.lengthEquals(0, away({ pairs: [] }));
        assert.lengthEquals(0, away({ cast: [] }));
        assert.lengthEquals(0, away({ leftAtMs: 12 * HOUR, returnedAtMs: 0 }));
    });

    suite.test('離線事件：數量等於封數，id 唯一且以 away 開頭，舊到新排列', () => {
        const events = away();
        assert.lengthEquals(3, events);
        assert.equals(3, new Set(events.map((e) => e.id)).size);
        events.forEach((e) => assert.isTrue(e.id.startsWith('away')));
        for (let i = 1; i < events.length; i++) {
            assert.isTrue(events[i - 1].atSec < events[i].atSec);
        }
    });

    suite.test('離線事件：只產生武將之間的事，不含主公行為，且 effects 為空', () => {
        const forbidden = ['treat', 'splurge', 'scammed', 'lord_step_in'];
        const many = away({ returnedAtMs: 48 * HOUR, seed: 'many' });
        assert.lengthEquals(5, many);
        many.forEach((e) => {
            assert.isTrue(e.targetId !== null);
            assert.isTrue(e.actorId !== e.targetId);
            assert.isFalse(forbidden.includes(e.kind));
            assert.equals(0, Object.keys(e.effects).length);
            assert.equals(0, Object.keys(e.extra).length);
        });
    });

    suite.test('離線事件：同樣輸入結果完全相同', () => {
        assert.equals(JSON.stringify(away()), JSON.stringify(away()));
        assert.isFalse(JSON.stringify(away()) === JSON.stringify(away({ seed: 'other' })));
    });

    // ---- 選信 ----

    suite.test('空輸入：沒有事件、沒有樣板、封數為 0 都回傳空陣列', () => {
        assert.lengthEquals(0, plan());
        assert.lengthEquals(0, plan({ happenings: [hp()] }));
        assert.lengthEquals(0, plan({ happenings: [hp()], templates: bothSides(), count: 0 }));
        assert.lengthEquals(0, plan({ happenings: [hp()], templates: bothSides(), count: Number.NaN }));
    });

    suite.test('資料不足時有幾封給幾封，不丟例外', () => {
        const out = plan({ happenings: [hp()], templates: bothSides(), count: 5 });
        assert.lengthEquals(2, out);
        assert.doesNotThrow(() => plan({ happenings: [hp()], templates: [tpl({ id: 'only.actor' })], count: 3 }));
    });

    suite.test('每人最多一封', () => {
        const events = [
            hp({ id: 'h1', kind: 'brawl', season: 5, slotSeq: 1 }),
            hp({ id: 'h2', kind: 'quarrel', season: 5, slotSeq: 2 }),
            hp({ id: 'h3', kind: 'spar', season: 5, slotSeq: 3, actorId: 'zhang-fei', targetId: 'lu-bu' }),
        ];
        const templates = [
            tpl({ id: 'x1', kind: ['brawl', 'quarrel', 'spar'], side: 'actor' }),
            tpl({ id: 'x2', kind: ['brawl', 'quarrel', 'spar'], side: 'target' }),
        ];
        const out = plan({ happenings: events, templates, count: 5 });
        const senders = out.map((l) => l.senderId);
        assert.equals(senders.length, new Set(senders).size);
    });

    suite.test('真實事件優先於離線事件', () => {
        const real = hp({ id: 'h1', actorId: 'liu-bei', targetId: null, kind: 'drunk' });
        const offline = hp({ id: 'away1', actorId: 'zhang-fei', targetId: 'lu-bu', kind: 'brawl' });
        const templates = [tpl({ id: 'self', kind: ['drunk', 'brawl'], side: 'actor' })];
        const out = plan({ happenings: [offline, real], templates, count: 1 });
        assert.lengthEquals(1, out);
        assert.equals('liu-bei', out[0].senderId);
    });

    suite.test('excludePairs：晨報已用的一對不選，不分順序', () => {
        const events = [hp({ actorId: 'zhang-fei', targetId: 'zhao-yun' })];
        const out1 = plan({ happenings: events, templates: bothSides(), count: 3, excludePairs: [{ a: 'zhao-yun', b: 'zhang-fei' }] });
        assert.lengthEquals(0, out1);
        const out2 = plan({ happenings: events, templates: bothSides(), count: 3, excludePairs: [{ a: 'zhang-fei', b: 'zhao-yun' }] });
        assert.lengthEquals(0, out2);
    });

    suite.test('recentTemplateIds：最近用過的樣板不選', () => {
        const templates = [tpl({ id: 'old', side: 'actor' })];
        assert.lengthEquals(0, plan({ happenings: [hp()], templates, count: 3, recentTemplateIds: ['old'] }));
        const fresh = [tpl({ id: 'old', side: 'actor' }), tpl({ id: 'new', side: 'actor' })];
        const out = plan({ happenings: [hp()], templates: fresh, count: 1, recentTemplateIds: ['old'] });
        assert.equals('new', out[0].templateId);
    });

    suite.test('count>=3 且資料許可：至少一件兩人事件雙方各寫一封，且相鄰', () => {
        const events = [hp({ id: 'h1', actorId: 'zhang-fei', targetId: 'zhao-yun', kind: 'brawl' })];
        const out = plan({ happenings: events, templates: bothSides(), count: 3 });
        assert.lengthEquals(2, out);
        assert.equals(out[0].happeningKey, out[1].happeningKey);
        assert.equals(new Set(out.map((l) => l.senderId)).size, 2);
        assert.isTrue(out.some((l) => l.senderId === 'zhang-fei'));
        assert.isTrue(out.some((l) => l.senderId === 'zhao-yun'));
    });

    suite.test('雙方樣板不齊時不強求成對，仍不丟例外', () => {
        const out = plan({ happenings: [hp()], templates: [tpl({ id: 'only.actor', side: 'actor' })], count: 3 });
        assert.lengthEquals(1, out);
        assert.equals('zhang-fei', out[0].senderId);
    });

    suite.test('個人專屬樣板優先於性格通用樣板', () => {
        const templates = [
            tpl({ id: 'persona.brave', side: 'actor', persona: '勇猛' }),
            tpl({ id: 'personal.zf', side: 'actor', senderId: 'zhang-fei' }),
        ];
        const personaOf = (id: string) => (id === 'zhang-fei' ? '勇猛' : undefined);
        const out = plan({ happenings: [hp()], templates, count: 1, personaOf });
        assert.equals('personal.zf', out[0].templateId);
    });

    suite.test('個人專屬樣板只給本人用', () => {
        const templates = [tpl({ id: 'personal.liu', side: 'actor', senderId: 'liu-bei' })];
        assert.lengthEquals(0, plan({ happenings: [hp()], templates, count: 1 }));
    });

    suite.test('性格樣板：寄信人性格不同不選', () => {
        const templates = [tpl({ id: 'wise', side: 'actor', persona: '智謀' })];
        const personaOf = () => '勇猛';
        assert.lengthEquals(0, plan({ happenings: [hp()], templates, count: 1, personaOf }));
    });

    suite.test('條件越多的樣板越優先（extraMatch 與 outcome 都算）', () => {
        const templates = [
            tpl({ id: 'plain', side: 'actor' }),
            tpl({ id: 'flower', side: 'actor', extraMatch: { spendKind: 'flower' } }),
            tpl({ id: 'flower.fail', side: 'actor', outcome: 'fail', extraMatch: { spendKind: 'flower' } }),
        ];
        const withExtra = hp({ extra: { spendKind: 'flower' } });
        const out = plan({ happenings: [withExtra], templates, count: 1 });
        assert.equals('flower.fail', out[0].templateId);
        const noExtra = plan({ happenings: [hp()], templates, count: 1 });
        assert.equals('plain', noExtra[0].templateId);
    });

    suite.test('extraMatch：每一項都要相等，不符合就不選，不丟例外', () => {
        const templates = [tpl({ id: 'flower', kind: 'splurge', side: 'actor', extraMatch: { spendKind: 'flower', n: 2 } })];
        const partial = hp({ kind: 'splurge', extra: { spendKind: 'flower', n: 1 } });
        assert.lengthEquals(0, plan({ happenings: [partial], templates, count: 1 }));
        const missing = hp({ kind: 'splurge', extra: { spendKind: 'flower' } });
        assert.lengthEquals(0, plan({ happenings: [missing], templates, count: 1 }));
        const full = hp({ kind: 'splurge', extra: { spendKind: 'flower', n: 2 } });
        assert.lengthEquals(1, plan({ happenings: [full], templates, count: 1 }));
    });

    suite.test('沒有對應樣板的種類直接跳過，不寫死種類清單', () => {
        const events = [hp({ kind: 'treat' as LifeHappening['kind'] }), hp({ id: 'h2', kind: 'brawl' })];
        const out = plan({ happenings: events, templates: [tpl({ id: 'b', kind: 'brawl', side: 'actor' })], count: 2 });
        assert.lengthEquals(1, out);
        assert.equals('brawl', out[0].args.kind);
    });

    suite.test('kind 可以是多個種類；單一樣板也能對到', () => {
        const templates = [tpl({ id: 'multi', kind: ['brawl', 'quarrel'], side: 'actor' })];
        assert.equals('multi', plan({ happenings: [hp({ kind: 'quarrel' })], templates, count: 1 })[0].templateId);
    });

    suite.test('自己的事（targetId 為 null）只用 actor 樣板，不產生 target 的信', () => {
        const self = hp({ kind: 'drunk', targetId: null });
        assert.lengthEquals(0, plan({ happenings: [self], templates: [tpl({ id: 't', kind: 'drunk', side: 'target' })], count: 2 }));
        const out = plan({ happenings: [self], templates: [tpl({ id: 'a', kind: 'drunk', side: 'actor' })], count: 2 });
        assert.lengthEquals(1, out);
        assert.isTrue(out[0].targetId === null);
    });

    suite.test('信的 id 與對象：由 happeningKey 加寄信人組成，對象是另一方', () => {
        const out = plan({ happenings: [hp()], templates: bothSides(), count: 3 });
        const ids = out.map((l) => l.id);
        assert.equals(ids.length, new Set(ids).size);
        const actorLetter = out.find((l) => l.senderId === 'zhang-fei')!;
        assert.equals('zhao-yun', actorLetter.targetId);
        assert.isTrue(actorLetter.id.startsWith(actorLetter.happeningKey));
    });

    suite.test('同樣輸入、同樣種子：結果完全相同，且輸入陣列不被改動', () => {
        const events = [hp(), hp({ id: 'h2', kind: 'quarrel', actorId: 'liu-bei', targetId: 'guan-yu', season: 6 })];
        const templates = [...bothSides('quarrel'), ...bothSides('brawl')];
        const input: PlanLettersInput = { happenings: events, templates, count: 4, personaOf: noPersona, excludePairs: [], recentTemplateIds: [], seed: 'same' };
        const before = JSON.stringify(input);
        const a = planLetters(input);
        const b = planLetters(input);
        assert.equals(JSON.stringify(a), JSON.stringify(b));
        assert.equals(before, JSON.stringify(input));
    });

    suite.test('事件 id 改變但內容相同：結果相同（不用 id 當種子）', () => {
        const mk = (id: string) => plan({
            happenings: [hp({ id, kind: 'brawl' }), hp({ id: id + 'x', kind: 'quarrel', actorId: 'liu-bei', targetId: 'guan-yu', season: 7 })],
            templates: [...bothSides('brawl'), ...bothSides('quarrel')],
            count: 4,
            seed: 'stable',
        });
        assert.equals(JSON.stringify(mk('h1')), JSON.stringify(mk('h99')));
    });

    suite.test('離線事件也能被選信，結果同樣確定', () => {
        const events = away({ returnedAtMs: 24 * HOUR, seed: 'away-plan' });
        const templates = [...bothSides('spar'), ...bothSides('brawl'), ...bothSides('quarrel'), ...bothSides('chat')];
        const input = { happenings: events, templates, count: 4, personaOf: noPersona, excludePairs: [], recentTemplateIds: [], seed: 'away-plan' };
        const a = planLetters(input);
        assert.isTrue(a.length > 0);
        assert.equals(JSON.stringify(a), JSON.stringify(planLetters(input)));
    });

    return suite;
}
