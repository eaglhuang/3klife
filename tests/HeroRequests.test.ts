/**
 * HeroRequests.test.ts — 武將主動求助事件資料骨架（HELP-01，PROG-2-10368）
 * 驗收：TC-HELP-01～06（只驗 hero-requests.json 資料格式與規格登錄，不跑玩法）
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'assets', 'resources', 'data');
const readJson = (n: string) => JSON.parse(fs.readFileSync(path.join(DATA, n), 'utf8'));

const BANNED = [/AI/i, /系統/, /血統/, /遺傳/];
const GENDERS = ['male', 'female'] as const;

interface Trouble {
    id: string;
    title: string;
    personalityWeight: Record<string, number>;
    solver: { kind: string; skill?: string; needExp?: number };
    bundle: string;
    lines: Record<string, Record<string, string[]>>;
}

/** 蒐集所有玩家看得到的字串（標題＋台詞） */
function allTexts(conf: { troubles: Trouble[]; common: Record<string, Record<string, string[]>> }): string[] {
    const out: string[] = [];
    for (const t of conf.troubles) {
        out.push(t.title);
        for (const ph of Object.values(t.lines)) for (const g of Object.values(ph)) out.push(...g);
    }
    for (const ph of Object.values(conf.common)) for (const g of Object.values(ph)) out.push(...g);
    return out;
}

