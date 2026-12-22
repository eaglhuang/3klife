/**
 * LifeDuoLines.test.ts — 生活圈武將雙人互動 30 則：資料一致性、挑選條件邊界、冷卻、固定種子可重現。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { LIFE_DUO_LINES_ZH } from '../assets/scripts/ui/life/cocos/LifeDuoLinesZh';
import {
    DUO_DEFAULT_COOLDOWN_TURNS,
    isDuoEligible,
    pickDuoLine,
    type DuoLine,
    type DuoPickInput,
} from '../assets/scripts/ui/life/LifeDuoLines';

const DATA_DIR = path.join(__dirname, '..', 'assets', 'resources', 'data');

interface DuoFile { schema: string; lines: DuoLine[] }
interface GeneralRow { id: string }
interface SceneRow { id: string }

function loadDuo(): DuoFile {
    return JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'life-duo-lines.json'), 'utf8')) as DuoFile;
}
function loadGeneralIds(): Set<string> {
    const rows = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'generals.json'), 'utf8')) as GeneralRow[];
    return new Set(rows.map((r) => r.id));
}
function loadVenueIds(): Set<string> {
    const doc = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'life-scenes.json'), 'utf8')) as { scenes: SceneRow[] };
    return new Set(doc.scenes.map((s) => s.id));
}

/** 固定種子的 LCG，回傳 [0,1)。 */
function seededRng(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

function baseInput(over: Partial<DuoPickInput> = {}): DuoPickInput {
    return {
        presentGeneralIds: [],
        venueId: 'mkt_teahouse',
        satiety: 100,
        energy: 100,
        affinityOf: () => 0,
        playedTurn: {},
        turn: 100,
        rng: () => 0,
        ...over,
    };
}

function lineById(lines: DuoLine[], id: string): DuoLine {
    const found = lines.find((l) => l.id === id);
    if (!found) throw new Error(`找不到 ${id}`);
    return found;
}

export function createLifeDuoLinesSuite(): TestSuite {
    const suite = new TestSuite('LifeDuoLines');
    const doc = loadDuo();
    const lines = doc.lines;

    suite.test('資料：30 則、id 與 no 不重複、no 為 1..30', () => {
        assert.equals(30, lines.length);
        assert.equals(30, new Set(lines.map((l) => l.id)).size);
        assert.equals(30, new Set(lines.map((l) => l.no)).size);
        for (let i = 1; i <= 30; i++) {
            const l = lines.find((x) => x.no === i);
            assert.isTrue(l !== undefined, `缺 no=${i}`);
            assert.equals(`duo_${String(i).padStart(2, '0')}`, l!.id);
        }
    });

    suite.test('資料：每則台詞 key 都有中文後備（a／b 皆然），且 key 格式正確', () => {
        for (const l of lines) {
            const nn = String(l.no).padStart(2, '0');
            assert.equals(`life.duo.${nn}.a`, l.lines.a);
            assert.equals(`life.duo.${nn}.b`, l.lines.b);
            assert.isTrue(typeof LIFE_DUO_LINES_ZH[l.lines.a] === 'string' && LIFE_DUO_LINES_ZH[l.lines.a].length > 0, `缺後備 ${l.lines.a}`);
            assert.isTrue(typeof LIFE_DUO_LINES_ZH[l.lines.b] === 'string' && LIFE_DUO_LINES_ZH[l.lines.b].length > 0, `缺後備 ${l.lines.b}`);
        }
        assert.equals(60, Object.keys(LIFE_DUO_LINES_ZH).length);
    });

    suite.test('資料：啟用的武將 id 都存在於 generals.json；停用的必須有 disabledReason 且 id 不猜', () => {
        const generals = loadGeneralIds();
        for (const l of lines) {
            if (l.disabled) {
                assert.isTrue(typeof l.disabledReason === 'string' && l.disabledReason.length > 0, `${l.id} 停用但無原因`);
                continue;
            }
            assert.isTrue(l.aId !== null && generals.has(l.aId), `${l.id} aId 不存在：${l.aId}`);
            assert.isTrue(l.bId !== null && generals.has(l.bId), `${l.id} bId 不存在：${l.bId}`);
        }
    });

    suite.test('資料：停用的 3 則為 10、19、23（陳宮、李儒、許攸不在 generals.json）', () => {
        const disabled = lines.filter((l) => l.disabled).map((l) => l.no).sort((a, b) => a - b);
        assert.equals(JSON.stringify([10, 19, 23]), JSON.stringify(disabled));
        assert.equals(27, lines.filter((l) => !l.disabled).length);
    });

    suite.test('資料：每則 venue 都存在於 life-scenes.json；outcome 只有 positive／negative', () => {
        const venues = loadVenueIds();
        for (const l of lines) {
            assert.isTrue(venues.has(l.venue), `${l.id} venue 不存在：${l.venue}`);
            assert.isTrue(l.outcome === 'positive' || l.outcome === 'negative', `${l.id} outcome 不合法`);
        }
    });

    suite.test('條件：不含個性／口渴／心情欄位，且只用定義過的條件鍵', () => {
        const allowed = new Set(['affinityMin', 'affinityMax', 'energyMin', 'energyMax', 'satietyMax']);
        for (const l of lines) {
            for (const k of Object.keys(l.when)) {
                assert.isTrue(allowed.has(k), `${l.id} 有未定義條件 ${k}`);
            }
        }
    });

    suite.test('條件邊界：好感下限含端點、精力上限含端點、飽食上限含端點', () => {
        const l2 = lineById(lines, 'duo_02'); // 好感≥40、精力≥50，張飛無關，用關羽×趙雲
        const present = [l2.aId!, l2.bId!];
        const at = (aff: number, energy: number): boolean =>
            isDuoEligible(l2, baseInput({ presentGeneralIds: present, venueId: l2.venue, affinityOf: () => aff, energy }));
        assert.isTrue(at(40, 50), '好感 40、精力 50 應符合');
        assert.isFalse(at(39, 50), '好感 39 應不符合');
        assert.isFalse(at(40, 49), '精力 49 應不符合');

        const l17 = lineById(lines, 'duo_17'); // 好感≥50、精力≤50
        const p17 = [l17.aId!, l17.bId!];
        const e17 = (energy: number): boolean =>
            isDuoEligible(l17, baseInput({ presentGeneralIds: p17, venueId: l17.venue, affinityOf: () => 50, energy }));
        assert.isTrue(e17(50), '精力 50 應符合 energyMax');
        assert.isFalse(e17(51), '精力 51 應不符合 energyMax');

        const l3 = lineById(lines, 'duo_03'); // 飢餓≥50 → 飽食≤50
        const p3 = [l3.aId!, l3.bId!];
        const s3 = (satiety: number): boolean =>
            isDuoEligible(l3, baseInput({ presentGeneralIds: p3, venueId: l3.venue, satiety }));
        assert.isTrue(s3(50), '飽食 50 應符合（飢餓 50）');
        assert.isFalse(s3(51), '飽食 51 應不符合');
    });

    suite.test('條件：好感預設 0 時，需好感≥N 的互動看不到，好感 19 與 20 邊界', () => {
        const l4 = lineById(lines, 'duo_04'); // 好感≥20
        const p = [l4.aId!, l4.bId!];
        const ok = (aff: number): boolean =>
            isDuoEligible(l4, baseInput({ presentGeneralIds: p, venueId: l4.venue, affinityOf: () => aff }));
        assert.isFalse(ok(0), '預設好感 0 應看不到');
        assert.isFalse(ok(19), '好感 19 應看不到');
        assert.isTrue(ok(20), '好感 20 應可見');
    });

    suite.test('條件：好感上限（duo_19 已停用，改以條件判斷直接驗 affinityMax 邊界）', () => {
        const probe: DuoLine = { ...lineById(lines, 'duo_04'), when: { affinityMax: 20 }, aId: 'a', bId: 'b' };
        const input = (aff: number): DuoPickInput =>
            baseInput({ presentGeneralIds: ['a', 'b'], venueId: probe.venue, affinityOf: () => aff });
        assert.isTrue(isDuoEligible(probe, input(20)), '好感 20 應含端點');
        assert.isFalse(isDuoEligible(probe, input(21)), '好感 21 應不符合');
    });

    suite.test('挑選：地點不符、武將不在場、停用皆不會被選到', () => {
        const l1 = lineById(lines, 'duo_01'); // 張飛×諸葛亮，無條件，茶肆
        const present = [l1.aId!, l1.bId!];
        const pick = (over: Partial<DuoPickInput>): DuoLine | null => pickDuoLine(lines, baseInput({ presentGeneralIds: present, ...over }));
        assert.equals('duo_01', pick({ venueId: 'mkt_teahouse' })!.id);
        assert.isTrue(pick({ venueId: 'mkt_smithy' }) === null || pick({ venueId: 'mkt_smithy' })!.id !== 'duo_01', '地點不符不應選到 duo_01');
        assert.isTrue(pickDuoLine(lines, baseInput({ presentGeneralIds: ['zhang-fei'], venueId: 'mkt_teahouse' })) === null, '只有一人在場不應選到');
        const disabledOnly = lines.filter((l) => l.disabled);
        assert.isTrue(pickDuoLine(disabledOnly, baseInput({ presentGeneralIds: ['zhang-fei', 'li-ru'], venueId: 'mkt_pawn' })) === null, '停用不應被選');
    });

    suite.test('冷卻：播過後 cooldown 回合內不再播，之後可再播', () => {
        const l1 = lineById(lines, 'duo_01');
        const solo: DuoLine[] = [l1];
        const present = [l1.aId!, l1.bId!];
        const cd = DUO_DEFAULT_COOLDOWN_TURNS;
        const at = (turn: number, played: Record<string, number>): DuoLine | null =>
            pickDuoLine(solo, baseInput({ presentGeneralIds: present, venueId: l1.venue, turn, playedTurn: played }));
        assert.isTrue(at(10, { duo_01: 10 }) === null, '同回合不可重播');
        assert.isTrue(at(10 + cd - 1, { duo_01: 10 }) === null, '冷卻期末前不可重播');
        assert.equals('duo_01', at(10 + cd, { duo_01: 10 })!.id, '冷卻結束後可重播');
    });

    suite.test('冷卻：上一則 lastPlayedId 不連續重播，有其他候選時改選別則', () => {
        const l1 = lineById(lines, 'duo_01');
        const l7 = lineById(lines, 'duo_07'); // 周瑜×蔡文姬，無條件，mkt_theater
        // 兩則都是無條件；把 l7 的地點設成 l1 的地點，構造同地點兩則候選
        const twin: DuoLine = { ...l7, venue: l1.venue, aId: l1.aId, bId: l1.bId };
        const set = [l1, twin];
        const present = [l1.aId!, l1.bId!];
        const r = pickDuoLine(set, baseInput({ presentGeneralIds: present, venueId: l1.venue, lastPlayedId: 'duo_01', rng: () => 0 }));
        assert.equals('duo_07', r!.id, '上一則 duo_01 不應連續重播，應選 duo_07');
    });

    suite.test('固定種子可重現：同種子同序列挑出同一串結果', () => {
        const run = (seed: number): string[] => {
            const rng = seededRng(seed);
            const out: string[] = [];
            const playedTurn: Record<string, number> = {};
            const present = ['zhang-fei', 'zhuge-liang', 'guan-yu', 'zhao-yun', 'lu-su', 'huang-yue-ying', 'pang-de', 'ma-chao', 'xiao-qiao', 'da-qiao'];
            for (let turn = 1; turn <= 20; turn++) {
                const picked = pickDuoLine(lines, baseInput({
                    presentGeneralIds: present,
                    venueId: 'mkt_street',
                    turn,
                    playedTurn,
                    affinityOf: () => 100,
                    rng,
                }));
                if (picked) {
                    out.push(picked.id);
                    playedTurn[picked.id] = turn;
                }
            }
            return out;
        };
        const a = run(20261221);
        const b = run(20261221);
        assert.equals(JSON.stringify(a), JSON.stringify(b), '同種子應可重現');
        assert.isTrue(a.length > 0, '應至少挑出一則');
        const everyone = Array.from(new Set(lines.filter((l) => !l.disabled).flatMap((l) => [l.aId!, l.bId!])));
        const at = (r: number): string | undefined => pickDuoLine(lines, baseInput({ presentGeneralIds: everyone, venueId: 'mkt_street', affinityOf: () => 100, energy: 40, satiety: 40, rng: () => r }))?.id;
        assert.isTrue(at(0) !== at(0.999), '亂數不同、候選多則時應選到不同則');
    });

    suite.test('冷卻預設值為 3 回合', () => {
        assert.equals(3, DUO_DEFAULT_COOLDOWN_TURNS);
    });

    return suite;
}
