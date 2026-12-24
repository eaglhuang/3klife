/**
 * GachaResultTexts.test.ts — 單頁招募結果：標記、標題、版面（PROG-2-12392）
 */
import * as fs from 'fs';
import * as path from 'path';
import { autoDuplicateNotice } from '../assets/scripts/core/systems/FirstYearDuplicateRoutes';
import { gachaResultBadges, gachaResultTitle } from '../assets/scripts/core/systems/GachaResultTexts';
import { repullSpend } from '../assets/scripts/core/gacha/GachaButtonRules';
import { heroBustCropRect, heroRarityText } from '../assets/scripts/ui/core/GachaResultRanking';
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
        assert.equals('3 位重複武將已自動處理：顏良 1→2 星、張苞 1／2、關羽 復生', text);
    });

    suite.test('portrait layout stacks hero, name, line, avatars and buttons; bottom left blank', () => {
        const { boxes } = boxesOf('gacha-pull-result.portrait');
        const order = ['summary', 'hero_portrait', 'hero_badge_box', 'line_box', 'grid', 'footer'];
        const at = (name: string): Box => { const box = boxes.get(name); if (!box) throw new Error(`missing ${name}`); return box; };
        order.slice(1).forEach((name, i) => assert.isTrue(at(order[i]).bottom <= at(name).top, `${order[i]} overlaps ${name}`));
        for (const name of order.concat('close', 'notice')) assert.isTrue(at(name).left >= 0 && at(name).right <= 1080, `${name} off screen`);
        assert.isTrue(at('footer').bottom <= 1920 - 70, 'safe area');
        const hero = at('hero_portrait');
        assert.isTrue((hero.right - hero.left) / (hero.bottom - hero.top) < 1.2, 'hero box must be upright');
    });

    suite.test('橫直式版面：按鈕列、對話框、結果面板互不重疊且都在畫面內', () => {
        for (const [file, W, H] of LAYOUTS.filter(([name]) => !name.endsWith('.portrait'))) {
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
            assert.isTrue(at('hero_portrait').bottom <= at('hero_badge_box').top, `${file} 半身像壓到對話框`);
            assert.isTrue(at('hero_portrait').bottom - at('hero_portrait').top >= 600, `${file} 半身像太小`);
            assert.isTrue(at('hero_osbox').bottom <= at('hero_badge_box').bottom, `${file} 心想超出對話框`);
        }
    });

    suite.test('十張卡排成 5 欄 2 列，且卡片都放得進格線', () => {
        for (const [file] of LAYOUTS) {
            const grid = boxesOf(file).nodes.find((node) => node.name === 'GachaPullResult_grid') as LayoutNode & { layout: { constraintNum: number; spacingX: number; spacingY: number } };
            const card = grid.children![0];
            assert.equals(5, grid.layout.constraintNum, file);
            assert.isTrue(card.width! * 5 + grid.layout.spacingX * 4 <= grid.width!, `${file} 卡片太寬`);
            assert.isTrue(card.height! * 2 + grid.layout.spacingY <= grid.height!, `${file} 卡片太高`);
        }
    });

    suite.test('畫面文字不用字型沒有的符號（會變成方框）', () => {
        const missing = /[\u2715\u2726\u00d7]/;
        for (const [file] of LAYOUTS) {
            for (const node of boxesOf(file).nodes) assert.isFalse(missing.test((node as { text?: string }).text ?? ''), `${file} ${node.name}`);
        }
        const flow = read('assets/scripts/ui/core/GachaFlowCoordinator.ts').split('\n').filter((line) => !/^\s*(\/\/|\/?\*)/.test(line)).join('\n');
        assert.isFalse(missing.test(flow));
    });

    suite.test('再抽鈕的花費與剩餘照實際扣款規則', () => {
        const pool = { currencies: ['bronze' as const, 'gems' as const], singleCost: 150, tenCost: 1500 };
        assert.equals('靈玉 1,500/12,800', Object.values(repullSpend(pool, 10, { bronze: 0, gems: 12800 })).join('/'));
        assert.equals('銅錢符 1,500/20', Object.values(repullSpend(pool, 10, { bronze: 20, gems: 0 })).join('/'));
        const mixed = { currencies: ['tickets' as const, 'gems' as const], singleCost: 150, tenCost: 1500 };
        assert.equals('召喚券 3＋靈玉 1,050/3＋2,000', Object.values(repullSpend(mixed, 10, { tickets: 3, gems: 2000 })).join('/'));
    });

    suite.test('只有 SSR 寫「絕世登場」', () => {
        assert.equals('SSR · 絕世登場', heroRarityText('legendary'));
        assert.equals('SR|R|UR', ['epic', 'rare', 'mythic'].map(heroRarityText).join('|'));
    });

    suite.test('全身立繪裁成半身（直式寬框裁到腰），方形頭像不裁高度', () => {
        const body = heroBustCropRect(1024, 1536, 0.9);
        assert.equals(952, Math.round(body.height));
        assert.equals(857, Math.round(body.width));
        assert.equals(0, body.y);
        assert.equals(676, Math.round(heroBustCropRect(1024, 1536, 1.6).height));
        assert.equals(512, heroBustCropRect(512, 512, 1).height);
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

    suite.test('流程接線：主按鈕回大廳、✕ 回卡池、三選一等結果頁、看升星開升星頁再回結果頁', () => {
        const flow = read('assets/scripts/ui/core/GachaFlowCoordinator.ts');
        const lobby = readLobbySceneSources();
        assert.isTrue(flow.includes('onBack: this._options.onBackToLobby ?? this._options.onBackToGacha'));
        assert.isTrue(flow.includes('onClose: this._options.onBackToGacha'));
        assert.isFalse(flow.includes('點擊畫面繼續'  + "'"));
        assert.isTrue(flow.includes('GachaPullResult_view_star_up: canView'));
        assert.isTrue(flow.includes("strip?.on(Node.EventType.TOUCH_END, this._onNoticeTap)"));
        assert.isTrue(lobby.includes('onViewStarUp: () => { void this.openPendingStarUpBatch(); }'));
        assert.isTrue(lobby.includes('this._pendingStarUpBatch !== null);'), '有人升星才顯示看升星');
        assert.isTrue(lobby.includes('void services().ui.close(UIID.BloodlineMirrorAscension);'), '從結果頁開的升星頁，關掉回結果頁');
        assert.isTrue(lobby.includes('if (!auto) await shown;'));
    });

    suite.test('直式稀有度統計靠左排在一起；說話的卡有外框；底圖只在畫面開著時留著', () => {
        const find = (node: any): any => node.name === 'GachaPullResult_summary' ? node : (node.children ?? []).map(find).find(Boolean);
        const row = find(JSON.parse(read('assets/resources/ui-spec/layouts/gacha-pull-result.portrait.json')).root);
        assert.equals('center', row.layout.justifyContent);
        const used = row.children.reduce((sum: number, c: { width: number }) => sum + c.width, 0) + row.layout.spacingX * 2;
        assert.isTrue(used <= 996 / 2, '三個統計不散開');
        const flow = read('assets/scripts/ui/core/GachaFlowCoordinator.ts');
        assert.equals(3, flow.split('_markSpeaking(').length - 1, '開場、換卡各畫一次外框');
        assert.isTrue(flow.includes('ACTIVE_IN_HIERARCHY_CHANGED, draw'));
    });

    return suite;
}
