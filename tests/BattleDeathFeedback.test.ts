/**
 * BattleDeathFeedback.test.ts — 陣亡回饋（PROG-2-10763）
 *
 * 鎖住：
 * - 主將（化身）倒下用獨立 cue generalDie，沿用既有 boom 音檔、hit-heavy 類別，與小兵 die 分開；
 * - BattleUIBridge 依 isGeneralAvatarUnitId 分流死亡音效；
 * - 致命一擊仍走畫面震動（不再被 lethal 排除），身體抖動仍不做（避免與 fall 疊亂）。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { BATTLE_AUDIO_CLIP_MAP, BATTLE_AUDIO_CUE, BATTLE_AUDIO_CUE_CATEGORY } from '../assets/scripts/battle/shared/BattleAudio';

const root = join(__dirname, '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

export function createBattleDeathFeedbackSuite(): TestSuite {
    const suite = new TestSuite('BattleDeathFeedback');

    suite.test('主將倒下 cue 存在，沿用 boom 音檔且與小兵 die 音檔不同', () => {
        const general: string = BATTLE_AUDIO_CUE.generalDie;
        const unit: string = BATTLE_AUDIO_CUE.unitDie;
        assert.isTrue(general !== unit, 'generalDie 與 unitDie 不可相同');
        assert.isTrue(BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.generalDie] === 'boom', '主將倒下應沿用 boom');
        assert.isTrue(BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.unitDie] === 'die', '小兵倒下仍為 die');
    });

    suite.test('主將倒下音效類別為 hit-heavy（與小兵倒下同一重擊群）', () => {
        assert.isTrue(BATTLE_AUDIO_CUE_CATEGORY[BATTLE_AUDIO_CUE.generalDie] === 'hit-heavy', 'generalDie 類別應為 hit-heavy');
    });

    suite.test('BattleUIBridge 依單位是否為主將分流死亡音效', () => {
        const src = read('assets/scripts/battle/views/BattleUIBridge.ts');
        assert.isTrue(src.includes('isGeneralAvatarUnitId(data.unitId) ? BATTLE_AUDIO_CUE.generalDie : BATTLE_AUDIO_CUE.unitDie'), '死亡音效未依主將分流');
    });

    suite.test('致命一擊不再被排除於畫面震動之外（UnitRenderer 不得再 if (!lethal) 包住震動）', () => {
        const src = read('assets/scripts/battle/views/UnitRenderer.ts');
        assert.isTrue(!src.includes('if (!opts?.lethal) this.playHitScreenShake'), '致命一擊仍被排除於畫面震動之外');
        assert.isTrue(src.includes('this.playHitScreenShake(hitKind, opts?.heavy === true);'), '缺少致命一擊的畫面震動呼叫');
        assert.isTrue(src.includes('this.playHitScreenShake(generalKind, opts?.heavy === true);'), '主將致命一擊缺少畫面震動呼叫');
    });

    suite.test('受擊者已自 state 移除（致命）時仍震畫面：不得在 defenderUnit 為空時直接 return 而略過震動', () => {
        const src = read('assets/scripts/battle/views/UnitRenderer.ts');
        assert.isTrue(!src.includes('if (!defenderNode || !defenderUnit) return;'), '受擊者已移除時仍會直接 return，致命震動永遠不出');
        assert.isTrue(src.includes('if (!defenderUnit) {\n      this.playHitScreenShake('), '受擊者已移除分支缺少畫面震動呼叫');
    });

    return suite;
}
