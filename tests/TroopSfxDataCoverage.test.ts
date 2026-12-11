// 兵種音效資料檢查：每個兵種的攻擊／受擊／陣亡／移動四類音效都有設定，且指到 assets/bundles/audio/clips 內存在的音檔。
import * as fs from 'fs';
import * as path from 'path';
import { TroopType } from '../assets/scripts/shared/CommonEnums';
import { attackSfxFor } from '../assets/scripts/battle/shared/AttackSfxMapping';
import { attackStyleFor } from '../assets/scripts/battle/shared/AttackStyle';
import { BATTLE_AUDIO_CUE, BATTLE_AUDIO_CLIP_MAP, resolveBattleUnitHitSfxKey } from '../assets/scripts/battle/shared/BattleAudio';
import {
    DEFAULT_BATTLE_AUDIO_LAYERS as CFG,
    createHitSfxState,
    footstepClipFor,
    pickHitSfx,
    resolveClipName,
    resolveHitTier,
} from '../assets/scripts/battle/shared/BattleAudioLayers';
import { TestSuite, assert } from './TestRunner';

const CLIP_DIR = path.resolve(__dirname, '../assets/bundles/audio/clips');
const AUDIO_EXT = ['.mp3', '.ogg', '.wav'];

/** 音檔是否存在（clip 名稱＝檔名去副檔名）。 */
function clipFileExists(clip: string): boolean {
    return AUDIO_EXT.some(ext => fs.existsSync(path.join(CLIP_DIR, clip + ext)));
}

const ALL_TROOPS = Object.values(TroopType) as string[];

export function createTroopSfxDataCoverageSuite(): TestSuite {
    const suite = new TestSuite('TroopSfxDataCoverage');

    suite.test('兵種清單與音效設定：八個兵種全部列入（不漏兵種）', () => {
        assert.equals(8, ALL_TROOPS.length);
    });

    suite.test('攻擊：每個兵種的出手音鍵都有 clip 對照，且攻擊層的每個音檔都存在', () => {
        for (const t of ALL_TROOPS) {
            const key = attackSfxFor(t);
            const cueClip = BATTLE_AUDIO_CLIP_MAP[key];
            assert.isTrue(!!cueClip, `${t} 攻擊鍵 ${key} 缺 clip 對照`);
            const clips = CFG.attack.clips[key];
            assert.isTrue(Array.isArray(clips) && clips.length > 0, `${t} 攻擊鍵 ${key} 缺攻擊層設定`);
            for (const raw of clips) {
                const name = resolveClipName(raw, CFG);
                assert.isTrue(clipFileExists(name), `${t} 攻擊音檔不存在：${name}`);
            }
            assert.isTrue(!!CFG.attack.volume[key], `${t} 攻擊鍵 ${key} 缺音量範圍`);
        }
    });

    suite.test('受擊：每個兵種的受擊輕擊、重擊、擋下、致命與攻擊風格受擊音檔都存在', () => {
        const hurt = BATTLE_AUDIO_CLIP_MAP[resolveBattleUnitHitSfxKey()];
        assert.isTrue(clipFileExists(hurt), `通用受擊音檔不存在：${hurt}`);
        for (const t of ALL_TROOPS) {
            const style = attackStyleFor(t);
            const styled = CFG.hit.byStyle[style as keyof typeof CFG.hit.byStyle];
            assert.isTrue(!!styled, `${t} 攻擊風格 ${style} 缺受擊 byStyle 設定`);
            for (const raw of styled.clips) {
                assert.isTrue(clipFileExists(resolveClipName(raw, CFG)), `${t} 受擊 byStyle(${style}) 音檔不存在：${raw}`);
            }
            for (const tier of ['light', 'heavy', 'block', 'lethal'] as const) {
                const picked = pickHitSfx(tier, CFG, () => 0, createHitSfxState(), style);
                assert.isTrue(clipFileExists(picked.clip), `${t} 受擊 ${tier} 音檔不存在：${picked.clip}`);
            }
        }
    });

    suite.test('陣亡：倒地音（unit-die）對照的音檔存在，所有兵種共用', () => {
        const clip = BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.unitDie];
        assert.isTrue(!!clip, 'unit-die 缺 clip 對照');
        assert.isTrue(clipFileExists(clip), `倒地音檔不存在：${clip}`);
    });

    suite.test('移動：每個兵種的腳步音都有設定；沒設定的（水軍）退回 unit-move 對照，且檔案存在', () => {
        const fallbackClip = BATTLE_AUDIO_CLIP_MAP[BATTLE_AUDIO_CUE.unitMove];
        assert.isTrue(clipFileExists(fallbackClip), `移動後備音檔不存在：${fallbackClip}`);
        for (const t of ALL_TROOPS) {
            const clip = footstepClipFor(t, CFG);
            if (clip === null) {
                // 水軍刻意不設腳步（見 BattleAudioLayers.footstepClipFor），由呼叫端退回 unit-move
                assert.equals(TroopType.Navy, t, `${t} 缺腳步設定`);
                continue;
            }
            assert.isTrue(clipFileExists(clip), `${t} 腳步音檔不存在：${clip}`);
        }
    });

    suite.test('設定檔本體：battle-audio-layers.json 內引用的攻擊、受擊、腳步音檔都存在', () => {
        const raw = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../assets/resources/data/battle-audio-layers.json'), 'utf8'));
        const names: string[] = [];
        for (const list of Object.values(raw.attack.clips) as string[][]) names.push(...list);
        for (const v of Object.values(raw.footstep.clips) as string[]) names.push(v);
        for (const tier of Object.values(raw.hit.tiers) as { clips: string[] }[]) names.push(...tier.clips);
        for (const s of Object.values(raw.hit.byStyle) as { clips: string[] }[]) names.push(...s.clips);
        for (const n of names) {
            const resolved = (raw.cc0Clips && raw.cc0Clips[n]) ? raw.cc0Clips[n] : n;
            assert.isTrue(clipFileExists(resolved), `battle-audio-layers.json 指到不存在的音檔：${n}`);
        }
    });

    return suite;
}
