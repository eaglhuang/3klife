import { TroopType } from '../assets/scripts/core/config/Constants';
import {
    BATTLE_AUDIO_CUE,
    BATTLE_AUDIO_CLIP_MAP,
    resolveBattleUnitAttackSfxKey,
    BATTLE_AUDIO_GATE_KEY,
    battleSfxThrottle,
} from '../assets/scripts/battle/shared/BattleAudio';
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';

// PROG-2-10459：每個 cue 的 clip 必須真的有音檔（音效鍵缺漏或拼錯時這裡會先擋下）
const CLIP_DIR = path.join(__dirname, '..', 'assets', 'bundles', 'audio', 'clips');
function clipFileExists(clip: string): boolean {
    return ['.mp3', '.ogg', '.wav'].some((ext) => fs.existsSync(path.join(CLIP_DIR, clip + ext)));
}

export function createBattleAudioSuite(): TestSuite {
    const suite = new TestSuite('BattleAudio');

    suite.test('既有 cue 行為不變：受擊=hurt、夜襲受擊=thunder、攻擊=weapon', () => {
        assert.equals('hurt', BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.unitHitCommon]);
        assert.equals('thunder', BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.unitHitSecondary]);
        assert.equals('weapon', BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.unitAttackCommon]);
        // PROG-2-9580：騎兵攻擊改用專屬馬蹄聲 hoof_gallop（原 footstep 和移動同檔被節流吃掉）；槍兵突刺 bite、盾兵盾擊 shield
        assert.equals('hoof_gallop', BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.unitAttackPrimary]);
        assert.equals('bite', BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.unitAttackThrust]);
        assert.equals('shield', BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.unitAttackShield]);
    });

    suite.test('新 cue 對到正確音檔', () => {
        assert.equals('footstep', BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.unitMove]);
        assert.equals('start', BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.unitDeploy]);
        assert.equals('die', BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.unitDie]);
        assert.equals('heal', BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.unitHeal]);
        assert.equals('buff', BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.buffGained]);
        assert.equals('wave', BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.unitDodge]);
        assert.equals('boom', BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.critHit]);
        assert.equals('boom', BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.fortressDamaged]);
        assert.equals('shield', BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.shieldBlock]);
    });

    suite.test('每個 cue 都有對應 clip（無遺漏）', () => {
        for (const cue of Object.values(BATTLE_AUDIO_CUE)) {
            assert.isTrue(typeof BATTLE_AUDIO_CLIP_MAP[cue] === 'string' && BATTLE_AUDIO_CLIP_MAP[cue].length > 0, `cue ${cue} 缺 clip`);
        }
    });

    suite.test('PROG-2-10459：每個 cue 的 clip 都有實際音檔（mp3／ogg／wav 擇一）', () => {
        const missing = Object.values(BATTLE_AUDIO_CUE).filter((cue) => !clipFileExists(BATTLE_AUDIO_CLIP_MAP[cue]));
        assert.equals(0, missing.length, `缺音檔的 cue：${missing.map((c) => `${c}→${BATTLE_AUDIO_CLIP_MAP[c]}`).join('、')}`);
    });

    suite.test('PROG-2-10459：減益格／減益狀態鍵 debuff-gained 有音檔，且與增益 buff-gained 不同音', () => {
        const debuff = BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.debuffGained];
        assert.isTrue(clipFileExists(debuff), `debuff-gained 缺音檔：${debuff}`);
        assert.isTrue(debuff !== BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.buffGained], '減益與增益不可同音');
    });

    suite.test('騎兵攻擊走 primary，其餘兵種走 common（見 AttackSfxMapping.test）', () => {
        assert.equals(BATTLE_AUDIO_CUE.unitAttackPrimary, resolveBattleUnitAttackSfxKey(TroopType.Cavalry));
        assert.equals(BATTLE_AUDIO_CUE.unitAttackCommon, resolveBattleUnitAttackSfxKey(TroopType.Infantry));
        assert.equals(BATTLE_AUDIO_CUE.unitAttackThrust, resolveBattleUnitAttackSfxKey(TroopType.Pikeman));
        assert.equals(BATTLE_AUDIO_CUE.unitAttackShield, resolveBattleUnitAttackSfxKey(TroopType.Shield));
    });

    suite.test('格子增益生成音改用 tactic_heal_sparkle（有音檔），與回合開始 light 不同音；回合開始仍為 light', () => {
        const spawned = BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.tileBuffSpawned];
        assert.equals('tactic_heal_sparkle', spawned);
        assert.isTrue(clipFileExists(spawned), `${spawned} 缺音檔`);
        assert.equals('light', BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.turnPlayerStart]);
        assert.isTrue(spawned !== BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.turnPlayerStart], '格子生成音不可與回合開始同音');
    });

    suite.test('劍普攻與步兵刀音共用 sfx_atk_blade，但節流鍵獨立：同 60ms 內兩者都放行', () => {
        const swordCue = BATTLE_AUDIO_CUE.generalAttackSword;
        const swordClip = BATTLE_AUDIO_CLIP_MAP[swordCue];
        assert.equals('sfx_atk_blade', swordClip);
        const swordKey = BATTLE_AUDIO_GATE_KEY[swordCue];
        assert.isTrue(typeof swordKey === 'string' && swordKey !== swordClip, '劍普攻須有獨立節流鍵，不可與音檔名共用');
        // 其他 cue 不另列節流鍵，沿用音檔名
        assert.isTrue(BATTLE_AUDIO_GATE_KEY[BATTLE_AUDIO_CUE.generalAttackBlade] === undefined, '刀普攻不應另列節流鍵');

        battleSfxThrottle.reset();
        const t = 100000;
        assert.isTrue(battleSfxThrottle.allow(swordClip, t), '步兵刀音先播應放行');
        assert.isFalse(battleSfxThrottle.allow(swordClip, t + 10), '同音檔同窗內第二聲應被節流（既有行為）');
        assert.isTrue(battleSfxThrottle.allow(swordKey as string, t + 10), '劍普攻用獨立鍵，不被步兵刀音吃掉');
        assert.isFalse(battleSfxThrottle.allow(swordKey as string, t + 20), '劍普攻自己的鍵在窗內仍節流');
        battleSfxThrottle.reset();
    });

    suite.test('主將閃避與小兵落空一樣會播閃避音（前三場手感盤點）', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'battle', 'views', 'BattleUIBridge.ts'), 'utf8');
        const block = src.slice(src.indexOf('general-dodge:${data.faction}'), src.indexOf('general-dodge end'));
        assert.isTrue(block.includes('playBattleAudio(BATTLE_AUDIO_CUE.unitDodge)'), '主將閃避缺閃避音');
    });

    return suite;
}
