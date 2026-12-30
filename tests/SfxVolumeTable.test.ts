/**
 * SfxVolumeTable — 音效音量表（PROG-2-11106）
 *
 * 覆蓋：
 * 1. 解析：音量夾在 0～1，非數字與空鍵略過，defaultClip 缺值用備援。
 * 2. 查表：cue 沒列回 undefined（呼叫端決定）；clip 沒列用 defaultClip。
 * 3. 正式資料 data/sfx-volume.json：cue 鍵都是 BATTLE_AUDIO_CUE 的合法值，boom／thunder 不超過 0.5。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    FALLBACK_SFX_VOLUME_TABLE,
    parseSfxVolumeTable,
    sfxClipVolume,
    sfxCueVolume,
    sfxListedClipVolume,
    setSfxVolumeTable,
} from '../assets/scripts/core/config/SfxVolumeTable';
import { BATTLE_AUDIO_CUE } from '../assets/scripts/battle/shared/BattleAudio';
import { ultCutinCueVolume } from '../assets/scripts/battle/shared/UltSfx';

function loadRealTable() {
    const raw = JSON.parse(readFileSync(join(__dirname, '../assets/resources/data/sfx-volume.json'), 'utf8'));
    return parseSfxVolumeTable(raw);
}

export function createSfxVolumeTableSuite(): TestSuite {
    const suite = new TestSuite('SfxVolumeTable (音效音量表 PROG-2-11106)');

    suite.test('parse：音量夾在 0～1，非數字略過', () => {
        const t = parseSfxVolumeTable({
            cue: { a: 2, b: -1, c: 'x', d: 0.4 },
            clip: { boom: 0.5, nope: null },
            defaultClip: 0.7,
        });
        assert.isTrue(t.cue.a === 1 && t.cue.b === 0 && t.cue.d === 0.4 && !('c' in t.cue), 'cue 夾值或略過錯誤');
        assert.isTrue(t.clip.boom === 0.5 && !('nope' in t.clip), 'clip 略過錯誤');
        assert.isTrue(t.defaultClip === 0.7, 'defaultClip 讀取錯誤');
    });

    suite.test('parse：空物件或壞資料用備援', () => {
        const t = parseSfxVolumeTable(null);
        assert.isTrue(Object.keys(t.cue).length === 0 && Object.keys(t.clip).length === 0, '空資料應無條目');
        assert.isTrue(t.defaultClip === FALLBACK_SFX_VOLUME_TABLE.defaultClip, 'defaultClip 應退備援');
    });

    suite.test('查表：cue 沒列回 undefined；clip 沒列用 defaultClip', () => {
        setSfxVolumeTable(parseSfxVolumeTable({ cue: { 'crit-hit': 0.5 }, clip: { boom: 0.5 }, defaultClip: 0.7 }));
        assert.isTrue(sfxCueVolume('crit-hit') === 0.5, 'cue 應命中');
        assert.isTrue(sfxCueVolume('unit-die') === undefined, '未列 cue 應回 undefined');
        assert.isTrue(sfxClipVolume('boom') === 0.5, 'clip 應命中');
        assert.isTrue(sfxClipVolume('skill0') === 0.7, '未列 clip 應用 defaultClip');
        setSfxVolumeTable(FALLBACK_SFX_VOLUME_TABLE);
        assert.isTrue(sfxCueVolume('crit-hit') === undefined, '還原備援後 cue 應清空');
    });

    suite.test('正式資料：cue 鍵皆為 BATTLE_AUDIO_CUE 合法值', () => {
        const valid = new Set<string>(Object.values(BATTLE_AUDIO_CUE));
        const t = loadRealTable();
        const keys = Object.keys(t.cue);
        assert.isTrue(keys.length > 0, 'sfx-volume.json 的 cue 不可為空');
        for (const k of keys) assert.isTrue(valid.has(k), `cue 鍵不合法：${k}`);
    });

    suite.test('正式資料：boom／thunder 音量不超過 0.5（峰值過 0 dBFS）', () => {
        const t = loadRealTable();
        assert.isTrue((t.clip.boom ?? 1) <= 0.5, 'boom 過大');
        assert.isTrue((t.clip.thunder ?? 1) <= 0.5, 'thunder 過大');
        assert.isTrue(t.cue['crit-hit'] <= 0.6 && t.cue['fortress-damaged'] <= 0.5 && t.cue['unit-hit-secondary'] <= 0.5,
            '暴擊 cue 應不超過 0.6，要塞／夜襲不超過 0.5');
        assert.isTrue((t.cue['turn-enemy-start'] ?? 1) <= 0.5, '敵方回合橫幅 cue 應不超過 0.5');
    });

    suite.test('奧義 cut-in：boom／thunder 依音量表 0.5；未列的 clip 維持 1', () => {
        setSfxVolumeTable(loadRealTable());
        assert.isTrue(ultCutinCueVolume('boom') === 0.5, 'cut-in boom 應為 0.5');
        assert.isTrue(ultCutinCueVolume('thunder') === 0.5, 'cut-in thunder 應為 0.5');
        assert.isTrue(ultCutinCueVolume('sfx_not_listed_clip') === 1, '未列 clip 應維持 1');
        assert.isTrue(sfxListedClipVolume('sfx_not_listed_clip') === undefined, '未列 clip 查表應為 undefined');
        setSfxVolumeTable(FALLBACK_SFX_VOLUME_TABLE);
        assert.isTrue(ultCutinCueVolume('boom') === 1, '備援表下 cut-in boom 應回 1（同修正前）');
    });

    return suite;
}
