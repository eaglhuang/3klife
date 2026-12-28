/**
 * IntelGranaryPanelFixes.test.ts — 情報糧倉 Duet2 第3、6、7 條的靜態斷言。
 *
 * 3. 兌換成功、打聽成功後立刻存檔（埠 save → session.save）。
 * 6. 城卡打探鈕的國家判斷：依該城城主，己方城與無主城不給打探。
 * 7. 文字與底色不掛在同一節點（底色 Graphics 在上層節點，文字 Label 在子節點）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

const ROOT = path.resolve(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf-8');

export function createIntelGranaryPanelFixesSuite(): TestSuite {
    const suite = new TestSuite('IntelGranaryPanelFixes（情報糧倉 Duet2 第3、6、7 條）');

    suite.test('第3條：打聽成功後呼叫存檔埠', () => {
        const src = read('assets/scripts/ui/components/IntelGranaryPanel.ts');
        assert.isTrue(/if \(r\.ok\) this\._port\.save\(\);/.test(src), 'buy-save-missing');
    });

    suite.test('第3條：兌換成功後呼叫存檔埠（失敗不存）', () => {
        const src = read('assets/scripts/ui/components/IntelGranaryPanel.ts');
        assert.isTrue(/if \(r\.ok\) \{\s*this\._notice = '';\s*this\._amountSel = 0;\s*this\._port\.save\(\);/.test(src), 'exchange-save-missing');
    });

    suite.test('第3條：埠把 save 接到 session.save（吞掉錯誤）', () => {
        const src = read('assets/scripts/ui/components/IntelGranaryPort.ts');
        assert.isTrue(src.includes('save: () => { void session.save().catch(() => undefined); }'), 'port-save-missing');
    });

    suite.test('第6條：打探鈕國家依城主判斷，不再寫死 null', () => {
        const src = read('assets/scripts/ui/world/WorldMapEntry.ts');
        assert.isFalse(src.includes('nationId: () => null'), 'nation-still-null');
        assert.isTrue(src.includes('nationId: () => this._intelNationId()'), 'nation-not-wired');
        assert.isTrue(/if \(!owner \|\| owner === PLAYER_OWNER_ID\) return null;/.test(src), 'player-city-not-excluded');
    });

    suite.test('第7條：_slot 不把 Label 與 Graphics 掛在同一節點', () => {
        const src = read('assets/scripts/ui/components/IntelGranaryPanel.ts');
        const start = src.indexOf('private _slot(');
        const end = src.indexOf('private _button(');
        assert.isTrue(start >= 0 && end > start, 'slot-not-found');
        const body = src.slice(start, end);
        assert.isTrue(body.includes('node.addComponent(Graphics)'), 'bg-not-on-node');
        assert.isTrue(body.includes('textNode.addComponent(Label)'), 'label-not-on-child');
        assert.isFalse(/\bnode\.addComponent\(Label\)/.test(body), 'label-still-on-same-node');
    });

    return suite;
}
