/**
 * GeneralVersionGalleryPortrait1225.test.ts — 版本圖鑑直拿版面（派工 2026-12-25，PROG-2-12782）
 *
 * 直拿時用 general-version-gallery-main.portrait（1080×1920 設計）；橫拿沿用原版面不變。
 * 驗證：screen 宣告 layoutPortrait、直拿版面的節點 id 涵蓋控制器用到的全部 id、
 * 在 390×844／412×892／360×640 手機上字級 ≥ 12 CSS px、按鈕高 ≥ 44 CSS px、節點不出框。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { phoneCanvas, PHONES } from './helpers/PortraitPhoneScale';
import { GALLERY_CELL_SLOTS, GALLERY_GROUP_SLOTS, toGalleryLayoutState } from '../assets/scripts/core/systems/GeneralVersionGallery';

const ROOT = path.resolve(__dirname, '..');

interface LayoutNode {
    type: string;
    id?: string;
    name?: string;
    width?: number;
    height?: number;
    fontSize?: number;
    widget?: { top?: number; bottom?: number; left?: number; right?: number; hCenter?: boolean; vCenter?: boolean };
    children?: LayoutNode[];
}

function readJson<T>(rel: string): T {
    return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')) as T;
}

function allNodes(root: LayoutNode): LayoutNode[] {
    const out: LayoutNode[] = [];
    const walk = (n: LayoutNode): void => {
        out.push(n);
        for (const c of n.children ?? []) walk(c);
    };
    walk(root);
    return out;
}

/** 直拿版面的每個節點：左上角座標（設計單位），只給有 top/left 的節點做出框檢查。 */
function checkInside(root: LayoutNode, dw: number, dh: number, tag: string): void {
    const place = (n: LayoutNode, px: number, py: number, pw: number, ph: number): void => {
        const w = n.width ?? pw;
        const h = n.height ?? ph;
        const wd = n.widget ?? {};
        let x = px + (wd.left ?? 0);
        let y = py + (wd.top ?? 0);
        if (wd.right !== undefined && n.width !== undefined) x = px + pw - wd.right - w;
        if (wd.bottom !== undefined && n.height !== undefined) y = py + ph - wd.bottom - h;
        if (wd.hCenter) x = px + (pw - w) / 2;
        if (wd.vCenter) y = py + (ph - h) / 2;
        if (n.name !== 'GalleryBackdrop' && n.name !== 'GalleryRoot') {
            assert.isTrue(x >= -0.5 && y >= -0.5 && x + w <= dw + 0.5 && y + h <= dh + 0.5, `${tag} 節點出框：${n.name} (${x},${y},${w},${h})`);
        }
        for (const c of n.children ?? []) place(c, x, y, w, h);
    };
    place(root, 0, 0, dw, dh);
}

export function createGeneralVersionGalleryPortrait1225Suite(): TestSuite {
    const suite = new TestSuite('GeneralVersionGallery 直拿版面 (1225)');

    suite.test('screen 宣告直拿版面，且直拿版面涵蓋控制器與左右欄用到的全部 id', () => {
        const screen = readJson<{ layout: string; layoutPortrait?: string }>('assets/resources/ui-spec/screens/general-version-gallery-screen.json');
        assert.equals('general-version-gallery-main', screen.layout);
        assert.equals('general-version-gallery-main.portrait', screen.layoutPortrait ?? '');
        const portrait = readJson<{ canvas: { designWidth: number; designHeight: number }; root: LayoutNode }>(
            'assets/resources/ui-spec/layouts/general-version-gallery-main.portrait.json',
        );
        assert.equals(1080, portrait.canvas.designWidth);
        assert.equals(1920, portrait.canvas.designHeight);
        const ids = new Set(allNodes(portrait.root).map((n) => n.id).filter((x): x is string => !!x));
        const groups = [{ bloodlineId: 'BL', displayName: '趙雲', progressText: '收集 1/2', entries: [], ownedCount: 1, totalCount: 2, complete: false }];
        const state = toGalleryLayoutState(groups as never, 'BL');
        const need = new Set<string>(['galleryTitle', 'btnCloseGallery', 'selectedName', 'diffPanel', 'diffTitle', 'diffGenes', 'diffTactics', 'diffPortrait', 'sameNameLore']);
        for (let i = 0; i < GALLERY_GROUP_SLOTS; i++) {
            for (const p of ['groupRow', 'groupSelected', 'btnGroup', 'groupName', 'groupProgress']) need.add(`${p}_${i}`);
        }
        for (let i = 0; i < GALLERY_CELL_SLOTS; i++) {
            for (const p of ['cell', 'cellName', 'cellTitle', 'cellState', 'cellLimited']) need.add(`${p}_${i}`);
        }
        for (const id of need) assert.isTrue(ids.has(id), `直拿版面缺 id：${id}`);
        for (const key of Object.keys(state.texts)) {
            if (key === 'galleryTitle') continue;
            assert.isTrue(ids.has(key) || key.startsWith('diff') || key === 'selectedName', `文字鍵沒有對應節點：${key}`);
        }
    });

    suite.test('直拿版面：三種手機尺寸字級 ≥ 12 CSS px、按鈕高 ≥ 44 CSS px、節點不出框', () => {
        const portrait = readJson<{ canvas: { designWidth: number; designHeight: number }; root: LayoutNode }>(
            'assets/resources/ui-spec/layouts/general-version-gallery-main.portrait.json',
        );
        const dw = portrait.canvas.designWidth;
        const dh = portrait.canvas.designHeight;
        for (const [w, h] of PHONES) {
            const { scale } = phoneCanvas(w, h);
            const tag = `${w}x${h}`;
            for (const n of allNodes(portrait.root)) {
                if (n.type === 'label' && n.fontSize !== undefined) {
                    assert.isTrue(n.fontSize * scale >= 12, `${tag} 字級太小：${n.name} ${n.fontSize * scale}`);
                }
                if (n.type === 'button') {
                    assert.isTrue((n.height ?? 0) * scale >= 44, `${tag} 按鈕太矮：${n.name} ${(n.height ?? 0) * scale}`);
                }
            }
            checkInside(portrait.root, dw, dh, tag);
        }
    });

    return suite;
}
