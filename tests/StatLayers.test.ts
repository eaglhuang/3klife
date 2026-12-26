/**
 * StatLayers.test.ts — 兩層數值的唯一換算處：名將結果不變、大數值換算、事件加成、守門掃描
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    addPercentBonus, battleCapNote, battleStatOf, battleView, innateStatOf, percentStatOf, percentView, powerStatDisplay, powerStatOf, powerStatText, setStatLayerLogger, statLayerOf,
    LAYERED_STAT_KEYS, POWER_DISPLAY_CAP, setGraduationSnapshotSource,
} from '../assets/scripts/core/systems/StatLayers';
import { buildBattleConfig } from '../assets/scripts/core/systems/BattleRoster';
import { applyEncounterToRoster } from '../assets/scripts/core/systems/SeasonChronicle';
import { NurtureService } from '../assets/scripts/core/services/NurtureService';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { emptySwornState, formPact } from '../assets/scripts/core/systems/SwornPact';
import { DEFAULT_OATH_CONFIG } from '../assets/scripts/core/systems/OathConfig';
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
        assert.equals(410, powerStatOf(g, 'str'), '畫面顯示練出來的真實值，不截頂');
        assert.equals('410', powerStatText(g, 'str'));
        assert.equals('戰場上限 362', battleCapNote(g, 'str'));
        assert.equals(undefined, battleCapNote(g, 'int'));
        assert.equals('304', powerStatText(g, 'int'));
        assert.equals(101, percentStatOf(config, 'int'), '戰場物件不可再除一次');
        assert.equals(305, powerStatOf(config, 'int'), '戰場物件用取整後的戰鬥值 101 換回 305（原值 304）');
        assert.equals(120, statOf(g, 'str'), '遺傳用百分制戰鬥值');
    });

    suite.test('超過戰場上限：顯示真實值 500 並標「戰場上限 362」，戰鬥值仍 120', () => {
        const g = general({ graduationRating: 'S', str: 500, int: 100, lea: 100, pol: 100, cha: 100, stats: { str: 500 } });
        assert.equals(120, battleStatOf(g, 'str'), '戰鬥值不動');
        assert.equals('500', powerStatText(g, 'str'));
        assert.equals('500（戰場上限 362）', powerStatDisplay(g, 'str'));
        assert.equals('500*', powerStatDisplay(g, 'str', undefined, 'star'));
        assert.equals('100', powerStatDisplay(g, 'int'));
        assert.equals('戰場上限 362', battleCapNote(g, 'str', (k) => (k === 'ui.general.stat.battle_cap' ? '戰場上限 {0}' : k)));
        assert.equals('戰場上限 362', battleCapNote(g, 'str', () => 'ui.general.stat.battle_cap'), '翻譯鍵未落地用中文備援');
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

    /** 舊培育畢業生：資質 str 60、畢業實力 180（戰場 90）；patch 是畢業後的現況 */
    const grad = (patch: object = {}): GeneralConfig => general({
        graduationRating: 'A', str: 60, int: 80, prowess: { str: 180, int: 100 },
        dualLayerStats: { str: { base: 60, current: 60, prowess: 180 } }, ...patch,
    });
    const withSnapshot = (json: string | undefined, run: () => void): void => {
        setGraduationSnapshotSource((id) => (id === 'g' ? json : undefined));
        try { run(); } finally { setGraduationSnapshotSource(undefined); }
    };
    const SNAPSHOT = JSON.stringify({ str: 180, int: 100, lea: 0, pol: 0, cha: 0 });

    suite.test('舊培育畢業生有快照：max(快照÷2, 資質) + 事件增量÷2；戰場仍是 prowess ÷ 2', () => {
        withSnapshot(SNAPSHOT, () => {
            assert.equals(90, percentStatOf(grad(), 'str'), '沒有事件＝快照÷2');
            assert.equals(80, percentStatOf(grad(), 'int'), '沒有事件＝資質');
            const up = addPercentBonus(grad(), 'int', 4);
            assert.equals(84, percentStatOf(up, 'int'), '資質高於實力時事件加成仍看得到');
            assert.equals(54, battleStatOf(up, 'int'));
            assert.equals(95, percentStatOf(addPercentBonus(grad(), 'str', 5), 'str'));
            assert.equals(87, percentStatOf(addPercentBonus(grad(), 'str', -3), 'str'));
        });
    });

    suite.test('舊培育畢業生有快照：下限 資質 − 5、上限 120', () => {
        withSnapshot(SNAPSHOT, () => {
            assert.equals(75, percentStatOf(addPercentBonus(grad(), 'int', -30), 'int'));
            assert.equals(120, percentStatOf(addPercentBonus(grad(), 'str', 100), 'str'));
            assert.equals(574, powerStatOf(addPercentBonus(grad(), 'str', 100), 'str'), '畫面為真實值（不截在 362）');
            assert.equals(120, battleStatOf(addPercentBonus(grad(), 'str', 100), 'str'), '戰場值仍 120');
        });
    });

    suite.test('舊培育畢業生沒有快照（查無、壞資料、未接線）：維持取較高者', () => {
        const up = addPercentBonus(grad(), 'int', 4);
        assert.equals(80, percentStatOf(up, 'int'));
        withSnapshot(undefined, () => assert.equals(80, percentStatOf(up, 'int')));
        withSnapshot('{bad', () => assert.equals(80, percentStatOf(up, 'int')));
    });

    suite.test('畢業後結義贈禮：根基與 prowess 都加了，戰場外只算一次；畢業前收的不扣', () => {
        const session = new GameSession() as unknown as {
            _roster: { getAll(): GeneralConfig[]; replaceAll(next: GeneralConfig[]): void };
            _swornState: unknown;
            _rollOathGiftFor(childId: string, stage: 'birth'): void;
        };
        const pact = formPact(emptySwornState(), ['dad', 'uncle'], 1, () => 100, DEFAULT_OATH_CONFIG);
        assert.isTrue(pact.ok);
        session._swornState = (pact as { state: unknown }).state;
        let roster: GeneralConfig[] = [];
        session._roster = { getAll: () => roster, replaceAll: (next) => { roster = next; } };
        let checked = false;
        for (let i = 0; i < 500 && !checked; i++) {
            const id = `kid${i}`;
            roster = [grad({ id, fatherId: 'dad', str: 100, int: 80 }), general({ id: 'uncle' })];
            roster[0].dualLayerStats!.str = { base: 100, current: 100, prowess: 180 } as never;
            session._rollOathGiftFor(id, 'birth');
            const after = roster.find((g) => g.id === id)!;
            const gift = (after as unknown as { oathGift?: { kind: string; stat?: string; bonus?: number } }).oathGift;
            if (gift?.kind !== 'stat' || gift.stat !== 'str') continue;
            checked = true;
            assert.equals(100 + gift.bonus!, innateStatOf(after, 'str'), '屬性頁根基有加');
            setGraduationSnapshotSource((x) => (x === id ? SNAPSHOT : undefined));
            try {
                assert.equals(100 + gift.bonus!, percentStatOf(after, 'str'), '只算一次');
                // 畢業前收的贈禮：名冊原欄位也有加，事件增量 0
                const before = grad({ id, str: 100 + gift.bonus!, oathGift: gift, dualLayerStats: { str: { current: 100 + gift.bonus! } } });
                assert.equals(100 + gift.bonus!, percentStatOf(before, 'str'));
            } finally {
                setGraduationSnapshotSource(undefined);
            }
        }
        assert.isTrue(checked, '沒擲到武力贈禮');
    });

    suite.test('學府畢業生（÷3.02）：事件加成本來就看得到，不需要快照', () => {
        const g = general({ graduationRating: 'B', str: 200 });
        const up = addPercentBonus(g, 'str', 5);
        assert.equals(215, powerStatOf(up, 'str'));
        assert.equals(percentStatOf(g, 'str')! + 5, percentStatOf(up, 'str'));
    });

    suite.test('培育服務的快照：取最近一次培育紀錄，不取學府紀錄', () => {
        const service = new NurtureService({ getAll: () => [], replaceAll: () => undefined } as never, {});
        service.restoreState({
            sessions: [], admission: { season: 0, used: 0 },
            graduationRecords: [
                { child_uid: 'g', final_stats_json: '{"str":100}' },
                { child_uid: 'g', final_stats_json: SNAPSHOT },
                { child_uid: 'g', final_stats_json: '{"str":400}', source: 'academy' },
            ] as never,
        });
        assert.equals(SNAPSHOT, service.graduationStatsJsonOf('g'));
        assert.isTrue(service.graduationStatsJsonOf('other') === undefined);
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
