/**
 * GachaResultTexts.test.ts — 單頁招募結果：標記、標題、版面（PROG-2-12392）
 */
import * as fs from 'fs';
import * as path from 'path';
import { autoDuplicateNotice } from '../assets/scripts/core/systems/FirstYearDuplicateRoutes';
import { gachaResultBadges, gachaResultTitle } from '../assets/scripts/core/systems/GachaResultTexts';
import { readLobbySceneSources } from './helpers/readLobbySceneSources';
import { assert, TestSuite } from './TestRunner';

interface LayoutNode { name?: string; widget?: { top?: number; left?: number }; width?: number; height?: number; skinSlot?: string; styleSlot?: string; children?: LayoutNode[] }
interface Box { left: number; top: number; right: number; bottom: number }

const read = (rel: string): string => fs.readFileSync(path.join(__dirname, '..', rel), 'utf-8');
const LAYOUTS: Array<[string, number, number]> = [['gacha-pull-result', 1920, 1080], ['gacha-pull-result.portrait', 1080, 1920]];

function boxesOf(file: string): { boxes: Map<string, Box>; nodes: LayoutNode[] } {
    const boxes = new Map<string, Box>();
    const nodes: LayoutNode[] = [];
    const walk = (node: LayoutNode, x: number, y: number): void => {
        const left = x + (node.widget?.left ?? 0);
        const top = y + (node.widget?.top ?? 0);
        nodes.push(node);
        if (node.name && node.width && node.height) boxes.set(node.name.replace('GachaPullResult_', ''), { left, top, right: left + node.width, bottom: top + node.height });
        for (const child of node.children ?? []) walk(child, left, top);
    };
    walk(JSON.parse(read(`assets/resources/ui-spec/layouts/${file}.json`)).root, 0, 0);
    return { boxes, nodes };
}

export function createGachaResultTextsSuite(): TestSuite {
    const suite = new TestSuite('GachaResultTexts');

    suite.test('新／重複標記：同一批第二張算重複；支援卡池不標', () => {
        assert.equals('new,dup,dup', gachaResultBadges(['a', 'a', 'b'], new Set(['a']))!.join(','));
        assert.equals(null, gachaResultBadges(['a'], null));
    });

    suite.test('標題寫新武將與重複各幾位，0 位不寫；有譯文用譯文', () => {
        assert.equals('招募結果　新武將 2 位　重複 1 位', gachaResultTitle((key) => key, ['new', 'dup', 'new']));
        assert.equals('招募結果　新武將 1 位', gachaResultTitle(undefined, ['new']));
        assert.equals('ui.gacha.result.title:　ui.gacha.result.count_dup:1', gachaResultTitle((key, ...args) => `${key}:${args.join()}`, ['dup']));
    });

    suite.test('三位以上重複濃縮成一行', () => {
        const ids = ['顏良', '張苞', '關羽'];
        const text = autoDuplicateNotice(ids.map((id) => ({ id, route: id === '關羽' ? 'rebirth' as const : 'starUp' as const })), (id) => id,
            (id) => (id === '關羽' ? null : id === '顏良' ? 1 : 2), (id) => (id === '關羽' ? null : { stars: 2, cards: id === '張苞' ? 1 : 0, need: 2 }), (key) => key);
        assert.equals('3 位重複武將已自動處理：顏良★2、張苞 1/2、關羽★5', text);
    });

    suite.test('橫直式版面：按鈕列、對話框、結果面板互不重疊且都在畫面內', () => {
        for (const [file, W, H] of LAYOUTS) {
            const { boxes } = boxesOf(file);
            const at = (name: string): Box => { const box = boxes.get(name); if (!box) throw new Error(`${file} 缺 ${name}`); return box; };
            for (const name of ['panel', 'hero_badge_box', 'hero_portrait', 'footer', 'notice', 'tap_hint']) {
                const b = at(name);
                assert.isTrue(b.left >= 0 && b.top >= 0 && b.right <= W && b.bottom <= H, `${file} ${name} 超出畫面`);
            }
            assert.isTrue(at('panel').bottom <= at('hero_badge_box').top, `${file} 面板壓到對話框`);
            assert.isTrue(at('hero_badge_box').bottom <= at('footer').top, `${file} 對話框壓到按鈕`);
            assert.isTrue(at('grid').bottom <= Math.min(at('notice').top, at('tap_hint').top), `${file} 卡片壓到告知列`);
            assert.isTrue(at('notice').bottom <= at('panel').bottom, `${file} 告知列超出面板`);
            assert.isTrue(at('hero_portrait').right <= at('hero_desc').left, `${file} 半身像壓到台詞`);
            assert.isTrue(at('hero_portrait').bottom <= at('hero_badge_box').bottom, `${file} 半身像超出對話框下緣`);
            assert.isTrue(at('hero_osbox').bottom <= at('hero_badge_box').bottom, `${file} 心想超出對話框`);
        }
    });

    suite.test('版面用到的樣式都在皮膚檔', () => {
        const slots = JSON.parse(read('assets/resources/ui-spec/skins/gacha-pull-result.skin.json')).slots as Record<string, unknown>;
        for (const [file] of LAYOUTS) {
            for (const node of boxesOf(file).nodes) {
                for (const slot of [node.skinSlot, node.styleSlot]) if (slot) assert.isTrue(slot in slots, `${file} ${node.name} 缺樣式 ${slot}`);
            }
        }
        assert.isTrue('gacha.badge.new' in slots && 'gacha.badge.dup' in slots);
    });

    suite.test('流程接線：主按鈕回大廳、✕ 回卡池、三選一等結果頁、看升星先藏', () => {
        const flow = read('assets/scripts/ui/core/GachaFlowCoordinator.ts');
        const lobby = readLobbySceneSources();
        assert.isTrue(flow.includes('onBack: this._options.onBackToLobby ?? this._options.onBackToGacha'));
        assert.isTrue(flow.includes('onClose: this._options.onBackToGacha'));
        assert.isFalse(flow.includes('點擊畫面繼續'  + "'"));
        assert.isTrue(flow.includes('GachaPullResult_view_star_up: false'));
        assert.isTrue(lobby.includes('if (!auto) await shown;'));
    });

    return suite;
}
