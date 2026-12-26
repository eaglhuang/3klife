/** 學府視窗開著時轉向的重建判斷、事件長選項換行（實玩回報 v57） */
import { assert, TestSuite } from './TestRunner';
import { fitLandscapeHost } from '../assets/scripts/ui/core/PortraitScaleFit';
import { tierOf } from '../assets/scripts/ui/core/ScreenOrientationTier';
import { readFileSync } from 'fs';
import { join } from 'path';
import { anyAcademyHostOpen, hostNeedsScaleFit, isAcademyHostName, redrawAcademyHost, rememberAcademyView } from '../assets/scripts/ui/core/AcademyRotateRedraw';
import { eventChoiceBlocks, drawEventChoices, splitChoiceLabel } from '../assets/scripts/ui/coreux/AcademyMobileEventChoices';
import { uxLineCount, UX_LINE, type UxItem, type UxText, type UxButton } from '../assets/scripts/ui/coreux/UxDraw';
import { PHONES, phoneCanvas } from './helpers/PortraitPhoneScale';

const BUTTONS = [
    { action: 'eventA', label: 'A 答以兵爭大勢（天時牌更常出現、智力 +15）', enabled: true },
    { action: 'eventB', label: 'B 答以仁德教化（人和牌更常出現、政治 +15）', enabled: true },
];

export function createAcademyRotatePopup1224Suite(): TestSuite {
    const suite = new TestSuite('AcademyRotatePopup1224');

    suite.test('只有開著的學府宿主才算學府開著', () => {
        assert.isTrue(isAcademyHostName('AcademyEnrollHost'));
        assert.isFalse(isAcademyHostName('LobbyHallHost'));
        assert.isTrue(anyAcademyHostOpen([{ name: 'AcademyEnrollHost', active: true }]));
        assert.isFalse(anyAcademyHostOpen([{ name: 'AcademyEnrollHost', active: false }, { name: 'ShopHost', active: true }]));
    });

    suite.test('轉向重建後只重畫開著且畫過的宿主', () => {
        const calls: unknown[] = [];
        const flow = { redrawAfterRebuild: (h: unknown) => { calls.push(h); } };
        const host = { node: { name: 'AcademyEnrollHost', active: false }, binder: null } as unknown as Parameters<typeof redrawAcademyHost>[0];
        redrawAcademyHost(host, flow);
        rememberAcademyView(host, { texts: {}, actives: {}, enabled: {}, fills: {} });
        redrawAcademyHost(host, flow);
        assert.equals(calls.length, 0);
        (host.node as { active: boolean }).active = true;
        redrawAcademyHost(host, flow);
        assert.equals(calls.length, 1);
    });

    suite.test('沒有直版版面的學府宿主：橫拿掛載也要套整頁縮放', () => {
        for (const name of ['AcademyTacticReplaceHost', 'AcademySummerEventHost', 'AcademyEventHost']) {
            assert.isTrue(hostNeedsScaleFit(name, false, tierOf(name), false), name);
            assert.isTrue(hostNeedsScaleFit(name, true, tierOf(name), false), name);
            assert.isFalse(hostNeedsScaleFit(name, false, tierOf(name), true), name);
        }
        // 其他宿主照舊只在直拿掛載時套
        assert.isFalse(hostNeedsScaleFit('WarehouseHost', false, 'scalable', false));
        assert.isTrue(hostNeedsScaleFit('WarehouseHost', true, 'scalable', false));
        assert.isFalse(hostNeedsScaleFit('MarriageProposalHost', true, 'scalable', false));
        assert.isFalse(hostNeedsScaleFit('AcademyInterruptHost', true, tierOf('AcademyInterruptHost'), false));
        const lobby = readFileSync(join(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.contains(lobby, 'if (hostNeedsScaleFit(hostName, portraitAtMount, tierOf(hostName), host.hasPortraitVariant)) fitLandscapeHost(hostNode);');
    });

    suite.test('橫拿套過縮放的宿主：轉直拿整頁縮進畫布、轉回橫拿還原', () => {
        const canvas = { width: 2337, height: 1080 };
        let resize: () => void = () => undefined;
        const parent = { isValid: true, getComponent: () => canvas, on: (_: string, fn: () => void) => { resize = fn; }, off: () => undefined };
        const backdrop = { getComponent: () => ({ setContentSize: () => undefined }), setPosition: () => undefined, destroy: () => undefined };
        let scale = 1;
        const transform = { anchorX: 0.5, anchorY: 0.5, setContentSize: () => undefined };
        const host = {
            parent, children: [], getChildByName: () => backdrop, once: () => undefined, setPosition: () => undefined,
            setScale: (x: number) => { scale = x; },
            getComponent: (type: { name?: string }) => (type?.name === 'Widget' ? null : transform),
        };
        fitLandscapeHost(host as never);
        assert.equals(scale, 1);
        Object.assign(canvas, { width: 1080, height: 2337 });
        resize();
        assert.equals(scale, 1080 / 1920);
        Object.assign(canvas, { width: 2337, height: 1080 });
        resize();
        assert.equals(scale, 1);
    });

    suite.test('長選項完整保留、字框裝得下全部行數、按鈕手機上至少 60px', () => {
        for (const [dw, dh] of PHONES) {
            const c = phoneCanvas(dw, dh);
            const k = Math.min(c.width / 390, c.height / 720);
            const width = c.width / k - 16;
            const blocks = eventChoiceBlocks(BUTTONS, width);
            const out: UxItem[] = [];
            const rects = drawEventChoices(out, BUTTONS, blocks, 8, 100, width);
            const texts = out.filter((i): i is UxText => i.k === 'text');
            assert.isFalse(texts.some((t) => t.text.includes('…')));
            for (const b of BUTTONS) {
                const { title, note } = splitChoiceLabel(b.label);
                for (const part of [title, note]) {
                    const t = texts.find((x) => x.text === part)!;
                    assert.isTrue(!!t && !!t.wrap, part);
                    assert.isTrue(t.h >= uxLineCount(part, t.size, t.w) * t.size * UX_LINE - 0.5, part);
                    assert.isTrue(t.size * k * c.scale >= 14, `字 ${t.size * k * c.scale}`);
                }
            }
            for (const b of out.filter((i): i is UxButton => i.k === 'button')) assert.isTrue(b.h * k * c.scale >= 60, `鈕 ${b.h * k * c.scale}`);
            assert.isTrue(rects[1].y >= rects[0].y + rects[0].h, '兩顆不重疊');
        }
    });

    return suite;
}
