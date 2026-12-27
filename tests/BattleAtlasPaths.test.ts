/**
 * BattleAtlasPaths.test.ts — 戰場打包圖集（ui/battle-atlas）的路徑與圖示尺寸守門。
 * 皮膚與主題引用的路徑要存在、舊路徑不能再出現；圖示任何顯示尺寸（12～75，含手機 u 縮放）都要走 Sprite，且線寬與 Graphics 版偏差 <0.5px。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    BATTLE_ICON_IDS,
    BATTLE_ICON_REF_ALL,
    battleIconFramePath,
    battleIconSprite,
    battleIconStrokeWidth,
} from '../assets/scripts/ui/components/BattleButtonIcons';

const RES = path.join(__dirname, '..', 'assets', 'resources');
const ATLAS_DIR = path.join(RES, 'ui', 'battle-atlas');
const REF_FILES = [
    'ui-spec/skins/premium-kit-default.json',
    'ui-spec/skins/tiger-tally-default.json',
    'ui-spec/skins/tiger-tally-detail-panel-default.json',
    'ui-spec/tiger-tally-card-theme.json',
];

/** 把 JSON 裡所有字串收成陣列 */
function allStrings(node: unknown, out: string[] = []): string[] {
    if (typeof node === 'string') out.push(node);
    else if (Array.isArray(node)) node.forEach((v) => allStrings(v, out));
    else if (node && typeof node === 'object') Object.values(node).forEach((v) => allStrings(v, out));
    return out;
}

export function createBattleAtlasPathsSuite(): TestSuite {
    const suite = new TestSuite('戰場打包圖集路徑');

    suite.test('圖集資料夾有 pac，31 張既有圖加徽章 11 張加圖示（含 .meta）', () => {
        assert.isTrue(fs.existsSync(path.join(ATLAS_DIR, 'battle-atlas.pac')), 'pac 缺');
        assert.isTrue(fs.existsSync(path.join(ATLAS_DIR, 'battle-atlas.pac.meta')), 'pac.meta 缺');
        const pngs = fs.readdirSync(ATLAS_DIR).filter((f) => f.endsWith('.png'));
        assert.equals(String(42 + BATTLE_ICON_IDS.length * BATTLE_ICON_REF_ALL.length), String(pngs.length));
        for (const f of pngs) assert.isTrue(fs.existsSync(path.join(ATLAS_DIR, f + '.meta')), f + ' 缺 .meta');
    });

    suite.test('皮膚與主題引用的 ui/battle-atlas 路徑都存在', () => {
        const seen = new Set<string>();
        for (const rel of REF_FILES) {
            const json = JSON.parse(fs.readFileSync(path.join(RES, rel), 'utf8')) as unknown;
            for (const s of allStrings(json)) {
                if (!s.startsWith('ui/battle-atlas/')) continue;
                seen.add(s);
                const base = s.replace(/\/spriteFrame$/, '');
                assert.isTrue(fs.existsSync(path.join(RES, base + '.png')), `${rel} 引用不存在：${s}`);
            }
        }
        assert.isTrue(seen.size >= 15, `引用數太少：${seen.size}`);
    });

    suite.test('舊路徑不再被皮膚與主題引用', () => {
        for (const rel of REF_FILES) {
            const text = fs.readFileSync(path.join(RES, rel), 'utf8');
            assert.isFalse(/ui\/premium\/frame_titan|ui\/tiger-tally\/frame-parts\/ssr\/|ui\/tiger-tally\/theme\/tally_(frame|seal)_/.test(text), `${rel} 還有舊路徑`);
        }
    });

    suite.test('圖示每個 (id, 參考尺寸) 都有 PNG 與 .meta', () => {
        for (const id of BATTLE_ICON_IDS) {
            for (const ref of BATTLE_ICON_REF_ALL) {
                const base = path.join(RES, battleIconFramePath(id, ref) + '.png');
                assert.isTrue(fs.existsSync(base), base + ' 缺');
                assert.isTrue(fs.existsSync(base + '.meta'), base + '.meta 缺');
            }
        }
    });

    suite.test('顯示尺寸 12～75（含手機 u 1.5～2.2 的各呼叫端）全部走 Sprite，線寬偏差 <0.5px', () => {
        for (let size = 12; size <= 75; size++) {
            const s = battleIconSprite(size);
            assert.isTrue(s !== null, `size ${size} 應走 Sprite`);
            assert.isTrue(BATTLE_ICON_REF_ALL.includes(s!.ref), `size ${size} 參考尺寸不在清單：${s!.ref}`);
            const actual = battleIconStrokeWidth(s!.ref) * (size / s!.ref);
            const want = battleIconStrokeWidth(size);
            assert.isTrue(Math.abs(actual - want) < 0.5, `size ${size} 線寬 ${actual.toFixed(2)} 對 ${want.toFixed(2)}`);
            assert.isTrue(Math.abs(s!.contentSize - ((s!.ref + 4) * size) / s!.ref) < 1e-9, `size ${size} 內容邊長錯`);
        }
    });

    suite.test('手機 u=1.5～2.2 的各呼叫端基準尺寸都走 Sprite', () => {
        const bases = [12, 16, 22, 24, 30, 34];
        for (const base of bases) {
            for (const u of [1.5, 1.75, 2, 2.2]) {
                const size = Math.round(base * u);
                assert.isTrue(battleIconSprite(size) !== null, `base ${base} u ${u} → ${size} 沒走 Sprite`);
            }
        }
    });

    suite.test('小於 12 的尺寸退回 Graphics，非整數也退回', () => {
        assert.isTrue(battleIconSprite(11) === null, '11 應為 null');
        assert.isTrue(battleIconSprite(20.5) === null, '20.5 應為 null');
    });

    return suite;
}
