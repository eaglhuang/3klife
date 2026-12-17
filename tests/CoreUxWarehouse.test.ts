import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import type { InventoryRecord } from '../assets/scripts/core/systems/InventoryProjection';
import { warehouseCapacity, warehouseExpandGemCost } from '../assets/scripts/core/systems/WarehouseCapacity';
import { GEAR_DEFINITIONS } from '../assets/scripts/core/systems/GearDefinitions';
import { gearIconPath } from '../assets/scripts/ui/core/ItemIconArt';
import type { UxButton, UxImage, UxInsets, UxItem } from '../assets/scripts/ui/coreux/UxDraw';
import { WarehouseFlow, type WarehouseFlowHost } from '../assets/scripts/ui/coreux/WarehouseFlow';
import { warehousePerPage, warehouseScreen, type UxScreen } from '../assets/scripts/ui/coreux/WarehouseLayout';
import { WAREHOUSE_TEXT, warehouseText } from '../assets/scripts/ui/coreux/WarehouseText';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const t = warehouseText();
const read = (rel: string) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8'));
const GEARS = ['STEEL_SPEAR', 'TWIN_SWORDS', 'RING_POMMEL_SABER', 'XILIANG_WARHORSE', 'JADE_PENDANT', 'JADE_RUYI', 'THOUSAND_CHARACTER', 'GREEN_DRAGON_GLAIVE', 'LEATHER_ARMOR', 'RED_HARE', 'IMPERIAL_SEAL', 'PACK_HORSE'];
const SLOT: Record<string, string> = { STEEL_SPEAR: 'WEAPON', TWIN_SWORDS: 'WEAPON', RING_POMMEL_SABER: 'WEAPON', XILIANG_WARHORSE: 'MOUNT', JADE_PENDANT: 'ACCESSORY', JADE_RUYI: 'TREASURE', THOUSAND_CHARACTER: 'TOME', GREEN_DRAGON_GLAIVE: 'WEAPON', LEATHER_ARMOR: 'ARMOR', RED_HARE: 'MOUNT', IMPERIAL_SEAL: 'TREASURE', PACK_HORSE: 'MOUNT' };
const QUAL: Record<string, string> = { STEEL_SPEAR: 'R', TWIN_SWORDS: 'SR', RING_POMMEL_SABER: 'N', XILIANG_WARHORSE: 'R', JADE_PENDANT: 'R', JADE_RUYI: 'R', THOUSAND_CHARACTER: 'N', GREEN_DRAGON_GLAIVE: 'SSR', LEATHER_ARMOR: 'N', RED_HARE: 'SSR', IMPERIAL_SEAL: 'SSR', PACK_HORSE: 'N' };

function rec(i: number, over: Partial<InventoryRecord> = {}): InventoryRecord {
    const key = GEARS[i % GEARS.length];
    return { Inventory_ID: `inv-${i}`, Item_Type: 'OTHER', Slot_Type: SLOT[key], Bound_General_UID: null, Quantity: 1, Quality: QUAL[key], Source_Type: 'SHOP', Display_Bucket: 'GEAR', Is_Displayed: false, Attributes: {}, Gear_ID: `GEAR_${SLOT[key]}_${key}`, ...over } as InventoryRecord;
}

function rig(count: number, o: { gems?: number; expansions?: number; used?: number; over?: (i: number) => Partial<InventoryRecord> } = {}) {
    let recs = Array.from({ length: count }, (_, i) => rec(i, o.over?.(i)));
    let expansions = o.expansions ?? 0;
    let gems = o.gems ?? 1500;
    const s = { spent: 0 };
    const host: WarehouseFlowHost = {
        records: () => recs, expansions: () => expansions, gems: () => gems, ...(o.used !== undefined ? { used: () => o.used! } : {}),
        expand: () => { const c = warehouseExpandGemCost(expansions); if (gems < c) return false; gems -= c; s.spent += c; expansions++; return true; },
        setLocked: (id, locked) => { const r = recs.find((x) => x.Inventory_ID === id); if (!r) return false; recs = recs.map((x) => (x === r ? { ...x, isLocked: locked } : x)); return true; },
    };
    const flow = new WarehouseFlow(host);
    const draw = (w = 1920, h = 1080, insets?: UxInsets): UxScreen => flow.draw(w, h, insets);
    const button = (name: string, w = 1920, h = 1080): UxButton | undefined => draw(w, h).items.find((i): i is UxButton => i.k === 'button' && i.name === name);
    const texts = (w = 1920, h = 1080): string => draw(w, h).items.map((i) => (i.k === 'text' ? i.text : i.k === 'button' ? `${i.label ?? ''}` : '')).join('|');
    return { flow, s, draw, button, texts, gems: () => gems, expansions: () => expansions };
}

