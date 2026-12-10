/**
 * GeneralDodgeSfx.test.ts — 主將閃避音效（PROG-2-10671）：閃避音鍵值在 battle-audio-layers.json 的 dodge 區塊，
 * 主將被閃避時播閃避音＋攻擊方出手音（依兵種／武器）；主將受擊的攻擊音也依攻擊方兵種。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { DEFAULT_BATTLE_AUDIO_LAYERS, parseBattleAudioLayersConfig, pickGeneralDodgeSfx } from '../assets/scripts/battle/shared/BattleAudioLayers';
import { TestSuite, assert } from './TestRunner';

const bridge = readFileSync(join(__dirname, '../assets/scripts/battle/views/BattleUIBridge.ts'), 'utf8');
const layersJson = JSON.parse(readFileSync(join(__dirname, '../assets/resources/data/battle-audio-layers.json'), 'utf8'));

const same = (a: unknown, b: unknown): void => assert.equals(JSON.stringify(a), JSON.stringify(b));

export function createGeneralDodgeSfxSuite(): TestSuite {
    const suite = new TestSuite('GeneralDodgeSfx');

    suite.test('dodge 區塊缺漏時用預設（wave），JSON 與預設一致', () => {
        assert.equals('wave', DEFAULT_BATTLE_AUDIO_LAYERS.dodge.clips[0]);
        same(DEFAULT_BATTLE_AUDIO_LAYERS.dodge.clips, parseBattleAudioLayersConfig({}).dodge.clips);
        same(DEFAULT_BATTLE_AUDIO_LAYERS.dodge.clips, layersJson.dodge.clips);
        same(DEFAULT_BATTLE_AUDIO_LAYERS.dodge.volume, layersJson.dodge.volume);
    });

    suite.test('dodge 區塊可由資料檔覆寫 clip 與音量', () => {
        const cfg = parseBattleAudioLayersConfig({ dodge: { clips: ['hurt'], volume: [0.3, 0.4] } });
        same(['hurt'], cfg.dodge.clips);
        same([0.3, 0.4], cfg.dodge.volume);
    });

    suite.test('pickGeneralDodgeSfx 依亂數挑 clip 與音量；清單空回 null', () => {
        const cfg = parseBattleAudioLayersConfig({ dodge: { clips: ['wave', 'hurt'], volume: [0.6, 0.8] } });
        const low = pickGeneralDodgeSfx(cfg, () => 0);
        const high = pickGeneralDodgeSfx(cfg, () => 0.999);
        assert.equals('wave', low!.clip);
        assert.equals('hurt', high!.clip);
        assert.isTrue(Math.abs(low!.volume - 0.6) < 1e-9, `低端音量應為 0.6，實際 ${low!.volume}`);
        assert.isTrue(high!.volume > 0.79 && high!.volume <= 0.8, `高端音量應接近 0.8，實際 ${high!.volume}`);
        // 解析時清單空會退回預設，所以空清單直接測選檔函式
        const empty = { ...cfg, dodge: { clips: [] as string[], volume: [0.6, 0.8] as [number, number] } };
        assert.equals(null, pickGeneralDodgeSfx(empty, () => 0));
    });

    suite.test('接線：主將閃避區塊播攻擊方出手音與閃避音', () => {
        const dodgeStart = bridge.indexOf('[BattleUIBridge][CombatVisual] general-dodge start');
        const block = bridge.slice(Math.max(0, dodgeStart - 900), dodgeStart);
        assert.isTrue(/playBattleAudio\(this\._attackSfxKeyOf\(data\.attackerId, dodgeAttacker\.type\)\)/.test(block), '閃避需播攻擊方出手音（依兵種）');
        assert.isTrue(/playGeneralDodgeSfx\(\)/.test(block), '閃避需播主將閃避音');
    });

    suite.test('接線：主將受擊的攻擊音依攻擊方兵種（_attackSfxKeyOf），不再固定通用 weapon', () => {
        assert.isTrue(/this\._scheduleBattleAudio\(this\._attackSfxKeyOf\(data\.attackerId, attackerUnit\.type\)\)/.test(bridge), '主將受擊攻擊音應改走 _attackSfxKeyOf');
    });

    return suite;
}
