/**
 * BattleAtlasPaths.test.ts — 戰場打包圖集（ui/battle-atlas）的路徑守門。
 * 圖搬進 battle-atlas 後，皮膚 JSON 與主題檔引用的路徑都要真的存在，舊路徑不能再出現。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { BATTLE_ICON_IDS, BATTLE_ICON_PNG_SIZES, battleIconFramePath, battleIconPngSize } from '../assets/scripts/ui/components/BattleButtonIcons';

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

    suite.test('圖集資料夾有 pac，24 張既有圖加圖示（含 .meta）', () => {
        assert.isTrue(fs.existsSync(path.join(ATLAS_DIR, 'battle-atlas.pac')), 'pac 缺');
        assert.isTrue(fs.existsSync(path.join(ATLAS_DIR, 'battle-atlas.pac.meta')), 'pac.meta 缺');
        const pngs = fs.readdirSync(ATLAS_DIR).filter((f) => f.endsWith('.png'));
        assert.equals(String(24 + BATTLE_ICON_IDS.length * BATTLE_ICON_PNG_SIZES.length), String(pngs.length));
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

    suite.test('圖示每個 (id, 尺寸) 都有 PNG 與 .meta', () => {
        for (const id of BATTLE_ICON_IDS) {
            for (const size of BATTLE_ICON_PNG_SIZES) {
                const base = path.join(ATLAS_DIR, `icon_${id}_${size}.png`);
                assert.isTrue(fs.existsSync(base), base + ' 缺');
                assert.isTrue(fs.existsSync(base + '.meta'), base + '.meta 缺');
            }
        }
    });

    suite.test('圖示尺寸只認清單內的值，路徑格式固定', () => {
        assert.equals('30', String(battleIconPngSize(30)));
        assert.isTrue(battleIconPngSize(31) === null, '非清單尺寸應為 null');
        assert.equals('ui/battle-atlas/icon_auto_30', battleIconFramePath('auto', 30));
    });

    return suite;
}