export function createHeroRequestsSuite(): TestSuite {
    const suite = new TestSuite('HeroRequests (HELP-01, PROG-2-10368)');
    const conf = readJson('hero-requests.json');
    const troubles: Trouble[] = conf.troubles;

    suite.test('TC-HELP-01 schema、trigger 機率和為 1、保底季 0／1 每季 1～2 件、煩惱 8～30 種、id 不重複', () => {
        assert.equals('hero-requests.v1', conf.schema);
        const t = conf.trigger;
        assert.equals(JSON.stringify([0, 1]), JSON.stringify(t.guaranteeSeasons));
        for (const key of ['guaranteeCount', 'afterCount'] as const) {
            const sum = (t[key] as number[][]).reduce((a, [, p]) => a + p, 0);
            assert.isTrue(Math.abs(sum - 1) < 1e-9, `${key} 機率和需為 1，實為 ${sum}`);
        }
        for (const [n] of t.guaranteeCount as number[][]) assert.inRange(n, 1, 2, '保底每季 1～2 件');
        assert.isTrue(t.maxOpen >= 1 && t.openSeasons >= 1, 'maxOpen／openSeasons 需為正');
        assert.inRange(troubles.length, 8, 30, '煩惱 8～30 種');
        const ids = new Set(troubles.map(x => x.id));
        assert.equals(troubles.length, ids.size, 'id 不得重複');
    });

    suite.test('TC-HELP-02 解法種類在允許集合；lifeSkill 技能存在；解法種類至少 3 種', () => {
        const sk = readJson('life-skills-config.json').skills;
        const skills: string[] = Array.isArray(sk) ? sk.map((x: { id: string }) => x.id) : Object.keys(sk);
        const kinds = new Set<string>();
        for (const t of troubles) {
            assert.isTrue(conf.solverKinds.includes(t.solver.kind), `${t.id} solver.kind 不合法`);
            kinds.add(t.solver.kind);
            if (t.solver.kind === 'lifeSkill') {
                assert.isTrue(skills.includes(t.solver.skill as string), `${t.id} 技能 ${t.solver.skill} 不存在`);
                assert.isTrue((t.solver.needExp ?? 0) > 0, `${t.id} needExp 需為正`);
            }
        }
        assert.greaterOrEqual(1, conf.trigger.minDistinctSolverKinds);
        assert.greaterOrEqual(conf.trigger.minDistinctSolverKinds, kinds.size, '解法種類需足以達成多樣性保底');
        assert.greaterOrEqual(3, kinds.size, '解法種類至少 3 種');
        for (const t of troubles) {
            for (const p of ['Loyal', 'Brave', 'Wise', 'Playful']) {
                assert.isTrue(typeof t.personalityWeight[p] === 'number' && t.personalityWeight[p] > 0, `${t.id} 個性倍率 ${p}`);
            }
        }
    });

    suite.test('TC-HELP-03 ask／thanks 兩性各 ≥1 句；通用台詞兩性齊全；佔位符白名單；單句 ≤60 字', () => {
        const allowed = new Set<string>(conf.placeholders);
        const check = (s: string, where: string) => {
            assert.isTrue(s.length > 0 && s.length <= 60, `${where} 單句長度 ${s.length}`);
            for (const m of s.matchAll(/\{(\w+)\}/g)) assert.isTrue(allowed.has(m[1]), `${where} 佔位符 {${m[1]}} 不在白名單`);
        };
        for (const t of troubles) {
            for (const ph of ['ask', 'thanks']) {
                for (const g of GENDERS) {
                    const arr = t.lines[ph]?.[g];
                    assert.isTrue(Array.isArray(arr) && arr.length >= 1, `${t.id}.${ph}.${g} 缺台詞`);
                    arr.forEach((s, i) => check(s, `${t.id}.${ph}.${g}[${i}]`));
                }
            }
        }
        for (const ph of ['accept', 'decline', 'expire']) {
            for (const g of GENDERS) {
                const arr = conf.common[ph]?.[g];
                assert.isTrue(Array.isArray(arr) && arr.length >= 1, `common.${ph}.${g} 缺台詞`);
                arr.forEach((s: string, i: number) => check(s, `common.${ph}.${g}[${i}]`));
            }
        }
    });

    suite.test('TC-HELP-04 標題與全部台詞不含禁用詞（AI、系統、血統、遺傳）', () => {
        const texts = allTexts(conf);
        assert.greaterOrEqual(40, texts.length, '應掃到足量字串');
        for (const s of texts) for (const re of BANNED) assert.isFalse(re.test(s), `禁用詞 ${re} 出現在「${s}」`);
    });

    suite.test('TC-HELP-05 獎勵套件存在；友誼行為不衝突；失敗無懲罰', () => {
        const fw = readJson('friendship-action-weights.json');
        const existing = new Set<string>(fw.actions.map((a: { actionId: string }) => a.actionId));
        const mine = new Set<string>();
        for (const a of conf.friendshipActions) {
            assert.isFalse(existing.has(a.actionId), `${a.actionId} 與現有權重表衝突`);
            assert.inRange(a.delta, fw.range.deltaMin, fw.range.deltaMax, `${a.actionId} delta 超出範圍`);
            assert.isTrue(a.perSeasonCap >= 1, '每季上限需為正');
            mine.add(a.actionId);
        }
        for (const t of troubles) assert.isTrue(!!conf.bundles[t.bundle], `${t.id} 套件 ${t.bundle} 不存在`);
        for (const [id, b] of Object.entries(conf.bundles) as [string, { friendship: string; silver: number; skillExpBonus: number }][]) {
            assert.isTrue(mine.has(b.friendship), `${id} 友誼行為 ${b.friendship} 未宣告`);
            assert.isTrue(b.silver >= 0 && b.skillExpBonus >= 0, `${id} 獎勵不得為負`);
        }
        assert.isFalse(conf.failure.penalty, '失敗不得有懲罰');
        assert.equals(0, conf.failure.friendshipDelta, '過期好感變動必須為 0');
    });

    suite.test('TC-HELP-06 規格書、索引、登錄表 doc_id 一致（doc_spec_1534）', () => {
        const dir = path.join(ROOT, 'docs', '遊戲規格文件', '系統規格書');
        const index = fs.readFileSync(path.join(dir, 'Q版武將主動求助事件規格書.md'), 'utf8');
        const shardA = fs.readFileSync(path.join(dir, 'Q版武將主動求助事件規格書-shards', 'shard-a.md'), 'utf8');
        assert.contains(index, 'Q版武將主動求助事件規格書-shards/shard-a.md');
        assert.contains(shardA, '<!-- doc_id: doc_spec_1534 -->');
        const reg = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'doc-id-registry-shards', 'registry-spec.json'), 'utf8'));
        const hits = reg.filter((r: { id: string }) => r.id === 'doc_spec_1534');
        assert.equals(1, hits.length, '登錄表需恰好一筆');
        assert.contains(hits[0].path, 'Q版武將主動求助事件規格書-shards/shard-a.md');
        const xref = fs.readFileSync(path.join(ROOT, 'docs', 'cross-ref', 'cross-ref-specs.md'), 'utf8');
        assert.contains(xref, 'doc_spec_1534');
    });

    return suite;
}
