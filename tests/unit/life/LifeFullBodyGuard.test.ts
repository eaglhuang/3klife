/**
 * LifeFullBodyGuard — 生活圈全身小人守門測試（全身小人總動員 1222）
 *
 * 1. 有透視的場景（大街、店內）不得再建立圓形 Q 頭與灰圈路人；城市地圖不在檢查範圍。
 * 2. chibi 資料夾每張 png 都有 .meta、uuid 不重複、四角透明（去背）、高度 512。
 * 3. life-venue-slots.json 每個站位在 0～1 內，且每店 4～6 位。
 *
 * 第 1 項是原始碼檢查：禁的是「建立圓頭／灰圈的呼叫」。若整合時改用隱藏而非移除，
 * 請連同本檔的清單一起調整。各組交件前本檔會紅，屬預期。
 */
import * as fs from 'fs';
import * as path from 'path';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PNG } = require('pngjs');
import { assert, TestSuite } from '../../TestRunner';
import { STREET_PASSERBY_READY } from '../../../assets/scripts/ui/life/LifeStreetFigure';
import slotsJson from '../../../assets/resources/data/life-venue-slots.json';

const ROOT = path.resolve(__dirname, '../../..');
const CHIBI_DIR = path.join(ROOT, 'assets/resources/sprites/generals/chibi');
const LIFE_COCOS = 'assets/scripts/ui/life/cocos';

/** 透視場景的畫面檔 → 不得出現的寫法。檔案還不存在（該組未交件）就略過。 */
const ROUND_HEAD_RULES: Array<{ file: string; banned: string[] }> = [
    {
        file: `${LIFE_COCOS}/LifeProtoScene.ts`,
        // createQHeadPool 是角色節點池，圖已換成全身（沒有全身圖的不顯示），所以不禁；路人見下一題
        banned: ['pickActorHeadPath', 'LifeStreetCivilianLayer'],
    },
    { file: `${LIFE_COCOS}/LifeStreetBodyLayer.ts`, banned: ['createQHeadPool', 'CivilianNpcView', '/qhead/'] },
    { file: `${LIFE_COCOS}/LifeVenueFigureLayer.ts`, banned: ['createQHeadPool', 'CivilianNpcView', '/qhead/'] },
];

/** 12/22 以前就在庫裡的舊圖，高度 424～501；畫面依比例縮放，不重做。新圖一律 512 */
const LEGACY_HEIGHT = ['generic', 'guan_yu', 'huang_zhong', 'liu_bei', 'zhang_fei', 'zhuge_liang'].map((n) => `${n}_chibi.png`);

interface Slot { x: number; y: number }
interface SlotsShape {
    default: Slot[];
    venues: Record<string, Slot[]>;
    portrait?: { default?: Slot[] | { slots: Slot[] }; venues?: Record<string, { centerX: number; slots: Slot[] }> };
}

function pngFiles(): string[] {
    return fs.readdirSync(CHIBI_DIR).filter((f) => f.endsWith('.png')).sort();
}

/** 一次列出全部違規，免得修一個跑一次 */
function assertNone(problems: string[]): void {
    assert.isTrue(problems.length === 0, `${problems.length} 項不合格：\n  ${problems.join('\n  ')}`);
}

function slotLists(file: SlotsShape): Array<[string, Slot[]]> {
    const out: Array<[string, Slot[]]> = [['default', file.default]];
    for (const [id, slots] of Object.entries(file.venues)) out.push([id, slots]);
    const portraitDefault = file.portrait?.default;
    if (portraitDefault) out.push(['portrait.default', Array.isArray(portraitDefault) ? portraitDefault : portraitDefault.slots]);
    for (const [id, v] of Object.entries(file.portrait?.venues ?? {})) out.push([`portrait.${id}`, v.slots]);
    return out;
}

