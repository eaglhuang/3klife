/**
 * 店門清單：大按鈕上方的店景縮圖（framed）底下要有底板蓋滿，清單框與縮圖之間不露出底圖（破圖感）。
 */
import { assert, TestSuite } from './TestRunner';
import { shopRosterScreen, type ShopRosterView } from '../assets/scripts/ui/coreux/ShopRosterLayout';

const BG = 'life/scenes/mkt_clinic/texture';
const VIEW: ShopRosterView = {
    bg: BG, shopName: '醫館', sub: '店裡有 1 位', keeperLine: '', keeperSurname: '華',
    more: (n) => `還有 ${n} 位`, idle: '在店裡閒坐', enterLabel: '進去', leaveLabel: '離開',
    rows: [{ id: 'zhao', name: '趙雲', activity: '在店裡閒坐' }],
    direct: [{ action: 'entry:0', label: '進去', icon: BG }],
    closeLabel: '關閉',
} as ShopRosterView;

type Box = { k: 'box'; style: string; x: number; y: number; w: number; h: number };
type Img = { k: 'image'; path: string; framed?: boolean; x: number; y: number; w: number; h: number };

export function createShopRosterBackdropSuite(): TestSuite {
    const suite = new TestSuite('ShopRoster 縮圖底板（破圖感；醫館／藥鋪／布莊）');
    const sizes: [number, number][] = [[1280, 720], [390, 844], [820, 1180]];
    for (const [w, h] of sizes) {
        suite.test(`${w}×${h}：縮圖底下有底板蓋滿，且與清單框之間沒有縫`, () => {
            const { items } = shopRosterScreen(w, h, VIEW);
            const img = items.find((i) => i.k === 'image' && (i as Img).framed === true && (i as Img).path === BG) as Img | undefined;
            assert.isTrue(!!img, '應有一張 framed 店景縮圖');
            if (!img) return;
            const panel = items.find((i) => i.k === 'box' && (i as Box).style === 'panel') as Box | undefined;
            assert.isTrue(!!panel, '應有清單框');
            if (!panel) return;
            const backs = items.filter((i) => i.k === 'box' && (i as Box).style === 'panel') as Box[];
            const cover = backs.some((b) => b.y <= img.y + 1e-6 && b.y + b.h >= img.y + img.h - 1e-6 && b.x <= img.x + 1e-6 && b.x + b.w >= img.x + img.w - 1e-6);
            assert.isTrue(cover, '縮圖範圍沒有底板蓋住，底圖露出');
            const seam = backs.some((b) => b.y <= panel.y + panel.h + 1e-6 && b.y + b.h >= img.y - 1e-6 && b !== panel);
            assert.isTrue(seam, '清單框與縮圖之間露出底圖（縫）');
        });
    }
    return suite;
}
