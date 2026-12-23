/**
 * LifeLetters 測試 — 武將寫信給主公的純邏輯：來信封數上限、選信規則。
 * 只用真實事件（LifeHappening），沒有事件就沒有信。
 */
import { assert, TestSuite } from './TestRunner';
import type { LifeHappening } from '../assets/scripts/core/life/LifeHappening';
import {
    letterCountFor,
    planLetters,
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

/** 一種種類的雙方通用樣板 */
const bothSides = (kind: LifeLetterTemplate['kind'] = 'brawl'): LifeLetterTemplate[] => [
    tpl({ id: `gen.actor.${String(kind)}`, kind, side: 'actor' }),
    tpl({ id: `gen.target.${String(kind)}`, kind, side: 'target' }),
];

const noPersona = (): string | undefined => undefined;

const plan = (over: Partial<PlanLettersInput> = {}) => planLetters({
    happenings: [], templates: [], count: 3, personaOf: noPersona, excludePairs: [], recentTemplateIds: [],
    seed: 'seed-a', ...over,
});

export function createLifeLettersSuite(): TestSuite {
    const suite = new TestSuite('LifeLetters (武將寫信給主公)');

    // ---- 來信封數上限 ----

    suite.test('封數上限門檻：未滿 4 小時為 0，之後逐級增加，48 小時以上為 5', () => {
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

    suite.test('封數上限：負數、NaN、Infinity 都是 0', () => {
        assert.equals(0, letterCountFor(-1));
        assert.equals(0, letterCountFor(-48 * HOUR));
        assert.equals(0, letterCountFor(Number.NaN));
        assert.equals(0, letterCountFor(Number.POSITIVE_INFINITY));
    });

    suite.test('上限是上限：離開 48 小時（上限 5）但沒有真實事件，就是 0 封', () => {
        const cap = letterCountFor(48 * HOUR);
        assert.equals(5, cap);
        assert.lengthEquals(0, plan({ happenings: [], templates: bothSides(), count: cap }));
    });

    // ---- 空輸入與不足 ----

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

    // ---- 每人一封、真實優先、排除 ----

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

    suite.test('excludePairs：晨報已用的一對不選，不分順序', () => {
        const events = [hp({ actorId: 'zhang-fei', targetId: 'zhao-yun' })];
        assert.lengthEquals(0, plan({ happenings: events, templates: bothSides(), count: 3, excludePairs: [{ a: 'zhao-yun', b: 'zhang-fei' }] }));
        assert.lengthEquals(0, plan({ happenings: events, templates: bothSides(), count: 3, excludePairs: [{ a: 'zhang-fei', b: 'zhao-yun' }] }));
    });

    suite.test('recentTemplateIds：最近用過的樣板不選', () => {
        const templates = [tpl({ id: 'old', side: 'actor' })];
        assert.lengthEquals(0, plan({ happenings: [hp()], templates, count: 3, recentTemplateIds: ['old'] }));
        const fresh = [tpl({ id: 'old', side: 'actor' }), tpl({ id: 'new', side: 'actor' })];
        const out = plan({ happenings: [hp()], templates: fresh, count: 1, recentTemplateIds: ['old'] });
        assert.equals('new', out[0].templateId);
    });

    suite.test('真實事件：大事優先於小事（同級才洗牌）', () => {
        const small = hp({ id: 'h1', kind: 'chat', weight: 'small', actorId: 'liu-bei', targetId: null, slotSeq: 1 });
        const big = hp({ id: 'h2', kind: 'brawl', weight: 'big', actorId: 'zhang-fei', targetId: null, slotSeq: 2 });
        const templates = [tpl({ id: 'self', kind: ['chat', 'brawl'], side: 'actor' })];
        for (let s = 0; s < 10; s++) {
            const out = plan({ happenings: [small, big], templates, count: 1, seed: `big-${s}` });
            assert.equals('zhang-fei', out[0].senderId);
        }
    });

    // ---- 成對與第二段 ----

    suite.test('count>=3 且資料許可：至少一件兩人事件雙方各寫一封，且相鄰', () => {
        const out = plan({ happenings: [hp({ id: 'h1', actorId: 'zhang-fei', targetId: 'zhao-yun' })], templates: bothSides(), count: 3 });
        assert.lengthEquals(2, out);
        assert.equals(out[0].happeningKey, out[1].happeningKey);
        assert.equals(2, new Set(out.map((l) => l.senderId)).size);
        assert.isTrue(out.some((l) => l.senderId === 'zhang-fei'));
        assert.isTrue(out.some((l) => l.senderId === 'zhao-yun'));
    });

    suite.test('雙方樣板不齊時不強求成對，仍不丟例外', () => {
        const out = plan({ happenings: [hp()], templates: [tpl({ id: 'only.actor', side: 'actor' })], count: 3 });
        assert.lengthEquals(1, out);
        assert.equals('zhang-fei', out[0].senderId);
    });

    suite.test('第二段：每件事先只取一封，名額只有 2 時兩封來自不同事件', () => {
        const a = hp({ id: 'h1', kind: 'brawl', actorId: 'zhang-fei', targetId: 'zhao-yun', slotSeq: 2 });
        const b = hp({ id: 'h2', kind: 'quarrel', actorId: 'liu-bei', targetId: 'guan-yu', slotSeq: 3 });
        const out = plan({ happenings: [a, b], templates: [...bothSides('brawl'), ...bothSides('quarrel')], count: 2 });
        assert.lengthEquals(2, out);
        assert.isTrue(out[0].happeningKey !== out[1].happeningKey);
    });

    suite.test('第二段：名額還有剩才補另一方，補的那封緊接在同一件事旁邊', () => {
        const a = hp({ id: 'h1', kind: 'brawl', actorId: 'zhang-fei', targetId: 'zhao-yun', slotSeq: 2 });
        const b = hp({ id: 'h2', kind: 'quarrel', actorId: 'liu-bei', targetId: 'guan-yu', slotSeq: 3 });
        const out = plan({ happenings: [a, b], templates: [...bothSides('brawl'), ...bothSides('quarrel')], count: 4 });
        assert.lengthEquals(4, out);
        assert.equals(out[0].happeningKey, out[1].happeningKey);
        assert.equals(out[2].happeningKey, out[3].happeningKey);
        assert.equals(4, new Set(out.map((l) => l.senderId)).size);
    });

    // ---- 個人與性格 ----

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
        assert.lengthEquals(0, plan({ happenings: [hp()], templates, count: 1, personaOf: () => '勇猛' }));
    });

    // ---- extraMatch 與種類 ----

    suite.test('條件越多的樣板越優先（extraMatch 與 outcome 都算）', () => {
        const templates = [
            tpl({ id: 'plain', side: 'actor' }),
            tpl({ id: 'flower', side: 'actor', extraMatch: { item: 'flower' } }),
            tpl({ id: 'flower.fail', side: 'actor', outcome: 'fail', extraMatch: { item: 'flower' } }),
        ];
        const out = plan({ happenings: [hp({ extra: { item: 'flower' } })], templates, count: 1 });
        assert.equals('flower.fail', out[0].templateId);
        assert.equals('plain', plan({ happenings: [hp()], templates, count: 1 })[0].templateId);
    });

    suite.test('extraMatch：每一項都要相等，不符合就不選，不丟例外', () => {
        const templates = [tpl({ id: 'flower', kind: 'splurge', side: 'actor', extraMatch: { item: 'flower', n: 2 } })];
        assert.lengthEquals(0, plan({ happenings: [hp({ kind: 'splurge', extra: { item: 'flower', n: 1 } })], templates, count: 1 }));
        assert.lengthEquals(0, plan({ happenings: [hp({ kind: 'splurge', extra: { item: 'flower' } })], templates, count: 1 }));
        assert.lengthEquals(1, plan({ happenings: [hp({ kind: 'splurge', extra: { item: 'flower', n: 2 } })], templates, count: 1 }));
    });

    suite.test('extraMatch 分得出 lord_step_in 的 choice（stop／watch／fan）', () => {
        const templates = [
            tpl({ id: 'lord.stop', kind: 'lord_step_in', side: 'actor', extraMatch: { choice: 'stop' } }),
            tpl({ id: 'lord.fan', kind: 'lord_step_in', side: 'actor', extraMatch: { choice: 'fan' } }),
        ];
        const ev = (choice: string) => hp({ kind: 'lord_step_in', causeId: 'h0', extra: { choice } });
        assert.equals('lord.stop', plan({ happenings: [ev('stop')], templates, count: 1 })[0].templateId);
        assert.equals('lord.fan', plan({ happenings: [ev('fan')], templates, count: 1 })[0].templateId);
        assert.lengthEquals(0, plan({ happenings: [ev('watch')], templates, count: 1 }));
    });

    suite.test('extraMatch 分得出 splurge 的 item（flower 與 wine 不混）', () => {
        const templates = [
            tpl({ id: 'flower', kind: 'splurge', side: 'actor', extraMatch: { item: 'flower' } }),
            tpl({ id: 'wine', kind: 'splurge', side: 'actor', extraMatch: { item: 'wine' } }),
        ];
        const ev = (item: string) => hp({ kind: 'splurge', targetId: null, extra: { item } });
        assert.equals('flower', plan({ happenings: [ev('flower')], templates, count: 1 })[0].templateId);
        assert.equals('wine', plan({ happenings: [ev('wine')], templates, count: 1 })[0].templateId);
    });

    suite.test('新種類：treat、scammed、refuse_order、confess、break_up 都能對到樣板，沒樣板則跳過', () => {
        const kinds = ['treat', 'scammed', 'refuse_order', 'confess', 'break_up'] as const;
        const events = kinds.map((k, i) => hp({
            id: `h${i + 1}`, kind: k, season: 9, slotSeq: i + 1, actorId: `g${i}`, targetId: null,
            extra: k === 'refuse_order' ? { orderedSceneId: 'street' } : {},
        }));
        const templates = kinds.map((k) => tpl({ id: `t.${k}`, kind: k, side: 'actor' }));
        const out = plan({ happenings: [...events, hp({ id: 'h9', kind: 'eat', targetId: null, actorId: 'lone' })], templates, count: 9 });
        assert.equals(5, out.length);
        assert.equals([...kinds].sort().join(), out.map((l) => String(l.args.kind)).sort().join());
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

    // ---- 識別與確定性 ----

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

    return suite;
}
