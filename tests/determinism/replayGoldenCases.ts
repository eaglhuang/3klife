/**
 * replayGoldenCases — 重演黃金檔案例（PROG-2-12378，SRV-14 第 8 章第 6 條、TC-SRV-BSAVE-12）
 *
 * 只用相對 import、只引用 assets/scripts/shared 與 core/systems 的純規則，不碰 fs／cc：
 * Node（ts-node）、Bun 與 server-cf 的 workerd（vitest）三邊都執行同一份、比對同一個黃金檔。
 * 新登錄的重演器（SRV-14 第 13 章實作卡 3、5、9）要在這裡加案例，並重跑 `npm run test:determinism -- --write`。
 *
 * Unity 對照：像 EditMode 的「快照比對測試」，同一組輸入在兩台機器上算，結果的雜湊要一模一樣。
 */
import { commandResultHash } from '../../assets/scripts/shared/api/CommandResultHash';
import { replayRankBattle, type RankRoster } from '../../assets/scripts/core/systems/RankReplay';
import { BATTLE_INPUT_LOG_VERSION, type BattleInputLog } from '../../assets/scripts/shared/battle/BattleInputLog';

export interface ReplayGoldenCase {
    id: string;
    /** 回傳要寫進黃金檔的雜湊字串 */
    run(): string;
}

/** 與 tests/RankReplay.test.ts、battle-replay-golden 同一組陣容 */
function roster(): RankRoster {
    return {
        player: { general: { name: '關羽', str: 95, int: 75, lea: 95, currentHp: 900, maxHp: 1000 }, troops: [{ currentHp: 300, attack: 40, type: 'cavalry' }], fortressHp: 500 },
        enemy: { general: { name: '華雄', str: 90, int: 40, lea: 80, currentHp: 1000, maxHp: 1000 }, troops: [{ currentHp: 320, attack: 38, type: 'infantry' }], fortressHp: 500 },
    };
}

function rankLog(seed: string): BattleInputLog {
    return {
        v: BATTLE_INPUT_LOG_VERSION,
        battleId: `golden-rank-${seed.slice(0, 8)}`,
        seed,
        configVer: 'cfg-golden',
        ruleVer: 3,
        steps: [
            { tick: 0, side: 'player', action: 'deploy', lane: 1, unitId: 'spear-1' },
            { tick: 3, side: 'player', action: 'skill', skillId: 'charge', targetId: 'enemy-general' },
            { tick: 7, side: 'player', action: 'auto' },
        ],
    } as BattleInputLog;
}

function seedOf(i: number): string {
    return (i.toString(16).padStart(8, '0')).repeat(8);
}


export const REPLAY_GOLDEN_CASES: readonly ReplayGoldenCase[] = Object.freeze([
    ...[1, 2, 3, 0x7fffffff].map((i): ReplayGoldenCase => ({
        id: `rank-replay-seed-${i}`,
        run: () => {
            const r = replayRankBattle(rankLog(seedOf(i)), roster());
            return `${r.outcomeHash}|${r.score}`;
        },
    })),
    {
        // wallet.earn 重演器的產出是 { 幣別: 數量 }（server-cf BatchJudge.claimedOutputOf）；這裡固定產出，比對結果摘要雜湊
        id: 'command-result-hash-wallet-earn',
        run: () => [{ gold: 120 }, { food: 7 }, {}].map((o) => commandResultHash('wallet.earn', o)).join(','),
    },
]);

export function computeReplayGolden(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const c of REPLAY_GOLDEN_CASES) out[c.id] = c.run();
    return out;
}
