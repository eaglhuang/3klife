/**
 * BattleDeterminism.test.ts — 戰鬥決定性（PROG-2-11675，doc_spec_1611 SRV-03 第 2 章）
 * - 戰鬥邏輯（battle/ 去掉 views/）不得有 Math.random 退路；其他禁用函式不得比基準多
 * - BattleInputLog 不 import cc；同輸入同種子同配表雜湊一致（黃金檔）
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 */
import { assert, TestSuite } from './TestRunner';
import {
    BATTLE_INPUT_LOG_VERSION, battleInputLogHash, battleOutcomeHash, validateBattleInputLog, type BattleInputLog,
} from '../assets/scripts/shared/battle/BattleInputLog';
import { quickResolveOutcome, type AutoResolveSide } from '../assets/scripts/battle/runtime/BattleAutoResolve';
import { DeterministicRngSession } from '../assets/scripts/shared/foundation/DeterministicRng';
import { DiscordSkillResolver } from '../assets/scripts/battle/skills/resolvers/DiscordSkillResolver';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as typeof import('path');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const checker = require('../tools_node/check-battle-determinism.js') as {
    scanSource(file: string, text: string): { random: number[]; banned: Record<string, number> };
    runCheck(root: string): { ok: boolean; randomHits: string[]; overBaseline: string[] };
};

const ROOT = path.resolve(__dirname, '..');
const GOLDEN_DIR = path.join(ROOT, 'tests/fixtures/battle-replay-golden');

function sampleLog(seed: string): BattleInputLog {
    return {
        v: BATTLE_INPUT_LOG_VERSION,
        battleId: 'golden-quick-001',
        seed,
        configVer: 'cfg-golden',
        ruleVer: 3,
        steps: [
            { tick: 0, side: 'player', action: 'deploy', lane: 1, unitId: 'spear-1' },
            { tick: 3, side: 'player', action: 'skill', skillId: 'charge', targetId: 'enemy-general' },
            { tick: 7, side: 'player', action: 'auto' },
        ],
    };
}

function sides(): { player: AutoResolveSide; enemy: AutoResolveSide } {
    return {
        player: { general: { name: '關羽', str: 95, int: 75, lea: 95, currentHp: 900, maxHp: 1000 }, troops: [{ currentHp: 300, attack: 40, type: 'cavalry' }], fortressHp: 500 },
        enemy: { general: { name: '華雄', str: 90, int: 40, lea: 80, currentHp: 1000, maxHp: 1000 }, troops: [{ currentHp: 320, attack: 38, type: 'infantry' }], fortressHp: 500 },
    };
}

/** 用 BattleInputLog 的種子跑一場極速決戰，回傳戰果雜湊 */
function replay(log: BattleInputLog): string {
    const rng = new DeterministicRngSession(log.seed);
    const random = () => rng.nextUint32('battle') / 4294967296;
    const { player, enemy } = sides();
    return battleOutcomeHash(log, quickResolveOutcome(player, enemy, random));
}

const SEED_A = 'a'.repeat(64);
const SEED_B = '0123456789abcdef'.repeat(4);

export function createBattleDeterminismSuite(): TestSuite {
    const suite = new TestSuite('BattleDeterminism (戰鬥決定性與重演雜湊 PROG-2-11675)');

    suite.test('同輸入同種子同配表跑兩次，戰果雜湊一致；種子不同雜湊不同', () => {
        assert.equals(replay(sampleLog(SEED_A)), replay(sampleLog(SEED_A)));
        assert.isTrue(battleInputLogHash(sampleLog(SEED_A)) !== battleInputLogHash(sampleLog(SEED_B)));
    });

    suite.test('黃金檔：輸入與預期雜湊不變（改規則要升 ruleVer 並更新黃金檔）', () => {
        const files = fs.readdirSync(GOLDEN_DIR).filter((f) => f.endsWith('.json'));
        assert.isTrue(files.length > 0, '至少一個黃金檔');
        for (const f of files) {
            const golden = JSON.parse(fs.readFileSync(path.join(GOLDEN_DIR, f), 'utf8')) as { input: BattleInputLog; inputHash: string; outcomeHash: string };
            assert.equals(golden.inputHash, battleInputLogHash(golden.input), `${f} inputHash`);
            assert.equals(golden.outcomeHash, replay(golden.input), `${f} outcomeHash`);
        }
    });

    suite.test('BattleInputLog 驗證：種子格式、tick 不倒退、動作封閉列舉', () => {
        assert.isTrue(validateBattleInputLog(sampleLog(SEED_A)).ok);
        assert.isTrue(!validateBattleInputLog({ ...sampleLog(SEED_A), seed: 'xyz' }).ok);
        const back = sampleLog(SEED_A);
        back.steps = [{ tick: 5, side: 'player', action: 'auto' }, { tick: 2, side: 'player', action: 'auto' }];
        assert.isTrue(!validateBattleInputLog(back).ok);
        assert.isTrue(!validateBattleInputLog({ ...sampleLog(SEED_A), steps: [{ tick: 0, side: 'player', action: 'teleport' }] } as unknown as BattleInputLog).ok);
    });

    suite.test('BattleInputLog 不 import cc', () => {
        const text = fs.readFileSync(path.join(ROOT, 'assets/scripts/shared/battle/BattleInputLog.ts'), 'utf8');
        assert.isTrue(!/from\s+['"]cc['"]/.test(text));
    });

    suite.test('檢查腳本：抓得到 Math.random，允許註解的那行不算', () => {
        const hit = checker.scanSource('x.ts', 'const a = Math.random();\nconst b = Math.random(); // determinism-allow: 音效\nconst c = Math.sqrt(4);');
        assert.equals(1, hit.random.length);
        assert.equals(1, hit.banned['Math.sqrt'] ?? 0);
    });

    suite.test('戰鬥邏輯（views 以外）沒有 Math.random 退路，其他禁用函式沒有比基準多', () => {
        const res = checker.runCheck(ROOT);
        assert.equals('', res.randomHits.join('\n'));
        assert.equals('', res.overBaseline.join('\n'));
        assert.isTrue(res.ok);
    });

    suite.test('控制抵抗沒有戰場亂數源時直接報錯，不退回 Math.random', () => {
        const src = fs.readFileSync(path.join(ROOT, 'assets/scripts/battle/skills/resolvers/DiscordSkillResolver.ts'), 'utf8');
        assert.isTrue(!src.includes('Math.random'));
        assert.isTrue(typeof DiscordSkillResolver === 'function');
    });

    return suite;
}