export function createLifeFullBodyGuardSuite(): TestSuite {
    const suite = new TestSuite('LifeFullBodyGuard (生活圈全身小人守門)');

    suite.test('大街與店內不建立圓形 Q 頭與灰圈路人', () => {
        const problems: string[] = [];
        for (const rule of ROUND_HEAD_RULES) {
            const abs = path.join(ROOT, rule.file);
            if (!fs.existsSync(abs)) continue;
            const code = fs.readFileSync(abs, 'utf8')
                .replace(/\/\*[\s\S]*?\*\//g, '')
                .replace(/^\s*\/\/.*$/gm, '');
            for (const word of rule.banned) {
                if (code.includes(word)) problems.push(`${rule.file} 仍有 ${word}`);
            }
        }
        assertNone(problems);
    });

    suite.test('大街角色只換全身圖；路人不畫灰圈、建立點只有一處', () => {
        const code = fs.readFileSync(path.join(ROOT, LIFE_COCOS, 'LifeProtoScene.ts'), 'utf8');
        assert.isTrue(code.includes('applyActorFigure(') && code.includes('.setFullBody('), '角色沒有接全身圖');
        const gate = code.indexOf('if (STREET_PASSERBY_READY) {');
        const create = code.indexOf('CivilianStreetLayer.create(');
        assert.isTrue(gate >= 0 && create > gate && !code.slice(gate, create).includes('}'), '路人沒有鎖在開關裡');
        assert.equals(create, code.lastIndexOf('CivilianStreetLayer.create('));
        assert.equals(false, STREET_PASSERBY_READY);
        // 開關打開只放有現成 Q 圖的路人：路人不畫灰圓、不加字
        const view = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/civilian/CivilianNpcView.ts'), 'utf8');
        assert.isTrue(view.includes("if (identity.kind === 'passerby') { this.glyph.string = ''; return; }"));
    });

    suite.test('chibi：每張 png 有 .meta，uuid 不重複', () => {
        const problems: string[] = [];
        const seen = new Map<string, string>();
        assert.isTrue(pngFiles().length > 0, 'chibi 資料夾沒有 png');
        for (const png of pngFiles()) {
            const metaPath = path.join(CHIBI_DIR, `${png}.meta`);
            if (!fs.existsSync(metaPath)) {
                problems.push(`${png} 缺 .meta`);
                continue;
            }
            const uuid = (JSON.parse(fs.readFileSync(metaPath, 'utf8')) as { uuid?: string }).uuid;
            if (!uuid) problems.push(`${png}.meta 沒有 uuid`);
            else if (seen.has(uuid)) problems.push(`${png} 與 ${seen.get(uuid)} 的 uuid 相同`);
            else seen.set(uuid, png);
        }
        assertNone(problems);
    });

    suite.test('chibi：高度 512 且去背（四角透明）', () => {
        const problems: string[] = [];
        for (const name of pngFiles()) {
            const img = PNG.sync.read(fs.readFileSync(path.join(CHIBI_DIR, name)));
            const ok = LEGACY_HEIGHT.includes(name) ? img.height >= 420 && img.height <= 512 : img.height === 512;
            if (!ok) problems.push(`${name} 高度 ${img.height}`);
            const alphaAt = (x: number, y: number): number => img.data[(y * img.width + x) * 4 + 3];
            const corners = [alphaAt(0, 0), alphaAt(img.width - 1, 0), alphaAt(0, img.height - 1), alphaAt(img.width - 1, img.height - 1)];
            if (corners.some((a) => a > 8)) problems.push(`${name} 四角不透明 (alpha ${corners.join('/')})`);
        }
        assertNone(problems);
    });

    suite.test('站位：都在 0～1 內，每店 4～6 位', () => {
        const problems: string[] = [];
        const inUnit = (n: number): boolean => Number.isFinite(n) && n >= 0 && n <= 1;
        const file = slotsJson as unknown as SlotsShape;
        for (const [id, slots] of slotLists(file)) {
            if (slots.length < 4 || slots.length > 6) problems.push(`${id} 有 ${slots.length} 位`);
            slots.forEach((s, i) => {
                if (!inUnit(s.x) || !inUnit(s.y)) problems.push(`${id}[${i}] 超出 0～1 (${s.x}, ${s.y})`);
            });
        }
        for (const [id, v] of Object.entries(file.portrait?.venues ?? {})) {
            if (!inUnit(v.centerX)) problems.push(`portrait.${id}.centerX 超出 0～1 (${v.centerX})`);
        }
        assertNone(problems);
    });

    return suite;
}
