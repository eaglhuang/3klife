/**
 * UltSfx — 奧義演出音效掛點（PROG-2-11008）
 *
 * 覆蓋：設定解析（壞值退預設）、cut-in 補斜切／名牌／收尾 cue 且不重複、傷害結算閘只放行奧義窗內第一次、
 * data/battle-ult-sfx.json 每個節點的 clip 都存在於 audio bundle。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { DEFAULT_ULT_SFX, ULT_SFX_NODES, UltSettleGate, parseUltSfx, playUltCutinCue, ultCutinCueVolume, withUltCutinSfx } from '../assets/scripts/battle/shared/UltSfx';
import { buildPlaceholderCutinConfig } from '../assets/scripts/shared/cutin/cutinSupport';

const root = path.resolve(__dirname, '..');

export function createUltSfxSuite(): TestSuite {
    const suite = new TestSuite('UltSfx (奧義演出音效掛點 PROG-2-11008)');

    suite.test('parse：壞資料退回預設、數值夾範圍', () => {
        assert.equals(DEFAULT_ULT_SFX.nodes.impact.clip, parseUltSfx(null).nodes.impact.clip);
        const c = parseUltSfx({ settleMinGapSec: -5, nodes: { impact: { clip: '', volume: 9, offsetSec: 'x' }, shake: { clip: 'boom', volume: 0.2, substitute: false } } });
        assert.equals(DEFAULT_ULT_SFX.nodes.impact.clip, c.nodes.impact.clip);
        assert.equals(1, c.nodes.impact.volume);
        assert.equals(DEFAULT_ULT_SFX.nodes.impact.offsetSec, c.nodes.impact.offsetSec);
        assert.equals(false, c.nodes.shake.substitute);
        assert.equals(0, c.settleMinGapSec);
    });

    suite.test('cut-in cue 播放帶資料表音量（斜切 0.85／名牌 0.6／收尾 0.9），非 cutin clip 與 voice 為 1', () => {
        const calls: Array<[string, number]> = [];
        const spy = (clip: string, volume: number): void => { calls.push([clip, volume]); };
        for (const n of ['cutinSlash', 'cutinNameplate', 'cutinTail'] as const) {
            const e = DEFAULT_ULT_SFX.nodes[n];
            playUltCutinCue('sfx', e.clip, spy, DEFAULT_ULT_SFX);
            assert.equals(e.volume, calls[calls.length - 1][1]);
        }
        assert.equals(0.85, calls[0][1]);
        assert.equals(0.6, calls[1][1]);
        assert.equals(0.9, calls[2][1]);
        playUltCutinCue('sfx', 'whoosh', spy, DEFAULT_ULT_SFX);
        assert.equals(1, calls[3][1]);
        playUltCutinCue('voice', DEFAULT_ULT_SFX.nodes.cutinSlash.clip, spy, DEFAULT_ULT_SFX);
        assert.equals(1, calls[4][1]);
        const custom = parseUltSfx({ nodes: { cutinTail: { clip: 'ult_c_tail', volume: 0.3 } } });
        assert.equals(0.3, ultCutinCueVolume('ult_c_tail', custom));
    });

    suite.test('資料表六個節點都有 clip，且 clip 檔存在 audio bundle', () => {
        const raw = JSON.parse(fs.readFileSync(path.join(root, 'assets/resources/data/battle-ult-sfx.json'), 'utf8'));
        const cfg = parseUltSfx(raw);
        const dir = path.join(root, 'assets/bundles/audio/clips');
        const files = fs.readdirSync(dir);
        for (const n of ULT_SFX_NODES) {
            assert.isTrue(!!raw.nodes[n], `資料表缺節點 ${n}`);
            assert.isTrue(files.some((f) => f.startsWith(cfg.nodes[n].clip + '.') && !f.endsWith('.meta')), `${n} 的 clip 缺檔：${cfg.nodes[n].clip}`);
        }
    });

    suite.test('暫代分鏡補上斜切與名牌，收尾不重複，原設定不被改動', () => {
        const base = buildPlaceholderCutinConfig('x', '某將');
        const before = JSON.stringify(base);
        const out = withUltCutinSfx(base);
        assert.equals(before, JSON.stringify(base));
        const keys = (out.panels[0].sfx ?? []).map((c) => c.key);
        assert.isTrue(keys.includes(DEFAULT_ULT_SFX.nodes.cutinSlash.clip), '有斜切');
        assert.isTrue(keys.includes(DEFAULT_ULT_SFX.nodes.cutinNameplate.clip), '有名牌');
        assert.equals(1, keys.filter((k) => k === DEFAULT_ULT_SFX.nodes.cutinTail.clip).length);
        // 再套一次不重複
        const twice = withUltCutinSfx(out);
        assert.equals(keys.length, (twice.panels[0].sfx ?? []).length);
    });

    suite.test('多格分鏡：斜切在倒數第二格、收尾在最後一格、cue 不超過該格停留', () => {
        const base = buildPlaceholderCutinConfig('x', '某將');
        const p = base.panels[0];
        const cfg = { ...base, panels: [{ ...p, hold: 0.2, sfx: [] }, { ...p, hold: 0.6, sfx: [] }, { ...p, hold: 0.6, sfx: [] }], textOverlays: [{ panelIndex: 2, delay: 0.1, fadeIn: 0.1, generalName: 'a', skillName: 'b' }] };
        const out = withUltCutinSfx(cfg);
        const slash = DEFAULT_ULT_SFX.nodes.cutinSlash.clip;
        assert.isTrue((out.panels[1].sfx ?? []).some((c) => c.key === slash), '斜切在倒數第二格');
        assert.isTrue((out.panels[2].sfx ?? []).some((c) => c.key === DEFAULT_ULT_SFX.nodes.cutinTail.clip), '收尾在最後一格');
        assert.isTrue((out.panels[2].sfx ?? []).some((c) => c.key === DEFAULT_ULT_SFX.nodes.cutinNameplate.clip), '名牌在文字層那格');
        for (const pn of out.panels) for (const c of pn.sfx ?? []) assert.isTrue((c.offset ?? 0) < pn.hold, `cue ${c.key} 在停留時間內`);
    });

    suite.test('結算閘：奧義窗外不放行，窗內第一次放行，間隔內不重複', () => {
        const g = new UltSettleGate();
        assert.equals(false, g.allow(10, false, 1.5));
        assert.equals(true, g.allow(10, true, 1.5));
        assert.equals(false, g.allow(10.5, true, 1.5));
        assert.equals(true, g.allow(12, true, 1.5));
    });

    return suite;
}
