// 橫拿背景鋪滿的樣本頁（設定）：底圖鋪滿整個寬度，字與按鈕留在左右安全區內
import { TestSuite, assert } from './TestRunner';
import { settingsBackupScreen, settingsConfirmScreen, settingsMainScreen, type SettingsScreen } from '../assets/scripts/ui/coreux/SettingsLayout';

// 844×390 的手機：設計單位高 1080，左右瀏海各 47～59 CSS px
const W = 2337;
const H = 1080;
const t = ((key: string) => key) as never;

export function createFullBleedSettingsSuite(): TestSuite {
    const suite = new TestSuite('FullBleedSettings');

    for (const css of [47, 59]) {
        const side = Math.round(css * H / 390);
        const insets = { left: side, right: side, top: 0, bottom: 0 };
        const screens: Array<[string, () => SettingsScreen]> = [
            ['首頁', () => settingsMainScreen(W, H, { back: 'b', toggles: { bgm: true, sfx: true, reduceMotion: false, hitStop: true, autoPause: true }, backup: { year: 1, season: 1, generals: 3 } as never, version: 'v' }, t, insets)],
            ['備份', () => settingsBackupScreen(W, H, { back: 'b', canImport: true, status: 's' }, t, insets)],
            ['確認', () => settingsConfirmScreen(W, H, { kind: 'restore', title: 'x', body: 'y', ok: 'ok', current: null, backup: null, status: '', busy: false, messageOnly: false }, t, insets)],
        ];
        for (const [name, build] of screens) {
            suite.test(`${name}（左右各 ${css}px）：字與鈕在安全區內、底圖鋪滿`, () => {
                const { frame, items } = build();
                const s = frame.scale;
                let widest = 0;
                for (const i of items) {
                    const box = i as { k: string; x?: number; w?: number };
                    if (typeof box.x !== 'number' || typeof box.w !== 'number') continue;
                    if (box.x <= 0.5) widest = Math.max(widest, box.w * s);
                    if (box.k !== 'button' && box.k !== 'text') continue;
                    assert.isTrue(box.x * s >= side - 1 && (box.x + box.w) * s <= W - side + 1, `${box.k} ${Math.round(box.x * s)}～${Math.round((box.x + box.w) * s)}`);
                }
                assert.isTrue(widest >= W - 1, `底圖寬 ${Math.round(widest)}`);
            });
        }
    }

    return suite;
}
