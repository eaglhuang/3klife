// @spec-source → 虎符爽感（只動演出）：部署爆發依外框階、R／SR 戰法小閃現；PROG-2-10881、PROG-2-1861
/**
 * TallyJuice.test.ts — 虎符爽感純決策的 headless 測試。
 *
 * 鎖住：外框階越高部署爆發越大、光芒越多；色取自主題 frameTiers.tint；卡面品階＋星級查外框階；
 * SSR／UR 閃現的時序與大小完全不變；R／SR 閃現較小、較短，且不回傳 SSR／UR 的資料（不改 tacticFlashOf）。
 */
import { assert, TestSuite } from './TestRunner';
import themeJson from '../assets/resources/ui-spec/tiger-tally-card-theme.json';
import { TALLY_FRAME_TIER_IDS } from '../assets/scripts/core/systems/TallyFrameTier';
import { TIGER_TALLY_SPEC_TACTICS } from '../assets/scripts/core/config/TigerTallySpecTactics';
import { TACTIC_FLASH_TIMING, tallyTacticOf, tacticFlashOf } from '../assets/scripts/battle/shared/TacticVfxHooks';
import {
    TALLY_SMALL_FLASH_SCALE,
    TALLY_SMALL_FLASH_TIMING,
    tacticFlashStyleOf,
    tacticSmallFlashOf,
    tallyDeployBurstOf,
    tallyDeployBurstOfQuality,
    tallyFrameOfCard,
} from '../assets/scripts/battle/shared/TallyJuice';

const EPS = 1e-9;
const totalSec = (t: { slideIn: number; hold: number; fadeOut: number }): number => t.slideIn + t.hold + t.fadeOut;

export function createTallyJuiceSuite(): TestSuite {
    const suite = new TestSuite('TallyJuice (虎符爽感：部署爆發與 R/SR 閃現)');

    suite.test('部署爆發：外框階越高，大小與光芒數逐階遞增', () => {
        const bursts = TALLY_FRAME_TIER_IDS.map((id) => tallyDeployBurstOf(id));
        for (let i = 1; i < bursts.length; i++) {
            assert.isTrue(bursts[i].scale > bursts[i - 1].scale);
            assert.isTrue(bursts[i].rays > bursts[i - 1].rays);
        }
    });

    suite.test('部署爆發：白階最小（0.8、6 光芒），彩階最大（1.4、18 光芒）', () => {
        const white = tallyDeployBurstOf('white');
        const rainbow = tallyDeployBurstOf('rainbow');
        assert.isTrue(Math.abs(white.scale - 0.8) < EPS);
        assert.equals(6, white.rays);
        assert.isTrue(Math.abs(rainbow.scale - 1.4) < EPS);
        assert.equals(18, rainbow.rays);
    });

    suite.test('部署爆發：爆發色取自主題外框 tint（RGB，不含 alpha）', () => {
        const theme = themeJson as unknown as { frameTiers: Record<string, { tint: number[] }> };
        for (const id of TALLY_FRAME_TIER_IDS) {
            const t = theme.frameTiers[id].tint;
            assert.equals(JSON.stringify([t[0], t[1], t[2]]), JSON.stringify(tallyDeployBurstOf(id).tint));
        }
    });

    suite.test('卡面品階＋星級 → 外框階（取主題 frameTierRules）', () => {
        assert.equals('white', tallyFrameOfCard('R', 1));
        assert.equals('green', tallyFrameOfCard('R', 3));
        assert.equals('gold', tallyFrameOfCard('SSR', 5));
        assert.equals('red', tallyFrameOfCard('UR', 1));
        assert.equals('rainbow', tallyFrameOfCard('UR', 5));
    });

    suite.test('持有卡品質 → 部署爆發：LR 併入 UR；查不到品質不出爆發', () => {
        assert.equals(null, tallyDeployBurstOfQuality(undefined, 1));
        assert.equals(null, tallyDeployBurstOfQuality('X', 1));
        const lr = tallyDeployBurstOfQuality('LR', 5);
        assert.isTrue(lr !== null);
        assert.equals(JSON.stringify(tallyDeployBurstOf('rainbow')), JSON.stringify(lr));
    });

    suite.test('SSR／UR 閃現維持原時序與大小（與改動前相同）', () => {
        for (const q of ['SSR', 'UR']) {
            const style = tacticFlashStyleOf(q);
            assert.equals(1, style.scale);
            assert.isTrue(style.timing === TACTIC_FLASH_TIMING);
        }
    });

    suite.test('R／SR 閃現較小且較短，總長小於 SSR／UR', () => {
        for (const q of ['R', 'SR']) {
            const style = tacticFlashStyleOf(q);
            assert.isTrue(style.scale < 1);
            assert.isTrue(style.scale === TALLY_SMALL_FLASH_SCALE);
            assert.isTrue(style.timing === TALLY_SMALL_FLASH_TIMING);
            assert.isTrue(totalSec(style.timing) < totalSec(TACTIC_FLASH_TIMING));
        }
    });

    suite.test('R／SR 小閃現只給 R／SR 戰法；SSR／UR 與未知戰法回 null（tacticFlashOf 不變）', () => {
        const rRow = TIGER_TALLY_SPEC_TACTICS.find((row) => tallyTacticOf(row.battleSkillId)?.quality === 'R');
        const srRow = TIGER_TALLY_SPEC_TACTICS.find((row) => tallyTacticOf(row.battleSkillId)?.quality === 'SR');
        assert.isTrue(rRow !== undefined);
        assert.isTrue(srRow !== undefined);
        const r = tacticSmallFlashOf(rRow!.battleSkillId, 'player');
        assert.equals('R', r!.quality);
        assert.equals('player', r!.side);
        assert.equals(rRow!.tallyName, r!.caption);
        assert.equals('SR', tacticSmallFlashOf(srRow!.battleSkillId, 'enemy')!.quality);
        const ssr = TIGER_TALLY_SPEC_TACTICS.find((row) => row.quality === 'SSR');
        assert.equals(null, tacticSmallFlashOf(ssr!.battleSkillId, 'player'));
        assert.equals(null, tacticSmallFlashOf('not-a-skill', 'player'));
        // SSR 仍走原本的 tacticFlashOf；R 不會因為新函式而變成大閃現
        assert.isTrue(tacticFlashOf(ssr!.battleSkillId, 'player') !== null);
        assert.equals(null, tacticFlashOf(rRow!.battleSkillId, 'player'));
    });

    return suite;
}
