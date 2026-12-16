/**
 * RankReplay.test.ts — 全球排行重演（PROG-2-11676，doc_spec_1611 SRV-03 第 3.2 節）
 * - 陣容雜湊、陣容驗證、伺服器重演（與 11675 黃金檔同一套）、殺敵分數、合理上限
 * - 只有 PlayerAuthority（DO）能寫 leaderboard；Worker 與其他模組只能讀
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 */
import { assert, TestSuite } from './TestRunner';
import { type BattleInputLog } from '../assets/scripts/shared/battle/BattleInputLog';
import {
    RANK_BOARDS, RANK_TICKET_TTL_MS, maxPlausibleKillScore, rankKillScore, rankRosterHash, replayRankBattle, validateRankRoster, type RankRoster,
} from '../assets/scripts/core/systems/RankReplay';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');

const ROOT = path.resolve(__dirname, '..');

/** 與 tests/BattleDeterminism.test.ts 的黃金檔同一組陣容 */
function roster(): RankRoster {
    return {
        player: { general: { name: '關羽', str: 95, int: 75, lea: 95, currentHp: 900, maxHp: 1000 }, troops: [{ currentHp: 300, attack: 40, type: 'cavalry' }], fortressHp: 500 },
        enemy: { general: { name: '華雄', str: 90, int: 40, lea: 80, currentHp: 1000, maxHp: 1000 }, troops: [{ currentHp: 320, attack: 38, type: 'infantry' }], fortressHp: 500 },
    };
}

function logWithSeed(seed: string): BattleInputLog {
    const golden = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/battle-replay-golden/quick-resolve-001.json'), 'utf8')) as { input: BattleInputLog };
    return { ...golden.input, seed };
}

function seedOf(i: number): string {
    return (i.toString(16).padStart(8, '0')).repeat(8);
}

export function createRankReplaySuite(): TestSuite {
    const suite = new TestSuite('RankReplay (全球排行重演 PROG-2-11676)');

    suite.test('第一批只有殺敵榜；戰票有效 24 小時（Q-SRV-31）', () => {
        assert.equals(JSON.stringify(['kills']), JSON.stringify(RANK_BOARDS));
        assert.equals(24 * 60 * 60 * 1000, RANK_TICKET_TTL_MS);
    });

    suite.test('陣容雜湊：同陣容相同、改一個數值就不同、欄位順序不影響', () => {
        const a = roster();
        assert.equals(rankRosterHash(a), rankRosterHash(roster()));
        const b = roster();
        const reordered: RankRoster = { enemy: b.enemy, player: b.player };
        assert.equals(rankRosterHash(a), rankRosterHash(reordered));
        const c = roster();
        const changed: RankRoster = { ...c, player: { ...c.player, fortressHp: 501 } };
        assert.isTrue(rankRosterHash(a) !== rankRosterHash(changed));
        assert.isTrue(/^[0-9a-f]{64}$/.test(rankRosterHash(a)));
    });

    suite.test('陣容驗證：數值須為有限非負、上限合理、兵種是字串', () => {
        assert.isTrue(validateRankRoster(roster()).ok);
        assert.isFalse(validateRankRoster(null).ok);
        assert.isFalse(validateRankRoster({ player: roster().player }).ok);
        const r = roster();
        assert.isFalse(validateRankRoster({ ...r, player: { ...r.player, fortressHp: -1 } }).ok);
        assert.isFalse(validateRankRoster({ ...r, player: { ...r.player, fortressHp: Number.NaN } }).ok);
        assert.isFalse(validateRankRoster({ ...r, player: { ...r.player, general: { ...r.player.general!, str: 100000 } } }).ok);
        assert.isFalse(validateRankRoster({ ...r, player: { ...r.player, troops: Array.from({ length: 41 }, () => ({ currentHp: 1, attack: 1 })) } }).ok);
        assert.isFalse(validateRankRoster({ ...r, enemy: { ...r.enemy, troops: [{ currentHp: 1, attack: 1, type: 5 }] } }).ok);
    });

    suite.test('伺服器重演與 11675 黃金檔同一套：黃金輸入重演出黃金戰果雜湊', () => {
        const golden = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/battle-replay-golden/quick-resolve-001.json'), 'utf8')) as { input: BattleInputLog; outcomeHash: string };
        assert.equals(golden.outcomeHash, replayRankBattle(golden.input, roster()).outcomeHash);
    });

    suite.test('同輸入重演兩次結果一致；換種子結果雜湊不同', () => {
        const a = replayRankBattle(logWithSeed(seedOf(1)), roster());
        const b = replayRankBattle(logWithSeed(seedOf(1)), roster());
        assert.equals(a.outcomeHash, b.outcomeHash);
        assert.equals(a.score, b.score);
        assert.isTrue(a.outcomeHash !== replayRankBattle(logWithSeed(seedOf(2)), roster()).outcomeHash);
    });

    suite.test('殺敵分數：勝＝敵方戰力、平手＝一半（無條件捨去）、敗＝0', () => {
        assert.equals(800, rankKillScore({ result: 'player-win', playerPower: 900, enemyPower: 800 }));
        assert.equals(400, rankKillScore({ result: 'draw', playerPower: 810, enemyPower: 801 }));
        assert.equals(0, rankKillScore({ result: 'enemy-win', playerPower: 500, enemyPower: 900 }));
    });

    suite.test('合理上限：任何種子重演出的分數都不超過上限', () => {
        const max = maxPlausibleKillScore(roster());
        assert.isTrue(max > 0);
        for (let i = 0; i < 64; i++) {
            const out = replayRankBattle(logWithSeed(seedOf(i + 10)), roster());
            assert.isTrue(out.score <= max, `seed ${i} score ${out.score} > ${max}`);
        }
    });

    suite.test('只有 PlayerAuthority 能寫 leaderboard（Worker 與其他模組只讀；季末快照寫 leaderboard_snapshot）', () => {
        const srcDir = path.join(ROOT, 'server-cf/src');
        const writes: string[] = [];
        const walk = (dir: string): void => {
            for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
                const p = path.join(dir, e.name);
                if (e.isDirectory()) { walk(p); continue; }
                if (!e.name.endsWith('.ts')) continue;
                const text = fs.readFileSync(p, 'utf8');
                if (/(INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+leaderboard\b(?!_snapshot)/i.test(text)) writes.push(path.relative(srcDir, p).split(path.sep).join('/'));
            }
        };
        walk(srcDir);
        assert.equals(JSON.stringify(['do/PlayerAuthority.ts']), JSON.stringify(writes));
    });

    return suite;
}
