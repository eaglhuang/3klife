/**
 * ArtifactDrop.test.ts — 神器掉落計算（v67 預做，純邏輯）
 *
 * 檢查：基礎 1%、運氣乘數（上限 ×2）、特殊生活技能（4 級起算、每種取隊上最高、上限 ×2）、
 * 總上限 4%、只算活人、全陣亡、已出現不再掉、非法輸入、大量抽樣（固定種子）。
 * 數值為暫定（provisional），測試以設定檔為準；換數字時請同步更新期望值。
 */
import { assert, TestSuite } from './TestRunner';
import {
    artifactDropConfig,
    artifactIdsFromRoster, computeArtifactDrop,
    type ArtifactDropConfig,
    type ArtifactDropInput,
    type ArtifactDropMember,
} from '../assets/scripts/core/systems/ArtifactDrop';

const CFG = artifactDropConfig();

function member(id: string, opts: { alive?: boolean; luk?: number; skills?: Record<string, number> } = {}): ArtifactDropMember {
    return { id, alive: opts.alive ?? true, luk: opts.luk ?? 0, lifeSkills: opts.skills ?? {} };
}

/** 依序回傳固定亂數，用完後回 0 */
function seq(...values: number[]): () => number {
    let i = 0;
    return () => (i < values.length ? values[i++] : 0);
}

function input(over: Partial<ArtifactDropInput> & { party: ArtifactDropMember[] }): ArtifactDropInput {
    return { candidates: ['sword', 'mirror', 'bell'], appeared: [], rand: seq(0, 0), ...over };
}

