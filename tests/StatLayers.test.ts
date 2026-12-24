/**
 * StatLayers.test.ts — 兩層數值的唯一換算處：名將結果不變、大數值換算、事件加成、守門掃描
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    addPercentBonus, battleStatOf, battleView, innateStatOf, percentStatOf, percentView, powerStatOf, powerStatText, setStatLayerLogger, statLayerOf,
    LAYERED_STAT_KEYS, POWER_DISPLAY_CAP,
} from '../assets/scripts/core/systems/StatLayers';
import { buildBattleConfig } from '../assets/scripts/core/systems/BattleRoster';
import { applyEncounterToRoster } from '../assets/scripts/core/systems/SeasonChronicle';
import { statOf } from '../assets/scripts/core/systems/BreedingSystem';
import { resolveRarityTier } from '../assets/scripts/core/utils/RarityResolver';
import { commercialDisplayTier } from '../assets/scripts/ui/core/GachaResultRanking';
import { resolveCommercialBand } from '../assets/scripts/core/utils/CommercialRarityBand';
import { inferRarityTier } from '../assets/scripts/core/gacha/GachaRarity';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { Faction } from '../assets/scripts/shared/CommonEnums';

const ROOT = path.resolve(__dirname, '..');
const general = (patch: object): GeneralConfig => ({ id: 'g', name: 'g', hp: 100, ...patch }) as unknown as GeneralConfig;
const academy = (): GeneralConfig => general({
    graduationRating: 'S', str: 410, int: 304, lea: 84, pol: 500, cha: 200,
    stats: { str: 410, int: 304 }, dualLayerStats: { str: { current: 66, prowess: 410 } },
});

function walk(dir: string, out: string[] = []): string[] {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p, out);
        else if (e.name.endsWith('.ts')) out.push(p);
    }
    return out;
}

export function createStatLayersSuite(): TestSuite {
    const suite = new TestSuite('StatLayers');

    suite.test('百分制名將：戰場數值與換算前的原值完全相同，物件不加任何欄位', () => {
        const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data/generals.json'), 'utf8'));
        const list = (Array.isArray(raw) ? raw : raw.generals) as GeneralConfig[];
        assert.isTrue(list.length > 200, `名將筆數 ${list.length}`);
        for (const g of list) {
            const source = g as unknown as Record<string, unknown> & { stats?: Record<string, number> };
            const config = buildBattleConfig(g, Faction.Player) as unknown as Record<string, unknown>;
            for (const key of LAYERED_STAT_KEYS) {
                const direct = source[key] ?? source.stats?.[key];
                assert.equals(typeof direct === 'number' ? direct : 0, config[key], `${g.id}.${key}`);
            }
            assert.isTrue(percentView(g) === g, `${g.id} 應原物件回傳`);
            assert.isFalse('statLayer' in config, `${g.id} 不應加記號`);
        }
    });

    suite.test('學府畢業生：實力 ÷ 3.02、上限 120；畫面截在 362 並標滿；原物件不改', () => {
        const g = academy();
        const config = buildBattleConfig(g, Faction.Player);
        assert.equals(120, config.str);
        assert.equals(101, config.int);
        assert.equals(28, config.lea);
        assert.equals(410, g.str);
        assert.equals(POWER_DISPLAY_CAP, powerStatOf(g, 'str'));
        assert.equals('362 滿', powerStatText(g, 'str'));
        assert.equals('304', powerStatText(g, 'int'));
        assert.equals(101, percentStatOf(config, 'int'), '戰場物件不可再除一次');
        assert.equals(305, powerStatOf(config, 'int'), '戰場物件用取整後的戰鬥值 101 換回 305（原值 304）');
        assert.equals(120, statOf(g, 'str'), '遺傳用百分制戰鬥值');
    });

    suite.test('名將稀有度逐項不變（含不看既有標記、只用五維判定的路徑）', () => {
        const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data/generals.json'), 'utf8'));
        const list = (Array.isArray(raw) ? raw : raw.generals) as GeneralConfig[];
        // 換算前的雙軸規則：原始欄位直接比預設門檻
        const tierOf = (v: number, legendary: number, epic: number, rare: number): number => v >= legendary ? 3 : v >= epic ? 2 : v >= rare ? 1 : 0;
        const names = ['common', 'rare', 'epic', 'legendary'];
        for (const g of list) {
            const source = g as unknown as Record<string, number | undefined>;
            const all = ['str', 'int', 'lea', 'pol', 'cha', 'luk'].map((k) => source[k]).filter((v): v is number => typeof v === 'number');
            const five = ['str', 'int', 'lea', 'pol', 'cha'].map((k) => source[k]).filter((v): v is number => typeof v === 'number');
            const max = Math.max(0, ...all);
            const avg = five.length ? five.reduce((a, b) => a + b, 0) / five.length : 0;
            const legacy = names[Math.max(tierOf(max, 95, 80, 65), tierOf(avg, 80, 65, 50))];
            const bare = { ...g, rarityTier: undefined, characterCategory: undefined };
            assert.equals(legacy, resolveRarityTier(bare), `${g.id} 五維判定`);
            const tier = inferRarityTier(g);
            const before = resolveCommercialBand({ ...(g as unknown as { id: string }), tier }).band;
            const after = resolveCommercialBand({ ...(percentView(g) as unknown as { id: string }), tier }).band;
            assert.equals(before, after, `${g.id} 七色`);
        }
    });

    suite.test('學府畢業生稀有度先換成百分制再判', () => {
        const g = general({ graduationRating: 'C', str: 200, int: 150, lea: 120, pol: 100, cha: 90 });
        assert.equals('rare', resolveRarityTier(g), '200 換算後 66，不可當 200 判成 legendary');
        const same = general({ str: 66, int: 50, lea: 40, pol: 33, cha: 30 });
        assert.equals(resolveRarityTier(same), resolveRarityTier(g));
        assert.equals(commercialDisplayTier({ general: same, rarityTier: 'rare' }), commercialDisplayTier({ general: g, rarityTier: 'rare' }));
    });

    suite.test('舊培育畢業生：戰場仍是實力層 ÷ 2、上限 120，畫面為戰鬥值 × 3.02', () => {
        const g = general({ graduationRating: 'A', str: 60, int: 50, lea: 40, pol: 30, cha: 20, prowess: { str: 180, int: 400, lea: 100, pol: 0, cha: 10 } });
        assert.equals('nurture', statLayerOf(g));
        const config = buildBattleConfig(g, Faction.Player);
        assert.equals(90, config.str);
        assert.equals(120, config.int);
        assert.equals(272, powerStatOf(g, 'str'));
    });

    suite.test('舊培育畢業生：戰場外任一項都不低於天生資質，戰場值仍是 prowess ÷ 2', () => {
        let seed = 20261224;
        const next = (n: number): number => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
        for (let i = 0; i < 500; i++) {
            const talent: Record<string, number> = {};
            const prowess: Record<string, number> = {};
            for (const key of LAYERED_STAT_KEYS) {
                talent[key] = 1 + next(100);
                // 三分之一沒練到（0），其餘含超過戰鬥值上限的大數值
                prowess[key] = next(3) === 0 ? 0 : next(501);
            }
            // 天生根基頁讀 dualLayerStats，可能比名冊原欄位高（結義贈禮）
            const g = general({ graduationRating: 'A', ...talent, prowess, dualLayerStats: { str: { current: talent.str + next(5), prowess: prowess.str } } });
            const view = percentView(g) as unknown as Record<string, number>;
            const config = buildBattleConfig(g, Faction.Player) as unknown as Record<string, number>;
            const fought = battleView(g) as unknown as Record<string, number>;
            for (const key of LAYERED_STAT_KEYS) {
                const innate = innateStatOf(g, key)!;
                const label = `#${i}.${key} 資質 ${innate} 實力 ${prowess[key]}`;
                const battle = Math.min(120, Math.round(prowess[key] / 2));
                const outside = Math.max(innate, battle);
                assert.equals(outside, percentStatOf(g, key), label);
                assert.equals(outside, view[key], label);
                assert.equals(outside, statOf(g, key), label);
                assert.isTrue(powerStatOf(g, key)! >= Math.round(innate * 3.02), label);
                assert.equals(battle, battleStatOf(g, key), label);
                assert.equals(battle, config[key], label);
                assert.equals(battle, fought[key], label);
                assert.equals(prowess[key], (g as unknown as { prowess: Record<string, number> }).prowess[key], label);
            }
        }
    });

    suite.test('沒有結業標記的舊大數值：讀出時換算、只記一次 log、不改原資料', () => {
        const logs: string[] = [];
        setStatLayerLogger((m) => logs.push(m));
        const g = general({ id: 'old', str: 302, int: 80 });
        assert.equals(100, percentStatOf(g, 'str'));
        assert.equals(302, powerStatOf(g, 'str'));
        assert.equals(1, logs.length);
        assert.equals(302, g.str);
        setStatLayerLogger((m) => console.warn(m));
    });

    suite.test('百分制加成寫回大數值要 × 3.02，不會把原值砍小', () => {
        const low = general({ graduationRating: 'B', str: 200, stats: { str: 200 }, dualLayerStats: { str: { current: 66, prowess: 200 } } });
        const up = addPercentBonus(low, 'str', 5, 100);
        assert.equals(215, up.str);
        assert.equals(215, up.stats!.str);
        assert.equals(215, up.dualLayerStats!.str!.prowess);
        assert.equals(66, up.dualLayerStats!.str!.current);
        const [kept] = applyEncounterToRoster([academy()] as never[], 'g', { leadStr: 3 } as never, () => 100) as unknown as GeneralConfig[];
        assert.equals(410, kept.str, '年節事件不可把 410 砍成 100');
        const [famed] = applyEncounterToRoster([general({ str: 98 })] as never[], 'g', { leadStr: 5 } as never, () => 100) as unknown as GeneralConfig[];
        assert.equals(100, famed.str);
    });

    suite.test('守門：換算係數只能寫在 StatLayers', () => {
        const banned: ReadonlyArray<[RegExp, string]> = [
            [/\b3\.02\b/, '3.02'],
            [/prowessScaleFactor|PROWESS_PER_BATTLE_STAT\s*=/, '舊換算常數'],
            [/prowess[^\n]*[*/]\s*(17|3\.2|2)\b/i, 'prowess 直接乘除常數'],
            [/(str|int|lea|pol|cha|current|talent)\w*\)?\s*[*/]\s*(17|3\.2)\b/, '五維直接乘除常數'],
        ];
        const hits: string[] = [];
        for (const file of walk(path.join(ROOT, 'assets/scripts'))) {
            if (file.endsWith('StatLayers.ts')) continue;
            fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
                const code = line.replace(/\/\/.*$|^\s*\/?\*.*$/, '');
                for (const [pattern, label] of banned) {
                    if (pattern.test(code)) hits.push(`${path.relative(ROOT, file)}:${i + 1} ${label}`);
                }
            });
        }
        assert.equals('', hits.join('\n'));
    });

    return suite;
}
