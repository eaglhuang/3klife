/**
 * LifeStoryLines 測試 — 連續劇中文後備台詞：鍵與規則一一對應、字數、不寫「俺」與人名、
 * 與 i18n-requests 一致；好感代號 life_auto_quarrel／life_auto_reconcile 數值與每對每季上限。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { LIFE_STORY_LINES_ZH } from '../assets/scripts/ui/life/cocos/LifeStoryLinesZh';
import { FriendshipActionEngine, normalizeFriendshipActionTable } from '../assets/scripts/core/systems/FriendshipActionEngine';
import type { FriendshipService } from '../assets/scripts/core/services/FriendshipService';

const ROOT = path.resolve(__dirname, '..');
const RULES_FILE = path.join(ROOT, 'assets', 'resources', 'data', 'life-story-rules.json');
const WEIGHTS_FILE = path.join(ROOT, 'assets', 'resources', 'data', 'friendship-action-weights.json');
const REQUEST_FILE = path.join(ROOT, 'i18n-requests', 'life-story-1223.json');
const LINES_FILE = path.join(ROOT, 'assets', 'scripts', 'ui', 'life', 'cocos', 'LifeStoryLinesZh.ts');

const cjkCount = (s: string): number => (s.match(/[\u4e00-\u9fff]/g) || []).length;
/** 角色名單（不可出現在台詞裡） */
const NAMES = ['張飛', '關羽', '劉備', '呂布', '貂蟬', '赤兔', '曹操', '華佗', '典韋', '許褚', '諸葛', '孔明', '司馬', '仲達', '袁紹', '袁術'];

/** 依規則表推出應有的全部台詞鍵 */
function expectedKeys(): string[] {
    const rules = (JSON.parse(fs.readFileSync(RULES_FILE, 'utf8')) as { rules: Array<{ id: string; target: string; lineRule?: string }> }).rules;
    const out: string[] = [];
    for (const r of rules) {
        if ((r as { lines?: unknown }).lines) continue; // 直接指到現有台詞鍵，不新增
        const lr = r.lineRule ?? r.id;
        out.push(`life.story.${lr}.actor.0`, `life.story.${lr}.actor.1`);
        if (r.target !== 'none') out.push(`life.story.${lr}.target.0`, `life.story.${lr}.target.1`);
    }
    return out;
}

/** 待補台詞（一起吃飯的對方回話；見 LifeStoryPairSocial 規則說明） */
const PENDING_LINE_KEYS = ['life.story.eat_tavern.target.0', 'life.story.eat_tavern.target.1'];

interface FakeService {
    self: Record<string, number>;
    pairs: Record<string, number>;
}

/** 只提供引擎會用到的四個方法的記憶體假服務（值夾在 ±100） */
function fakeService(): { svc: FriendshipService; state: FakeService } {
    const state: FakeService = { self: {}, pairs: {} };
    const clamp = (v: number): number => Math.max(-100, Math.min(100, v));
    const pk = (a: string, b: string): string => [a, b].sort().join('|');
    const svc = {
        get: (id: string) => state.self[id] ?? 0,
        add: (id: string, d: number) => { state.self[id] = clamp((state.self[id] ?? 0) + d); return state.self[id]; },
        getPair: (a: string, b: string) => state.pairs[pk(a, b)] ?? 0,
        addPair: (a: string, b: string, d: number) => { state.pairs[pk(a, b)] = clamp((state.pairs[pk(a, b)] ?? 0) + d); return state.pairs[pk(a, b)]; },
    } as unknown as FriendshipService;
    return { svc, state };
}

function loadEngine(): { engine: FriendshipActionEngine; state: FakeService } {
    const { svc, state } = fakeService();
    const raw = JSON.parse(fs.readFileSync(WEIGHTS_FILE, 'utf8'));
    const engine = new FriendshipActionEngine(() => svc, normalizeFriendshipActionTable(raw));
    return { engine, state };
}

