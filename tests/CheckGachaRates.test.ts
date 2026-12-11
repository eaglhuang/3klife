/**
 * CheckGachaRates.test.ts — 轉蛋機率一致性檢查工具（tools_node/check-gacha-rates.js）
 *
 * 用小型假資料驗證每條規則：空桶有機率、空群組、名額不足、獎池被略過、畫面無獎池、
 * 畫面來源寫死、標示機率總和不是 1。最後只確認「真實專案資料可讀、工具能跑完」，
 * 不把目前 master 的既有問題寫成必過條件。
 *
 * Unity 對照：EditMode Test，檢查資料檔與畫面資料來源的對應。
 */
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

interface GachaFinding { level: string; code: string; scope: string; message: string }
interface GachaCheckResult { pools: number; findings: GachaFinding[] }
interface GachaToolModule {
    runChecks(input: Record<string, unknown>): GachaCheckResult;
    checkRealProject(): GachaCheckResult;
    loadTsModule(absPath: string, cache: Map<string, unknown>, ts: unknown): unknown;
    loadTypeScript(): unknown;
    FILES: Record<string, string>;
}

const ROOT = path.join(__dirname, '..');
// tools_node 是 JS 工具，這裡以 require 載入（不經 tsc 型別推導）
// eslint-disable-next-line @typescript-eslint/no-var-requires
const tool = require('../tools_node/check-gacha-rates.js') as GachaToolModule;

type RosterMember = { id: string; gender?: string; rarityTier?: string; characterCategory?: string };

/** 用與遊戲相同的展開程式（RewardRoster.buildRewardPools）把假資料展開成池定義 */
function buildFixturePools(raw: unknown, roster: RosterMember[], items: unknown[] = []): unknown[] {
    const ts = tool.loadTypeScript();
    const rosterModule = tool.loadTsModule(path.join(ROOT, 'assets/scripts/shared/reward/RewardRoster.ts'), new Map(), ts) as {
        buildRewardPools(raw: unknown, roster: RosterMember[], items: unknown[]): unknown[];
    };
    return rosterModule.buildRewardPools(raw, roster, items);
}

/** 假名冊：a 為男 SSR（legendary）、b 為男 R、c 為女 R */
const ROSTER: RosterMember[] = [
    { id: 'a', gender: '男', rarityTier: 'legendary' },
    { id: 'b', gender: '男', rarityTier: 'rare' },
    { id: 'c', gender: '女', rarityTier: 'rare' },
];

function pool(overrides: Record<string, unknown>): Record<string, unknown> {
    return {
        schema: 'reward-pool.v1',
        id: 'POOL_T',
        disclosure: { public: true, version: 'test' },
        currency: ['gems'],
        maxCount: 10,
        draw: { mode: 'weighted', picks: 1, replacement: true },
        tiers: ['R', 'SR', 'SSR'],
        tierRates: { R: 0.9, SR: 0.05, SSR: 0.05 },
        entries: [
            { tier: 'SSR', effect: { kind: 'general' }, rosterQuery: { rarity: 'SSR', gender: 'male' } },
            { tier: 'R', effect: { kind: 'general' }, rosterQuery: { rarity: 'R' } },
        ],
        ...overrides,
    };
}

function rawFile(pools: unknown[], extra: Record<string, unknown> = {}): Record<string, unknown> {
    return { schema: 'reward-pool-file.v1', rosterRefs: {}, pools, ...extra };
}

function mainPools(entries: Array<{ key: string; poolId: string }>): Record<string, unknown> {
    return { pools: entries };
}

function codes(result: GachaCheckResult, level?: string): string[] {
    return result.findings.filter((f) => !level || f.level === level).map((f) => f.code);
}

