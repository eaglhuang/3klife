// @spec-source → 戰鬥勝利結算畫面規格書.md (doc_spec_1605)
/**
 * ResultScreenFit — the result boards stay inside a phone screen (375 wide upright, 844 wide on its side).
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { TestSuite, assert } from './TestRunner';
import { classicCardZoom, victoryPanelFit } from '../assets/scripts/ui/components/ResultFitSize';
import landscape from '../assets/resources/ui-spec/layouts/result-popup-victory.json';
import portrait from '../assets/resources/ui-spec/layouts/result-popup-victory.portrait.json';

const CARD = { w: 1120, h: 944 };
const PHONES = [{ w: 375, h: 667 }, { w: 375, h: 812 }, { w: 844, h: 390 }];

/** Design-space visible size of a 1920x1080 canvas on a phone, and css px per design unit. */
function screen(frame: { w: number; h: number }): { visible: { w: number; h: number }; css: number } {
    const css = Math.min(frame.w / 1920, frame.h / 1080);
    return { visible: { w: frame.w / css, h: frame.h / css }, css };
}

interface LayoutNode {
    name?: string;
    width?: number | string;
    layout?: { paddingLeft?: number; paddingRight?: number; spacingX?: number; cellWidth?: number; constraintNum?: number };
    children?: unknown[];
}

function find(node: LayoutNode, name: string): LayoutNode | null {
    if (node.name === name) return node;
    for (const child of node.children ?? []) {
        const hit = find(child as LayoutNode, name);
        if (hit) return hit;
    }
    return null;
}

export function createResultScreenFitSuite(): TestSuite {
    const suite = new TestSuite('ResultScreenFit');

    suite.test('defeat card stays on screen at 375 and 844 wide', () => {
        for (const frame of PHONES) {
            const { visible, css } = screen(frame);
            const zoom = classicCardZoom(visible, CARD);
            assert.isTrue(CARD.w * zoom * css <= frame.w + 0.5);
            assert.isTrue(CARD.h * zoom * css <= frame.h + 0.5);
        }
    });

    suite.test('upright defeat card takes about nine tenths of the width', () => {
        const { visible, css } = screen({ w: 375, h: 812 });
        const share = CARD.w * classicCardZoom(visible, CARD) * css / 375;
        assert.isTrue(share > 0.89 && share < 0.91);
    });

    suite.test('landscape defeat card keeps its design size', () => {
        assert.equals(1, classicCardZoom(screen({ w: 844, h: 390 }).visible, CARD));
    });

    suite.test('victory board fits the screen width both ways', () => {
        for (const frame of PHONES) {
            const { visible, css } = screen(frame);
            const fit = victoryPanelFit(visible);
            const designW = fit.orientation === 'portrait' ? 1080 : landscape.canvas.designWidth;
            assert.isTrue(designW * fit.scale * css <= frame.w + 0.5);
        }
    });

    suite.test('upright loot grid fits inside its panel', () => {
        const root: LayoutNode = portrait.root;
        const panel = find(root, 'LootPanel')?.layout;
        const card = find(root, 'Card')?.layout;
        const grid = find(root, 'LootRow')?.layout;
        assert.isTrue(!!panel && !!card && !!grid);
        const columns = grid?.constraintNum ?? 0;
        const used = columns * (grid?.cellWidth ?? 0) + (columns - 1) * (grid?.spacingX ?? 0);
        const inner = portrait.canvas.designWidth - 2 * 24 - (card?.paddingLeft ?? 0) - (card?.paddingRight ?? 0);
        assert.isTrue(used <= inner - (panel?.paddingLeft ?? 0) - (panel?.paddingRight ?? 0));
    });

    suite.test('both boards sit on a full-screen mask that survives the victory switch and eats touches', () => {
        const source = readFileSync(join(__dirname, '..', 'assets/scripts/ui/components/ResultPopupComposite.ts'), 'utf8');
        assert.isTrue(source.includes('this._coverScreen(fit);'));
        assert.isTrue(source.includes('mask.addComponent(BlockInputEvents);'));
        assert.isTrue(source.includes("child.name !== MASK_NODE"));
        assert.isTrue(source.includes('const MASK_COLOR = new Color(12, 29, 64, 255);'));
    });

    suite.test('victory: report sits above the loot, frames ignore the upright zoom, hero text is centred', () => {
        const source = readFileSync(join(__dirname, '..', 'assets/scripts/ui/components/VictoryResultComposite.ts'), 'utf8');
        assert.isTrue(source.includes("binder.getNode('lootPanel') : null"));
        assert.isTrue(source.includes('const zoom = (): number => this.node.scale?.x || 1;'));
        assert.isTrue(source.includes('this._centerHeroText(infoW);'));
        const text = find(portrait.root, 'ReportText') as { widget?: { top?: number; bottom?: number } } | null;
        assert.equals(28, text?.widget?.top);
        assert.equals(28, text?.widget?.bottom);
    });

    suite.test('tutor bubble: flat backing, height follows the text, gap under the retry button', () => {
        const source = readFileSync(join(__dirname, '..', 'assets/scripts/ui/components/ResultPopupComposite.ts'), 'utf8');
        assert.isTrue(source.includes("binder.getNode('AmiBubble'), RESULT_POPUP_FILL.panel, false)"));
        assert.isTrue(source.includes('this._layoutAmiBubble(cardNode, this._amiCard.tag, this._amiCard.line);'));
        assert.isTrue(source.includes('Math.max(height, retryH) + AMI_PAD.below'));
    });

    return suite;
}