export function createLifeStoryLinesSuite(): TestSuite {
    const suite = new TestSuite('LifeStoryLines (連續劇中文後備台詞)');

    suite.test('鍵與規則一一對應：規則需要的鍵都有台詞，且沒有多餘的鍵', () => {
        const want = expectedKeys();
        const have = Object.keys(LIFE_STORY_LINES_ZH);
        const missing = want.filter((k) => !Object.prototype.hasOwnProperty.call(LIFE_STORY_LINES_ZH, k));
        const extra = have.filter((k) => want.indexOf(k) < 0);
        // 一起吃飯（eat_together）借用 eat_tavern 的行動者句；對方的回話句還沒有，列在這裡待補（補上後刪掉這份名單）
        assert.equals(PENDING_LINE_KEYS.join(), missing.join(), `缺台詞（應只缺待補名單）`);
        assert.equals('', extra.join(), `多餘台詞`);
        assert.equals(92, want.length, '28 條規則（含存檔接續的記仇、打招呼、一起吃飯）：行動者 56 + 有對象 18 條的對象 36');
    });

    suite.test('字數：每句 8～20 個中文字，不含拉丁字母', () => {
        const keys = Object.keys(LIFE_STORY_LINES_ZH);
        for (let i = 0; i < keys.length; i++) {
            const zh = LIFE_STORY_LINES_ZH[keys[i]];
            const c = cjkCount(zh);
            assert.isTrue(c >= 8 && c <= 20, `${keys[i]} 中文字 ${c} 個：${zh}`);
            assert.isFalse(/[A-Za-z]/.test(zh), `${keys[i]} 不含英文字`);
        }
    });

    suite.test('用語：沒有「俺」、沒有寫人名、沒有提 AI 或系統', () => {
        const keys = Object.keys(LIFE_STORY_LINES_ZH);
        for (let i = 0; i < keys.length; i++) {
            const zh = LIFE_STORY_LINES_ZH[keys[i]];
            assert.isFalse(zh.indexOf('俺') >= 0, `${keys[i]} 不可用「俺」：${zh}`);
            assert.isFalse(/AI|系統|程式|電腦/.test(zh), `${keys[i]} 不可提 AI 或系統：${zh}`);
            for (let j = 0; j < NAMES.length; j++) {
                assert.isFalse(zh.indexOf(NAMES[j]) >= 0, `${keys[i]} 不可寫人名 ${NAMES[j]}：${zh}`);
            }
        }
    });

    suite.test('與 i18n-requests/life-story-1223.json 一致：同一批鍵、同一段中文，欄位只有五個', () => {
        const doc = JSON.parse(fs.readFileSync(REQUEST_FILE, 'utf8')) as { requests: Array<Record<string, unknown>> };
        const keys = Object.keys(LIFE_STORY_LINES_ZH);
        assert.equals(keys.length, doc.requests.length, '筆數相同');
        const byKey: Record<string, Record<string, unknown>> = {};
        for (let i = 0; i < doc.requests.length; i++) byKey[String(doc.requests[i].key)] = doc.requests[i];
        for (let i = 0; i < keys.length; i++) {
            const r = byKey[keys[i]];
            assert.isTrue(r !== undefined, `${keys[i]} 有申請條目`);
            assert.equals(LIFE_STORY_LINES_ZH[keys[i]], String(r.zhTW), `${keys[i]} 中文一致`);
            assert.equals('key,maxWidth,note,screen,zhTW', Object.keys(r).sort().join(), `${keys[i]} 欄位`);
        }
        const src = fs.readFileSync(LINES_FILE, 'utf8');
        assert.isFalse(/from\s+['"]cc['"]/.test(src), '台詞檔不 import cc');
    });

    suite.test('好感：life_auto_quarrel 為 -2、life_auto_reconcile 為 +2，同一對每季各最多 2 次', () => {
        const table = normalizeFriendshipActionTable(JSON.parse(fs.readFileSync(WEIGHTS_FILE, 'utf8')));
        assert.equals(-2, table!.actions['life_auto_quarrel'].delta);
        assert.equals(2, table!.actions['life_auto_reconcile'].delta);
        assert.equals(2, table!.actions['life_auto_quarrel'].perSeasonCap);
        assert.equals(2, table!.actions['life_auto_reconcile'].perSeasonCap);

        const { engine, state } = loadEngine();
        const r1 = engine.apply({ actionId: 'life_auto_quarrel', generalId: 'zhao-yun', targetId: 'zhou-yu', season: 3 });
        const r2 = engine.apply({ actionId: 'life_auto_quarrel', generalId: 'zhou-yu', targetId: 'zhao-yun', season: 3 });
        const r3 = engine.apply({ actionId: 'life_auto_quarrel', generalId: 'zhao-yun', targetId: 'zhou-yu', season: 3 });
        assert.equals(-2, r1.delta, '第一次 -2');
        assert.equals(-2, r2.delta, '反過來的順序算同一對，第二次 -2');
        assert.equals('season-cap', r3.reason ?? '', '第三次被每季上限擋住');
        assert.equals(-4, state.pairs['zhao-yun|zhou-yu'], '同一對本季最多 -4');

        const r4 = engine.apply({ actionId: 'life_auto_reconcile', generalId: 'zhao-yun', targetId: 'zhou-yu', season: 3 });
        const r5 = engine.apply({ actionId: 'life_auto_reconcile', generalId: 'zhao-yun', targetId: 'zhou-yu', season: 3 });
        const r6 = engine.apply({ actionId: 'life_auto_reconcile', generalId: 'zhao-yun', targetId: 'zhou-yu', season: 3 });
        assert.equals(2, r4.delta);
        assert.equals(2, r5.delta);
        assert.equals('season-cap', r6.reason ?? '', '和好也是每季最多 2 次');

        const r7 = engine.apply({ actionId: 'life_auto_quarrel', generalId: 'zhao-yun', targetId: 'zhou-yu', season: 4 });
        assert.equals(-2, r7.delta, '下一季重新計數');

        const other = engine.apply({ actionId: 'life_auto_quarrel', generalId: 'zhao-yun', targetId: 'lu-su', season: 3 });
        assert.equals(-2, other.delta, '別的對不受影響');
    });

    suite.test('未登錄的代號：不改值、回 unknown-action', () => {
        const { engine, state } = loadEngine();
        const r = engine.apply({ actionId: 'life_auto_unknown', generalId: 'zhao-yun', targetId: 'zhou-yu', season: 1 });
        assert.equals('unknown-action', r.reason ?? '');
        assert.equals(0, r.delta);
        assert.equals(0, Object.keys(state.pairs).length, '沒寫入任何值');
    });

    return suite;
}
