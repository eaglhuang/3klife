/**
 * UltSfx — 奧義演出音效掛點（PROG-2-11008）
 *
 * 覆蓋：設定解析（壞值退預設）、cut-in 補斜切／名牌／收尾 cue 且不重複、傷害結算閘只放行奧義窗內第一次、
 * data/battle-ult-sfx.json 每個節點的 clip 都存在於 audio bundle。
 * PROG-2-11069：奧義 id → 音效覆蓋（有覆蓋／缺覆蓋／缺檔退回通用節點），覆蓋資料檔的 clip 都存在於 audio bundle。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { DEFAULT_ULT_SFX, ULT_SFX_NODES, UltSettleGate, getLastUltSfxUlt, noteUltSfxUlt, parseUltSfx, parseUltSfxByUlt, playUltCutinCue, resolveUltSfx, resolveUltSfxTable, ultCutinCueVolume, withUltCutinSfx } from '../assets/scripts/battle/shared/UltSfx';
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

    const assertSameJson = (a: unknown, b: unknown): void => assert.equals(JSON.stringify(a), JSON.stringify(b));
    const ALL_CLIPS = (): Set<string> => {
        const dir = path.join(root, 'assets/bundles/audio/clips');
        return new Set(fs.readdirSync(dir).filter((f) => !f.endsWith('.meta')).map((f) => f.replace(/\.[^.]+$/, '')));
    };
    const byUltRaw = {
        ults: {
            ult_x: { cutinSlash: { clip: 'ult_c_charge', volume: 0.4 }, impact: { volume: 0.5 } },
            ult_missing: { shake: { clip: 'no_such_clip_zz', volume: 0.2 } },
        },
    };

    suite.test('奧義覆蓋解析：壞列略過、音量夾範圍、ults 不是物件就空表', () => {
        assertSameJson({}, parseUltSfxByUlt(null));
        assertSameJson({}, parseUltSfxByUlt({ ults: 'nope' }));
        const p = parseUltSfxByUlt({ ults: { a: 'bad', b: { impact: { clip: '', volume: 9 }, shake: { volume: -3 }, settle: 'x' } } });
        assert.equals(undefined, p.a);
        assert.equals(undefined, p.b.impact?.clip);
        assert.equals(1, p.b.impact?.volume);
        assert.equals(0, p.b.shake?.volume);
        assert.equals(undefined, p.b.settle);
    });

    suite.test('有覆蓋：該奧義該節點用覆蓋的 clip／volume，offsetSec 與 substitute 沿用通用節點', () => {
        const byUlt = parseUltSfxByUlt(byUltRaw);
        const scope = { table: DEFAULT_ULT_SFX, byUlt, hasClip: (): boolean => true };
        const slash = resolveUltSfx('ult_x', 'cutinSlash', scope);
        assert.equals('ult_c_charge', slash.clip);
        assert.equals(0.4, slash.volume);
        assert.equals(DEFAULT_ULT_SFX.nodes.cutinSlash.offsetSec, slash.offsetSec);
        // 只覆蓋 volume：clip 沿用通用節點
        const impact = resolveUltSfx('ult_x', 'impact', scope);
        assert.equals(DEFAULT_ULT_SFX.nodes.impact.clip, impact.clip);
        assert.equals(0.5, impact.volume);
        // 覆蓋後的整表：cut-in 補 cue 會用覆蓋的 clip
        const table = resolveUltSfxTable('ult_x', scope);
        assert.equals('ult_c_charge', table.nodes.cutinSlash.clip);
        assert.equals(DEFAULT_ULT_SFX.nodes.settle.clip, table.nodes.settle.clip);
        const cfg = withUltCutinSfx(buildPlaceholderCutinConfig('x', '某將'), table);
        assert.isTrue(cfg.panels.some((p) => (p.sfx ?? []).some((c) => c.key === 'ult_c_charge')), '斜切 cue 用覆蓋 clip');
        assert.equals(0.4, ultCutinCueVolume('ult_c_charge', table));
    });

    suite.test('缺覆蓋：沒有奧義 id、奧義不在表內、節點沒寫覆蓋，都回通用節點', () => {
        const byUlt = parseUltSfxByUlt(byUltRaw);
        const scope = { table: DEFAULT_ULT_SFX, byUlt, hasClip: (): boolean => true };
        for (const ultId of [null, undefined, 'ult_other']) {
            assertSameJson(DEFAULT_ULT_SFX.nodes.cutinSlash, resolveUltSfx(ultId, 'cutinSlash', scope));
        }
        assertSameJson(DEFAULT_ULT_SFX.nodes.settle, resolveUltSfx('ult_x', 'settle', scope));
        assert.equals(DEFAULT_ULT_SFX, resolveUltSfxTable(null, scope));
    });

    suite.test('缺檔退回：覆蓋的 clip 不在 audio 時整個退回通用節點（clip 與 volume 一起退）', () => {
        const byUlt = parseUltSfxByUlt(byUltRaw);
        const onlyBase = (clip: string): boolean => clip !== 'ult_c_charge' && clip !== 'no_such_clip_zz';
        const slash = resolveUltSfx('ult_x', 'cutinSlash', { table: DEFAULT_ULT_SFX, byUlt, hasClip: onlyBase });
        assertSameJson(DEFAULT_ULT_SFX.nodes.cutinSlash, slash);
        const shake = resolveUltSfx('ult_missing', 'shake', { table: DEFAULT_ULT_SFX, byUlt, hasClip: onlyBase });
        assertSameJson(DEFAULT_ULT_SFX.nodes.shake, shake);
        // 檢查函式出錯視同缺檔（執行期 hasClip 有 try 包住，這裡驗證覆蓋不會被無條件採用）
        const none = resolveUltSfx('ult_x', 'cutinSlash', { table: DEFAULT_ULT_SFX, byUlt, hasClip: (): boolean => false });
        assert.equals(DEFAULT_ULT_SFX.nodes.cutinSlash.clip, none.clip);
    });

    suite.test('奧義覆蓋資料檔 battle-ult-sfx-by-ult.json 可解析，且覆蓋的 clip 都存在於 audio bundle', () => {
        const raw = JSON.parse(fs.readFileSync(path.join(root, 'assets/resources/data/battle-ult-sfx-by-ult.json'), 'utf8'));
        const parsed = parseUltSfxByUlt(raw);
        const clips = ALL_CLIPS();
        for (const [ultId, nodes] of Object.entries(parsed)) {
            for (const [node, ov] of Object.entries(nodes)) {
                if (ov?.clip) assert.isTrue(clips.has(ov.clip), `${ultId}.${node} 覆蓋的 clip 缺檔：${ov.clip}`);
            }
        }
    });

    suite.test('奧義覆蓋資料檔涵蓋 18 個首階奧義，且每筆都指定了有效的 clip', () => {
        const raw = JSON.parse(fs.readFileSync(path.join(root, 'assets/resources/data/battle-ult-sfx-by-ult.json'), 'utf8'));
        const parsed = parseUltSfxByUlt(raw);
        assert.equals(18, Object.keys(parsed).length);
        const clips = ALL_CLIPS();
        for (const [ultId, nodes] of Object.entries(parsed)) {
            const withClip = Object.values(nodes).filter((ov) => ov?.clip !== undefined);
            assert.isTrue(withClip.length > 0, `${ultId} 沒有任何 clip 覆蓋`);
            for (const ov of withClip) assert.isTrue(clips.has(ov!.clip!), `${ultId} 的 clip 缺檔：${ov!.clip}`);
        }
    });

    suite.test('以奧義 id 查覆蓋：填奧義 id 生效；戰法 id（skillId）不可誤中', () => {
        // 戰法 wei-yan-ziwu-raid 可對應多個奧義；覆蓋只能用 ultimateId（ult-wei-yan-1）查
        const byUlt = parseUltSfxByUlt({ ults: { 'ult-wei-yan-1': { impact: { clip: 'ult_c_charge', volume: 0.3 } } } });
        const scope = { table: DEFAULT_ULT_SFX, byUlt, hasClip: (): boolean => true };
        assert.equals('ult_c_charge', resolveUltSfx('ult-wei-yan-1', 'impact', scope).clip);
        assert.equals(DEFAULT_ULT_SFX.nodes.impact.clip, resolveUltSfx('wei-yan-ziwu-raid', 'impact', scope).clip);
    });

    suite.test('同戰法不同奧義分得開：覆蓋只作用在指定的奧義 id', () => {
        const byUlt = parseUltSfxByUlt({ ults: { 'ult-wei-yan-1': { shake: { clip: 'ult_c_burst', volume: 0.2 } } } });
        const scope = { table: DEFAULT_ULT_SFX, byUlt, hasClip: (): boolean => true };
        assert.equals('ult_c_burst', resolveUltSfx('ult-wei-yan-1', 'shake', scope).clip);
        assertSameJson(DEFAULT_ULT_SFX.nodes.shake, resolveUltSfx('ult-wei-yan-2', 'shake', scope));
    });

    suite.test('敵方路徑：noteUltSfxUlt 記下的奧義 id 供 settle 查覆蓋；null 時清空', () => {
        noteUltSfxUlt('ult-wei-yan-1');
        assert.equals('ult-wei-yan-1', getLastUltSfxUlt());
        noteUltSfxUlt(null);
        assert.equals(null, getLastUltSfxUlt());
    });

    suite.test('覆蓋資料檔註解指明為 ultimateId（不是戰法 skillId）', () => {
        const raw = JSON.parse(fs.readFileSync(path.join(root, 'assets/resources/data/battle-ult-sfx-by-ult.json'), 'utf8'));
        assert.contains(String(raw._comment), 'ultimateId');
        assert.notContains(String(raw._comment), '與戰場 skillId 相同');
    });

    return suite;
}