/** 固定種子 LCG，供大量抽樣用（可重現） */
function lcg(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

function near(expected: number, actual: number, eps = 1e-12): boolean {
    return Math.abs(expected - actual) <= eps;
}

export function createArtifactDropSuite(): TestSuite {
    const suite = new TestSuite('ArtifactDrop');

    suite.test('基礎機率 1%：無運氣、無技能時 chance = 0.01；亂數 0 會掉，亂數 0.0099 會掉，0.01 不掉', () => {
        const base = computeArtifactDrop(input({ party: [member('a')], rand: seq(0.0099, 0) }));
        assert.isTrue(base.ok && near(0.01, base.chance), '基礎機率應為 0.01');
        assert.isTrue(base.ok && base.dropped === 'sword', '0.0099 < 0.01 應掉第一件');
        const miss = computeArtifactDrop(input({ party: [member('a')], rand: seq(0.01) }));
        assert.isTrue(miss.ok && miss.dropped === null && miss.reason === 'roll-miss', '0.01 不小於 0.01 應不掉');
    });

    suite.test('總上限剛好 4%：全隊運氣 100（×2）且 6 種特殊技能都到 5 級（×2 封頂）時，chance = 0.04，不超過', () => {
        const maxSkills = Object.fromEntries(CFG.specialSkills.map((s) => [s, 5]));
        const r = computeArtifactDrop(input({ party: [member('a', { luk: 100, skills: maxSkills })] }));
        assert.isTrue(r.ok && near(0.04, r.chance), `應為 0.04，實際 ${r.ok ? r.chance : r.reason}`);
        assert.isTrue(r.ok && near(2, r.luckMul) && near(2, r.skillMul), '運氣與技能乘數各封頂 ×2');
        const huge: ArtifactDropConfig = { ...CFG, baseChance: 0.5 };
        const capped = computeArtifactDrop(input({ party: [member('a')], config: huge }));
        assert.isTrue(capped.ok && near(CFG.maxChance, capped.chance), '即使基礎機率很大，也不超過總上限');
    });

    suite.test('運氣乘數：平均運氣 50 → ×1.5；只算活人（死人運氣不計）', () => {
        const r = computeArtifactDrop(input({ party: [member('a', { luk: 100 }), member('b', { luk: 0 })] }));
        assert.isTrue(r.ok && near(1.5, r.luckMul), `平均 50 應為 ×1.5，實際 ${r.ok ? r.luckMul : r.reason}`);
        const dead = computeArtifactDrop(input({ party: [member('a', { luk: 100 }), member('b', { luk: 0, alive: false })] }));
        assert.isTrue(dead.ok && near(2, dead.luckMul), '死人的 0 運氣不該拉低平均，應為 ×2');
    });

    suite.test('沒有活人：不掉，chance 0，reason no-living（即使亂數 0）', () => {
        const r = computeArtifactDrop(input({ party: [member('a', { alive: false, luk: 100 })] }));
        assert.isTrue(r.ok && r.dropped === null && r.chance === 0 && r.reason === 'no-living', '全陣亡應不掉');
        const empty = computeArtifactDrop(input({ party: [] }));
        assert.isTrue(empty.ok && empty.dropped === null && empty.reason === 'no-living', '空隊伍應不掉');
    });

    suite.test('特殊技能邊界：3 級不計，4 級起算（×1.25），5 級 ×1.5', () => {
        const lv3 = computeArtifactDrop(input({ party: [member('a', { skills: { smithing: 3 } })] }));
        assert.isTrue(lv3.ok && near(1, lv3.skillMul), '3 級不應乘');
        const lv4 = computeArtifactDrop(input({ party: [member('a', { skills: { smithing: 4 } })] }));
        assert.isTrue(lv4.ok && near(1.25, lv4.skillMul), '4 級應為 ×1.25');
        const lv5 = computeArtifactDrop(input({ party: [member('a', { skills: { smithing: 5 } })] }));
        assert.isTrue(lv5.ok && near(1.5, lv5.skillMul), '5 級應為 ×1.5');
    });

    suite.test('同一技能多人只取最高一位：一人 4 級、另一人 5 級，只乘 ×1.5（不是 1.25×1.5）', () => {
        const r = computeArtifactDrop(input({ party: [member('a', { skills: { chess_art: 4 } }), member('b', { skills: { chess_art: 5 } })] }));
        assert.isTrue(r.ok && near(1.5, r.skillMul), `應為 ×1.5，實際 ${r.ok ? r.skillMul : r.reason}`);
    });

    suite.test('死人的技能不計：唯一 5 級的人已陣亡，技能乘數為 1', () => {
        const r = computeArtifactDrop(input({ party: [member('a', { skills: { smithing: 5 } }), member('b', { alive: false, skills: { fishing: 5 } })] }));
        assert.isTrue(r.ok && near(1.5, r.skillMul), '只有活人的 smithing 5 級應計，死人的 fishing 不計');
        const onlyDead = computeArtifactDrop(input({ party: [member('a'), member('b', { alive: false, skills: { fishing: 5 } })] }));
        assert.isTrue(onlyDead.ok && near(1, onlyDead.skillMul), '死人的技能不應乘');
    });

    suite.test('非特殊技能不計：設定檔外的技能即使高等級也不乘', () => {
        const r = computeArtifactDrop(input({ party: [member('a', { skills: { unknown_art: 5 } })] }));
        assert.isTrue(r.ok && near(1, r.skillMul), '設定檔外的技能不應乘');
    });

    suite.test('已出現的神器不再掉：candidates [a,b,c]、appeared [a,b]，亂數落在任何位置都只會掉 c', () => {
        const r = computeArtifactDrop(input({ party: [member('a')], candidates: ['sword', 'mirror', 'bell'], appeared: ['sword', 'mirror'], rand: seq(0, 0.999) }));
        assert.isTrue(r.ok && r.dropped === 'bell', '只剩 bell 可掉');
    });

    suite.test('全部出完就不掉：reason exhausted，chance 0（即使亂數 0）', () => {
        const r = computeArtifactDrop(input({ party: [member('a', { luk: 100 })], candidates: ['sword'], appeared: ['sword'] }));
        assert.isTrue(r.ok && r.dropped === null && r.chance === 0 && r.reason === 'exhausted', '出完後應不掉');
    });

    suite.test('挑選：掉落時以第二個亂數均勻挑候選（0.99 → 最後一件；0 → 第一件）', () => {
        const last = computeArtifactDrop(input({ party: [member('a')], candidates: ['sword', 'mirror', 'bell'], rand: seq(0, 0.99) }));
        assert.isTrue(last.ok && last.dropped === 'bell', '0.99 × 3 應落到最後一件');
        const first = computeArtifactDrop(input({ party: [member('a')], candidates: ['sword', 'mirror', 'bell'], rand: seq(0, 0) }));
        assert.isTrue(first.ok && first.dropped === 'sword', '0 應落到第一件');
    });

    suite.test('非法輸入：NaN／負數／超過 100 的運氣、非整數或超出 5 級的技能、重複候選、非法亂數、alive 非布林，都回 ok:false', () => {
        const cases: Array<[string, ArtifactDropInput]> = [
            ['運氣 NaN', input({ party: [member('a', { luk: Number.NaN })] })],
            ['運氣負數', input({ party: [member('a', { luk: -1 })] })],
            ['運氣超過 100', input({ party: [member('a', { luk: 101 })] })],
            ['技能 6 級', input({ party: [member('a', { skills: { smithing: 6 } })] })],
            ['技能 2.5 級', input({ party: [member('a', { skills: { smithing: 2.5 } })] })],
            ['候選重複', input({ party: [member('a')], candidates: ['sword', 'sword'] })],
            ['候選空字串', input({ party: [member('a')], candidates: [''] })],
            ['亂數回 1', input({ party: [member('a')], rand: () => 1 })],
            ['亂數回 NaN', input({ party: [member('a')], rand: () => Number.NaN })],
            ['alive 非布林', input({ party: [{ id: 'a', alive: 1 as unknown as boolean, luk: 0, lifeSkills: {} }] })],
        ];
        for (const [label, bad] of cases) {
            const r = computeArtifactDrop(bad);
            assert.isFalse(r.ok, `${label} 應回 ok:false`);
        }
    });

    suite.test('大量抽樣（固定種子）：基礎 1% 時 10 萬次約 1000 次，誤差在 ±10% 內；全隊滿配 4% 時約 4000 次', () => {
        const rng = lcg(20261229);
        let hits = 0;
        for (let i = 0; i < 100000; i++) {
            const r = computeArtifactDrop({ party: [member('a')], candidates: ['sword'], appeared: [], rand: rng });
            if (r.ok && r.dropped !== null) hits++;
        }
        assert.inRange(hits, 900, 1100, `基礎 1% 命中 ${hits}`);

        const rng2 = lcg(7);
        const maxSkills = Object.fromEntries(CFG.specialSkills.map((s) => [s, 5]));
        let hits2 = 0;
        for (let i = 0; i < 100000; i++) {
            const r = computeArtifactDrop({ party: [member('a', { luk: 100, skills: maxSkills })], candidates: ['sword'], appeared: [], rand: rng2 });
            if (r.ok && r.dropped !== null) hits2++;
        }
        assert.inRange(hits2, 3600, 4400, `滿配 4% 命中 ${hits2}`);
    });

    suite.test('名單只取神器的 id：兵器與防具飾品都算，套裝、名馬、碎片不算；改名不影響；壞資料略過', () => {
        const roster = {
            weaponArtifacts: [{ id: 'dw_01', name: '甲' }, { id: 'dw_02', name: '乙' }],
            gearArtifacts: [{ id: 'da_01', name: '丙' }, { id: 'dw_01', name: '重複' }, { name: '沒有 id' }, null],
            artifactSets: [{ id: 'set_01' }], famousHorses: [{ id: 'fh_01' }], memoryFragments: [{ id: 'mf_blade_01' }],
        };
        assert.equals('dw_01,dw_02,da_01', artifactIdsFromRoster(roster).join());
        assert.equals('dw_01,dw_02,da_01', artifactIdsFromRoster({ ...roster, weaponArtifacts: roster.weaponArtifacts.map((w) => ({ ...w, name: '改名' })) }).join());
        assert.equals(0, artifactIdsFromRoster(null).length + artifactIdsFromRoster({}).length + artifactIdsFromRoster({ weaponArtifacts: 'x' }).length);
        const r = computeArtifactDrop(input({ party: [member('a')], candidates: artifactIdsFromRoster(roster), appeared: ['dw_01', 'dw_02'], rand: seq(0, 0) }));
        assert.isTrue(r.ok && r.dropped === 'da_01', '出現過的不再掉');
    });

    return suite;
}
