// New-player walkthrough of v60: ten-pull page, tutorial wording, popups in turn
import { assert, TestSuite } from './TestRunner';
import { popupNoteLeft, SCOUT_PLATES } from '../assets/scripts/ui/core/BattlePopupMaterialPlan';
import { onboardingLines } from '../assets/scripts/ui/core/OnboardingCardLogic';

interface SpecNode { name?: string; width?: number; height?: number; styleSlot?: string; widget?: { top?: number; left?: number | string; right?: number | string }; children?: SpecNode[]; skinLayers?: { height: number }[] }

function readJson<T>(rel: string): T {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as typeof import('fs');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as typeof import('path');
    return JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8')) as T;
}

export function createNewPlayerPolish1226Suite(): TestSuite {
    const suite = new TestSuite('NewPlayerPolish1226');

    suite.test('ten-pull portrait: buttons clear of the cards, inside the page, title centred', () => {
        const spec = readJson<{ root: SpecNode }>('assets/resources/ui-spec/layouts/gacha-pull-result.portrait.json');
        const skin = readJson<{ slots: Record<string, { horizontalAlign?: string }> }>('assets/resources/ui-spec/skins/gacha-pull-result.skin.json');
        const all = new Map<string, SpecNode>();
        const walk = (n: SpecNode): void => { if (n.name) all.set(n.name, n); (n.children ?? []).forEach(walk); };
        walk(spec.root);
        const at = (name: string): { top: number; bottom: number } => {
            const n = all.get(`GachaPullResult_${name}`);
            const top = n?.widget?.top ?? 0;
            return { top, bottom: top + (n?.height ?? 0) };
        };
        assert.isTrue(at('footer').top - at('grid').bottom >= 40, 'gap under the cards');
        assert.isTrue(at('footer').bottom <= 1850, 'footer above the home bar');
        for (let i = 0; i < 10; i++) {
            const card = all.get(`GachaPullResult_card_${i}`);
            for (const layer of card?.skinLayers ?? []) assert.isTrue(layer.height <= (card?.height ?? 0), `card ${i} artwork stays inside the card`);
        }
        for (const name of ['repull', 'back']) assert.isTrue((all.get(`GachaPullResult_${name}`)?.height ?? 0) * 375 / 1080 >= 43, `${name} is tall enough to tap`);
        for (const name of ['title', 'subtitle']) {
            const n = all.get(`GachaPullResult_${name}`);
            assert.equals(540, Number(n?.widget?.left ?? 0) + (n?.width ?? 0) / 2, `${name} box is centred`);
            assert.equals('CENTER', skin.slots[n?.styleSlot ?? '']?.horizontalAlign, `${name} text is centred`);
        }
    });

    suite.test('tutorial text never splits a quoted name nor starts a line with punctuation', () => {
        for (const locale of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const table = readJson<Record<string, string>>(`assets/resources/i18n/${locale}.json`);
            for (const key of Object.keys(table).filter((k) => /^ui\.onboarding\.\w+\.action$/.test(k))) {
                for (const width of [600, 700, 888, 1288]) {
                    const out = onboardingLines(table[key], width, 48);
                    assert.equals(table[key].replace(/\s/g, ''), out.replace(/\s/g, ''), 'no character is lost');
                    for (const line of out.split('\n')) {
                        assert.isTrue(!/^[，。！？、；：」』）]/.test(line), `${locale} ${key}: ${line}`);
                        const open = (line.match(/「/g) ?? []).length;
                        assert.equals(open, (line.match(/」/g) ?? []).length, `${locale} ${key}: ${line}`);
                    }
                }
            }
        }
    });

    suite.test('lobby windows hold the toasts while they are open', () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const fs = require('fs') as typeof import('fs');
        const modals = fs.readFileSync('assets/scripts/ui/scenes/lobby/LobbyEventModals.ts', 'utf8');
        const lobby = fs.readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8');
        assert.isTrue(/_ticking = true;\s+this\._ctx\.holdBanners\?\.\(true\)/.test(modals), 'held on open');
        assert.isTrue(/_ticking = false;\s+this\._ctx\.holdBanners\?\.\(false\)/.test(modals), 'released when idle');
        assert.isTrue(lobby.includes("this._holdBanners('eventModals', on)"), 'wired in the lobby');
    });

    suite.test('captive window, landscape: the four options fill the width with a small gap', () => {
        const all = new Map<string, SpecNode>();
        const walk = (n: SpecNode): void => { if (n.name) all.set(n.name, n); (n.children ?? []).forEach(walk); };
        walk(readJson<{ root: SpecNode }>('assets/resources/ui-spec/layouts/prisoner-disposal-main.json').root);
        for (const [left, right] of [['Persuade', 'Recruit'], ['Imprison', 'Release']]) {
            const a = all.get(`BtnOpt${left}`);
            const b = all.get(`BtnOpt${right}`);
            assert.isTrue(a?.width === undefined && b?.width === undefined, 'no fixed width');
            const gap = parseFloat(String(a?.widget?.right)) + parseFloat(String(b?.widget?.left)) - 100;
            assert.isTrue(gap > 0 && gap <= 3, `gap ${gap}%`);
        }
    });

    suite.test('scout window: the note takes the place of a hidden button', () => {
        assert.equals(396, popupNoteLeft(72, 300, true));
        assert.equals(72, popupNoteLeft(72, 300, false));
        assert.equals('scoutAutofillNote', SCOUT_PLATES.find((p) => p.id === 'btnScoutAutofill')?.noteId);
    });

    suite.test('sub menu buttons are at least 44 css px tall and stay on the menu, both orientations', () => {
        for (const file of ['lobby-city-hub-main', 'lobby-city-hub-main.portrait']) {
            const spec = readJson<{ root: SpecNode }>(`assets/resources/ui-spec/layouts/${file}.json`);
            const menu = spec.root.children?.find((n) => n.name === 'SubMenu');
            const buttons = (menu?.children ?? []).filter((n) => n.name?.startsWith('BtnSub'));
            assert.equals(7, buttons.length);
            for (const b of buttons) {
                assert.isTrue((b.height ?? 0) * 375 / 1080 >= 44, `${file} ${b.name}`);
                assert.isTrue((b.widget?.top ?? 0) + (b.height ?? 0) < (menu?.height ?? 0), `${file} ${b.name} on the menu`);
            }
        }
    });

    return suite;
}
