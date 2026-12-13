/**
 * AcademyUiTheme.test.ts
 *
 * 學府共用主題（PROG-2-11336 施工卡 A）：
 * 1. 色票皆為 #RRGGBB，academyHexToRgba 轉換正確，錯格式會丟例外
 * 2. 羊皮紙與深棕兩張 skin 含相同的全部槽名，皆能被 ACADEMY_SKIN_SLOTS 對應到
 * 3. color-rect 槽的 color 為合法色碼；label-style 槽字級不小於 30（設計單位）
 * 4. 設計稿用到的新文案鍵在四語系檔都存在，且值不為空
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    ACADEMY_DECK_PALETTE,
    ACADEMY_FONT_SIZES,
    ACADEMY_PARCHMENT_PALETTE,
    ACADEMY_SKIN_SLOTS,
    academyHexToRgba,
} from '../assets/scripts/ui/core/AcademyUiTheme';

const ROOT = path.resolve(__dirname, '..');
const SKIN_DIR = path.join(ROOT, 'assets/resources/ui-spec/skins');
const I18N_DIR = path.join(ROOT, 'assets/resources/i18n');
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];
const HEX = /^#[0-9a-fA-F]{6}$/;

interface SkinSlot {
    kind: string;
    color?: string;
    alpha?: number;
    fontSize?: number;
}

function readJson<T>(file: string): T {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

export function createAcademyUiThemeSuite(): TestSuite {
    const suite = new TestSuite('AcademyUiTheme');

    suite.test('色票皆為合法 #RRGGBB', () => {
        for (const [name, hex] of Object.entries({ ...ACADEMY_PARCHMENT_PALETTE, ...ACADEMY_DECK_PALETTE })) {
            assert.isTrue(HEX.test(hex), `色碼格式錯誤：${name}=${hex}`);
        }
    });

    suite.test('academyHexToRgba 轉換正確，錯格式丟例外', () => {
        const c = academyHexToRgba('#C9A34E', 128);
        assert.equals(0xc9, c.r, 'r');
        assert.equals(0xa3, c.g, 'g');
        assert.equals(0x4e, c.b, 'b');
        assert.equals(128, c.a, 'a');
        assert.equals(255, academyHexToRgba('#000000').a, '預設 alpha 255');
        let threw = false;
        try {
            academyHexToRgba('C9A34E');
        } catch {
            threw = true;
        }
        assert.isTrue(threw, '缺 # 應丟例外');
    });

    suite.test('羊皮紙與深棕 skin 含全部共用槽，且 id 正確', () => {
        const expected = Object.values(ACADEMY_SKIN_SLOTS);
        for (const file of ['academy-parchment-default.json', 'academy-deck-default.json']) {
            const skin = readJson<{ id: string; slots: Record<string, SkinSlot> }>(path.join(SKIN_DIR, file));
            assert.equals(file.replace(/\.json$/, ''), skin.id, `${file} id`);
            for (const slot of expected) {
                assert.isTrue(skin.slots[slot] !== undefined, `${file} 缺少槽 ${slot}`);
            }
            assert.equals(expected.length, Object.keys(skin.slots).length, `${file} 槽數`);
        }
    });

    suite.test('color-rect 色碼合法；label-style 字級不小於 30', () => {
        for (const file of ['academy-parchment-default.json', 'academy-deck-default.json']) {
            const skin = readJson<{ slots: Record<string, SkinSlot> }>(path.join(SKIN_DIR, file));
            for (const [name, slot] of Object.entries(skin.slots)) {
                if (slot.kind === 'color-rect') {
                    assert.isTrue(HEX.test(slot.color ?? ''), `${file} ${name} 色碼`);
                } else {
                    assert.isTrue((slot.fontSize ?? 0) >= 30, `${file} ${name} 字級過小`);
                }
            }
        }
        assert.isTrue(ACADEMY_FONT_SIZES.small >= 30, 'ACADEMY_FONT_SIZES.small');
    });

    suite.test('ui.academy.ux.* 鍵在四語系都存在且非空，且數量一致', () => {
        const dicts = LANGS.map((lang) => readJson<Record<string, string>>(path.join(I18N_DIR, `${lang}.json`)));
        const keys = Object.keys(dicts[0]).filter((k) => k.startsWith('ui.academy.ux.'));
        assert.isTrue(keys.length >= 90, `ui.academy.ux.* 鍵數過少：${keys.length}`);
        LANGS.forEach((lang, i) => {
            for (const key of keys) {
                const v = dicts[i][key];
                assert.isTrue(typeof v === 'string' && v.length > 0, `${lang} 缺少或空白：${key}`);
            }
            const count = Object.keys(dicts[i]).filter((k) => k.startsWith('ui.academy.ux.')).length;
            assert.equals(keys.length, count, `${lang} ui.academy.ux.* 鍵數`);
        });
    });

    return suite;
}