export function createCheckGachaRatesSuite(): TestSuite {
    const suite = new TestSuite('CheckGachaRates (轉蛋機率一致性工具)');

    suite.test('等階有機率但名冊沒有該等階候選：報 TIER_EMPTY_BUCKET', () => {
        // SR 標示 5%，但名冊沒有任何 SR（rarity 只查到 SSR 與 R）
        const raw = rawFile([pool({})]);
        const rewardPools = buildFixturePools(raw, ROSTER);
        const result = tool.runChecks({ rewardRaw: raw, rewardPools, mainPools: mainPools([]), legacyPoolIds: {}, displaySources: { 'assets/scripts/core/gacha/RewardGachaPull.ts': 'reward.pools' } });
        const errs = result.findings.filter((f) => f.code === 'TIER_EMPTY_BUCKET');
        assert.equals(1, errs.length, '只有 SR 空桶');
        assert.equals('ERROR', errs[0].level);
        assert.isTrue(errs[0].message.indexOf('SR') >= 0, '訊息點名 SR');
    });

    suite.test('等階機率為 0 且沒有候選：不報錯', () => {
        const raw = rawFile([pool({ tierRates: { R: 0.95, SR: 0, SSR: 0.05 } })]);
        const rewardPools = buildFixturePools(raw, ROSTER);
        const result = tool.runChecks({ rewardRaw: raw, rewardPools, mainPools: mainPools([]), legacyPoolIds: {}, displaySources: { 'assets/scripts/core/gacha/RewardGachaPull.ts': 'reward.pools' } });
        assert.isFalse(codes(result, 'ERROR').indexOf('TIER_EMPTY_BUCKET') >= 0, 'SR 機率 0 不算空桶錯誤');
    });

    suite.test('群組佔比大於 0 但群組沒有候選：報 GROUP_EMPTY_BUCKET', () => {
        const raw = rawFile([pool({
            tiers: ['R', 'SSR'],
            tierRates: { R: 0.9, SSR: 0.1 },
            tierGroups: { SSR: [{ group: 'up', share: 0.5 }, { group: 'normal', share: 0.5 }] },
            entries: [
                { tier: 'SSR', group: 'up', effect: { kind: 'general' }, rosterQuery: { ids: ['a'] } },
                { tier: 'R', effect: { kind: 'general' }, rosterQuery: { rarity: 'R' } },
            ],
        })]);
        const rewardPools = buildFixturePools(raw, ROSTER);
        const result = tool.runChecks({ rewardRaw: raw, rewardPools, mainPools: mainPools([]), legacyPoolIds: {}, displaySources: { 'assets/scripts/core/gacha/RewardGachaPull.ts': 'reward.pools' } });
        const hits = result.findings.filter((f) => f.code === 'GROUP_EMPTY_BUCKET');
        assert.equals(1, hits.length, '只有 normal 群組空');
        assert.isTrue(hits[0].message.indexOf('normal') >= 0);
    });

    suite.test('固定名額不夠抽：報 SLOT_SHORT', () => {
        // 不重複抽、要抽 2 位 R，名冊只有 1 位男 R 與 1 位女 R → 這裡限定男性只剩 1 位
        const raw = rawFile([pool({
            id: 'POOL_SLOTS',
            tiers: ['R'],
            tierRates: null,
            draw: { mode: 'weighted', replacement: false, slots: [{ count: 2, tier: 'R' }] },
            entries: [{ tier: 'R', effect: { kind: 'general' }, rosterQuery: { rarity: 'R', gender: 'male' } }],
        })]);
        const rewardPools = buildFixturePools(raw, ROSTER);
        const result = tool.runChecks({ rewardRaw: raw, rewardPools, mainPools: mainPools([]), legacyPoolIds: {}, displaySources: { 'assets/scripts/core/gacha/RewardGachaPull.ts': 'reward.pools' } });
        assert.isTrue(codes(result, 'ERROR').indexOf('SLOT_SHORT') >= 0, '名額 2 但只有 1 位可抽');
    });

    suite.test('主畫面池對不到獎池：報 DISPLAY_NO_REWARD_POOL；有 legacyPoolIds 對應則不報', () => {
        const raw = rawFile([pool({})]);
        const rewardPools = buildFixturePools(raw, ROSTER);
        const sources = { 'assets/scripts/core/gacha/RewardGachaPull.ts': 'reward.pools' };
        const missing = tool.runChecks({
            rewardRaw: raw, rewardPools, mainPools: mainPools([{ key: 'limited', poolId: 'limited-pool' }]), legacyPoolIds: {}, displaySources: sources,
        });
        assert.isTrue(codes(missing, 'ERROR').indexOf('DISPLAY_NO_REWARD_POOL') >= 0, '限定池沒有獎池應報錯');
        const mapped = tool.runChecks({
            rewardRaw: raw, rewardPools, mainPools: mainPools([{ key: 'general', poolId: 'GENERAL_STANDARD_01' }]), legacyPoolIds: { GENERAL_STANDARD_01: 'POOL_T' }, displaySources: sources,
        });
        assert.isFalse(codes(mapped, 'ERROR').indexOf('DISPLAY_NO_REWARD_POOL') >= 0, '有對應則不報');
    });

    suite.test('獎池 JSON 有寫但載入被略過：報 POOL_DROPPED', () => {
        const raw = rawFile([pool({ id: 'POOL_GHOST' })]);
        const result = tool.runChecks({ rewardRaw: raw, rewardPools: [], mainPools: mainPools([]), legacyPoolIds: {}, displaySources: {} });
        assert.isTrue(codes(result, 'ERROR').indexOf('POOL_DROPPED') >= 0);
    });

    suite.test('標示機率總和不是 1：給 RATE_SUM 警告', () => {
        const raw = rawFile([pool({ tierRates: { R: 0.8, SR: 0.1, SSR: 0.05 } })]);
        const rewardPools = buildFixturePools(raw, ROSTER);
        const result = tool.runChecks({ rewardRaw: raw, rewardPools, mainPools: mainPools([]), legacyPoolIds: {}, displaySources: { 'assets/scripts/core/gacha/RewardGachaPull.ts': 'reward.pools' } });
        assert.isTrue(codes(result, 'WARN').indexOf('RATE_SUM') >= 0);
    });

    suite.test('畫面機率沒走 reward.pools：報 DISPLAY_NOT_REWARD_VIEW', () => {
        const raw = rawFile([pool({})]);
        const rewardPools = buildFixturePools(raw, ROSTER);
        const result = tool.runChecks({ rewardRaw: raw, rewardPools, mainPools: mainPools([]), legacyPoolIds: {}, displaySources: { 'assets/scripts/core/gacha/RewardGachaPull.ts': 'const x = 1;' } });
        assert.isTrue(codes(result, 'ERROR').indexOf('DISPLAY_NOT_REWARD_VIEW') >= 0);
    });

    suite.test('畫面／抽取路徑引用寫死機率常數：給 DISPLAY_HARDCODED 警告；註解行不算', () => {
        const raw = rawFile([pool({})]);
        const rewardPools = buildFixturePools(raw, ROSTER);
        const text = [
            "import { GACHA_RARITY_RATES } from '../systems/GachaDraw';",
            '// GACHA_RARITY_RATES 只留在註解裡',
        ].join('\n');
        const result = tool.runChecks({
            rewardRaw: raw, rewardPools, mainPools: mainPools([]), legacyPoolIds: {},
            displaySources: { 'assets/scripts/core/gacha/RewardGachaPull.ts': 'reward.pools', 'assets/scripts/core/gacha/LocalGachaApi.ts': text },
        });
        const hits = result.findings.filter((f) => f.code === 'DISPLAY_HARDCODED');
        assert.equals(1, hits.length, '只有非註解那一行');
        assert.equals('WARN', hits[0].level);
        assert.isTrue(hits[0].scope.endsWith('LocalGachaApi.ts:1'), '行號指向第 1 行');
    });

    suite.test('真實專案資料可讀、工具可跑完（結果結構正確，不要求零錯誤）', () => {
        const result = tool.checkRealProject();
        assert.isTrue(result.pools >= 1, '至少讀到一個獎池');
        assert.isTrue(Array.isArray(result.findings), 'findings 為陣列');
        for (const f of result.findings) {
            assert.isTrue(f.level === 'ERROR' || f.level === 'WARN', `level 合法：${f.level}`);
        }
    });

    return suite;
}