export function createCoreUxWarehouseSuite(): TestSuite {
    const suite = new TestSuite('CoreUxWarehouse（倉庫新畫面）');

    suite.test('點格子選中，說明出現名字、種類品質、加成；不再有上一件／下一件', () => {
        const h = rig(8);
        h.flow.act(`pick:inv-1`);
        const x = h.texts();
        assert.isTrue(x.includes('雌雄雙股劍') && x.includes('武器　SR') && x.includes('武力 +38  智力 +24'), x);
        assert.isTrue(!x.includes('上一件') && !x.includes('下一件'));
        assert.equals(undefined, h.button('BtnWhPrev'));
    });

    suite.test('鎖起來是金鈕、鎖住後變一般顏色的「解鎖」；格子角落出現「鎖」', () => {
        const h = rig(8);
        h.flow.act('pick:inv-1');
        assert.equals('gold', h.button('BtnWhLock')!.style);
        assert.equals('鎖起來', h.button('BtnWhLock')!.label);
        h.flow.act('lock');
        assert.equals('dark', h.button('BtnWhLock')!.style);
        assert.equals('解鎖', h.button('BtnWhLock')!.label);
        assert.isTrue(h.texts().includes('已經鎖住了，不會不小心賣掉。') === false && h.texts().includes('鎖住了。'));
        assert.isTrue(h.draw().items.some((i) => i.k === 'text' && i.text === '鎖'));
        h.flow.act('lock');
        assert.equals('gold', h.button('BtnWhLock')!.style);
    });

    suite.test('有裝備圖的放圖；沒圖的在圖的位置寫名字，圖載入失敗也寫名字', () => {
        const items = rig(12).draw().items;
        const pics = items.filter((i): i is UxImage => i.k === 'image' && i.path.startsWith('sprites/'));
        assert.isTrue(pics.some((i) => i.path === 'sprites/items/gear_refined_steel_spear'));
        assert.isTrue(pics.every((i) => !!i.miss?.text), '每張圖都要有失敗時的名字');
        assert.equals('百鍊鋼槍', pics.find((i) => i.path.endsWith('gear_refined_steel_spear'))!.miss!.text);
        // 青龍偃月刀沒有圖：圖的位置寫名字，下面的名字照舊
        assert.isTrue(items.filter((i) => i.k === 'text' && i.text === '青龍偃月刀').length >= 2);
    });

    suite.test('各種螢幕：圖載入失敗改寫的名字不出界、不蓋到別的字、字夠大', () => {
        for (const size of UX_TEST_SIZES) {
            const s = rig(12, { over: (i) => ({ isLocked: true, Quantity: i + 1 }) }).draw(size.w, size.h, size.insets);
            const shown = s.items.map((i): UxItem => (i.k === 'image' && i.miss ? i.miss : i));
            const errors = checkUxScreen(size, s.frame, shown);
            assert.equals('', errors.join('\n'));
        }
    });

    suite.test('裝備圖對照：id 都在定義表裡、沒有重複配圖；還沒確認的留空', () => {
        const paths = GEAR_DEFINITIONS.map((d) => gearIconPath(d.id)).filter((p): p is string => !!p);
        assert.equals(20, paths.length);
        assert.equals(20, new Set(paths).size);
        assert.equals('sprites/items/gear_dapple_horse', gearIconPath('GEAR_MOUNT_PACK_HORSE'));
        for (const id of ['GEAR_MOUNT_RED_HARE', 'GEAR_WEAPON_PLACEHOLDER', '', null]) assert.equals(null, gearIconPath(id));
    });

    suite.test('排序三種可切；品質框色 R 藍、SR 紫、SSR 金；選中用亮框', () => {
        const h = rig(12);
        const names = () => h.draw().items.filter((i): i is UxButton => i.k === 'button' && /^BtnWhTile/.test(i.name)).map((b) => b.style);
        assert.isTrue(names().includes('rowSSR') && names().includes('rowSR') && names().includes('rowR'));
        assert.equals('rowOn', names()[0], '預設選第一件');
        h.flow.act('sort:2');
        assert.equals('acquired', h.flow.sort);
        h.flow.act('sort:1');
        assert.equals('type', h.flow.sort);
    });

    suite.test('擴大倉庫：多放 20 件先問，價格 50、100、200、200；先不要不扣；靈玉不夠不擴', () => {
        const h = rig(5, { gems: 1000 });
        const costs: number[] = [];
        for (let i = 0; i < 4; i++) {
            h.flow.act('expand');
            assert.equals('confirm', h.flow.modal);
            const line = h.draw().items.map((x) => (x.k === 'text' ? x.text : '')).find((s) => s.includes('花掉靈玉')) ?? '';
            costs.push(Number(/靈玉 (\d+)/.exec(line)![1]));
            if (i === 0) { h.flow.act('no'); assert.equals(0, h.s.spent); h.flow.act('expand'); }
            h.flow.act('yes');
        }
        assert.equals('50,100,200,200', costs.join());
        assert.equals(550, h.s.spent);
        assert.equals(130, warehouseCapacity(h.expansions()));
        const poor = rig(5, { gems: 10 });
        poor.flow.act('expand'); poor.flow.act('yes');
        assert.equals(0, poor.s.spent);
        assert.isTrue(poor.texts().includes('靈玉不夠，要 50，現在有 10。'));
    });

    suite.test('放滿了一進來就跳出擴大倉庫；放到最大時「多放 20 件」變灰', () => {
        const full = rig(3, { used: 50 });
        assert.equals('confirm', full.flow.modal);
        assert.isTrue(full.draw().items.some((i) => i.k === 'text' && i.text === '現在放滿了：50／50。'));
        const notFull = rig(3, { used: 49 });
        assert.equals(null, notFull.flow.modal);
        const max = rig(3, { expansions: 8, used: 200 });
        assert.equals(null, max.flow.modal, '已經最大就不問');
        assert.equals(true, max.button('BtnWhExpand')!.disabled);
        assert.equals('none', max.flow.act('expand').kind);
    });

    suite.test('倉庫空的：置中提示卡；翻頁：橫屏一頁 10、直屏 9', () => {
        const e = rig(0);
        assert.isTrue(e.texts().includes('倉庫還是空的'));
        const h = rig(25);
        assert.equals('10/9', `${warehousePerPage(1920, 1080)}/${warehousePerPage(390, 844)}`);
        assert.equals(10, h.draw().items.filter((i) => i.k === 'button' && /^BtnWhTile/.test(i.name)).length);
        h.flow.act('page:1');
        assert.isTrue(h.texts().includes('2 / 3'));
        const picked = h.flow.selectedId;
        h.draw(390, 844);
        assert.equals(picked, h.flow.selectedId, '轉向不跳掉');
    });

    suite.test('各種螢幕：整頁、已鎖、擴大確認都不出界、不重疊、字與按鈕夠大', () => {
        const errors: string[] = [];
        const many = rig(180, { expansions: 7, over: (i) => (i % 7 === 0 ? { isLocked: true, Quantity: 12 } : {}) });
        const few = rig(3);
        const none = rig(0);
        for (const size of UX_TEST_SIZES) {
            const per = warehousePerPage(size.w, size.h, size.insets);
            const check = (h: ReturnType<typeof rig>, from = 0, withModal = false): void => {
                const sc = warehouseScreen(size.w, size.h, h.flow.view(per), t, size.insets);
                void withModal;
                errors.push(...checkUxScreen(size, sc.frame, sc.items.slice(from)));
            };
            for (const h of [many, few, none]) check(h);
            for (let i = 0; i < 3; i++) { many.flow.act('page:1'); check(many); }
            for (let i = 0; i < 3; i++) many.flow.act('page:-1');
            many.flow.act('pick:inv-7');
            check(many);
            const base = warehouseScreen(size.w, size.h, many.flow.view(per), t, size.insets).items.length;
            many.flow.act('expand');
            check(many, base);
            many.flow.act('no');
        }
        assert.equals('', errors.slice(0, 12).join('\n'));
    });

    suite.test('翻譯申請檔與備援表同值；沿用的舊字與正式語系檔同值', () => {
        const id = fs.readdirSync(path.join(__dirname, '../i18n-requests')).find((f) => /^PROG-2-12446\.json$/.test(f))!;
        const asked = new Map<string, string>(read(`i18n-requests/${id}`).requests.map((r: { key: string; zhTW: string }): [string, string] => [r.key, r.zhTW]));
        const parts = fs.readdirSync(path.join(__dirname, '../assets/resources/i18n/parts')).filter((f) => f.endsWith('.zh-TW.json'));
        const zh: Record<string, string> = Object.assign({}, ...parts.map((f) => read(`assets/resources/i18n/parts/${f}`)), read('assets/resources/i18n/zh-TW.json'));
        for (const [key, text] of Object.entries(WAREHOUSE_TEXT)) assert.equals(text, asked.get(key) ?? zh[key], key);
    });

    return suite;
}
