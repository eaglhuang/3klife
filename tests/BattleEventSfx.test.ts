/**
 * BattleEventSfx — 戰中事件音效表（PROG-2-11090）
 *
 * 覆蓋：表解析（丟棄未知 cue、預設值、音量範圍排序）、表內事件名都是真的 EVENT_NAMES、
 * 表內 cue 的 clip 都有音檔、同一事件節流、音量隨機範圍。
 *
 * Unity 對照：EditMode 測試資料表（ScriptableObject）引用與 AudioSource cooldown。
 */
import * as fs from 'fs';
import * as path from 'path';
import {
    BATTLE_AUDIO_CUE,
    BATTLE_AUDIO_CLIP_MAP,
} from '../assets/scripts/battle/shared/BattleAudio';
import {
    BattleEventSfxThrottle,
    parseBattleEventSfxConfig,
    pickEventSfxVolume,
} from '../assets/scripts/battle/shared/BattleEventSfx';
import { EVENT_NAMES } from '../assets/scripts/core/config/Constants';
import { assert, TestSuite } from './TestRunner';

const ROOT = path.join(__dirname, '..');
const CLIP_DIR = path.join(ROOT, 'assets', 'bundles', 'audio', 'clips');
const TABLE_PATH = path.join(ROOT, 'assets', 'resources', 'data', 'battle-event-sfx.json');

function clipFileExists(clip: string): boolean {
    return ['.mp3', '.ogg', '.wav'].some((ext) => fs.existsSync(path.join(CLIP_DIR, clip + ext)));
}

function loadRealTable(): unknown {
    return JSON.parse(fs.readFileSync(TABLE_PATH, 'utf-8'));
}

export function createBattleEventSfxSuite(): TestSuite {
    const suite = new TestSuite('BattleEventSfx (戰中事件音效表 PROG-2-11090)');

    suite.test('解析：認得的 cue 保留，未知 cue 丟棄，音量範圍排序並夾在 0~1', () => {
        const table = parseBattleEventSfxConfig({
            events: {
                'last-spurt-entered': { cue: BATTLE_AUDIO_CUE.lastSpurt, volume: [0.9, 0.2], throttleMs: 500 },
                'general-captured': { cue: 'no-such-cue', volume: [0.5, 0.5] },
                'stage-salvage-gained': 'not-an-object',
            },
        });
        assert.equals(1, Object.keys(table).length);
        const entry = table['last-spurt-entered'];
        assert.equals(BATTLE_AUDIO_CUE.lastSpurt, entry.cue);
        assert.equals(0.2, entry.volume[0]);
        assert.equals(0.9, entry.volume[1]);
        assert.equals(500, entry.throttleMs);
    });

    suite.test('解析：缺欄位用預設值（音量 0.6、節流 300ms），非物件設定回空表', () => {
        const table = parseBattleEventSfxConfig({ events: { 'kin-rescue-triggered': { cue: BATTLE_AUDIO_CUE.kinRescue } } });
        assert.equals(0.6, table['kin-rescue-triggered'].volume[0]);
        assert.equals(0.6, table['kin-rescue-triggered'].volume[1]);
        assert.equals(300, table['kin-rescue-triggered'].throttleMs);
        assert.equals(0, Object.keys(parseBattleEventSfxConfig(null)).length);
        assert.equals(0, Object.keys(parseBattleEventSfxConfig({ events: 3 })).length);
    });

    suite.test('真實資料表：每個事件名都是 EVENT_NAMES 裡的真事件，且 cue 全部解析得到', () => {
        const raw = loadRealTable() as { events: Record<string, unknown> };
        const realEvents = new Set<string>(Object.values(EVENT_NAMES));
        const parsed = parseBattleEventSfxConfig(raw);
        assert.equals(Object.keys(raw.events).length, Object.keys(parsed).length);
        for (const eventName of Object.keys(parsed)) {
            assert.isTrue(realEvents.has(eventName), `事件名不存在：${eventName}`);
        }
    });

    suite.test('真實資料表：合攻、生死相隨、最後衝刺、主將被擒四件大事都有對應音效', () => {
        const parsed = parseBattleEventSfxConfig(loadRealTable());
        const majorEvents: Array<[string, string]> = [
            [EVENT_NAMES.KinComboAttack, BATTLE_AUDIO_CUE.kinCombo],
            [EVENT_NAMES.KinRescue, BATTLE_AUDIO_CUE.kinRescue],
            [EVENT_NAMES.LastSpurtEntered, BATTLE_AUDIO_CUE.lastSpurt],
            [EVENT_NAMES.GeneralCaptured, BATTLE_AUDIO_CUE.generalCaptured],
        ];
        for (const [eventName, cue] of majorEvents) {
            assert.isTrue(!!parsed[eventName], `缺音效：${eventName}`);
            assert.equals(cue, parsed[eventName].cue);
        }
    });

    suite.test('真實資料表：每個 cue 的 clip 都有音檔（音效鍵缺漏或拼錯時先擋下）', () => {
        const parsed = parseBattleEventSfxConfig(loadRealTable());
        for (const [eventName, entry] of Object.entries(parsed)) {
            const clip = BATTLE_AUDIO_CLIP_MAP[entry.cue];
            assert.isTrue(!!clip, `cue 無 clip 對應：${entry.cue}（事件 ${eventName}）`);
            assert.isTrue(clipFileExists(clip), `音檔不存在：${clip}（事件 ${eventName}）`);
        }
    });

    suite.test('節流：同一事件窗口內第二次不播，窗口過後再播；不同事件互不影響', () => {
        const throttle = new BattleEventSfxThrottle();
        assert.isTrue(throttle.shouldPlay('last-spurt-entered', 1000, 300));
        assert.isFalse(throttle.shouldPlay('last-spurt-entered', 1100, 300));
        assert.isTrue(throttle.shouldPlay('general-captured', 1100, 300));
        assert.isTrue(throttle.shouldPlay('last-spurt-entered', 1300, 300));
        throttle.reset();
        assert.isTrue(throttle.shouldPlay('last-spurt-entered', 1150, 300));
    });

    suite.test('音量：隨機值落在 [最小,最大] 內，rand=0 取最小、rand=1 取最大', () => {
        const entry = { cue: BATTLE_AUDIO_CUE.lastSpurt, volume: [0.5, 0.7] as [number, number], throttleMs: 0 };
        assert.equals(0.5, pickEventSfxVolume(entry, () => 0));
        assert.isTrue(Math.abs(pickEventSfxVolume(entry, () => 1) - 0.7) < 1e-9);
        const mid = pickEventSfxVolume(entry, () => 0.5);
        assert.isTrue(mid >= 0.5 && mid <= 0.7);
    });

    return suite;
}
