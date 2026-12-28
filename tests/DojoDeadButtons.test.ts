/**
 * DojoDeadButtons.test.ts — 道場「按了沒反應／去錯地方」清查（dc-59）
 * 道場總覽要落在「看其他道場」名單；拜訪沒成要說原因；命槽「查看詳情」要有回應。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';

/* eslint-disable @typescript-eslint/no-explicit-any */
const read = (rel: string): string => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

export function createDojoDeadButtonsSuite(): TestSuite {
    const suite = new TestSuite('DojoDeadButtons 道場按鈕都有回應');

    suite.test('道場總覽：切到命頁後要打開「看其他道場」名單', () => {
        const src = read('assets/scripts/ui/scenes/LobbyScene.ts');
        const start = src.indexOf('private _onClickDojoBrowse(): void');
        const body = src.slice(start, src.indexOf('public onClickSpiritFamilyOverview', start));
        const tab = body.indexOf("showLegacyTab(this._resolveGeneralDetailRuntimeTab('Bloodline'))");
        assert.isTrue(tab >= 0 && body.indexOf('this._showDojoBrowsePage()') > tab);
        assert.isTrue(body.indexOf('openLineageDojoBrowse(tree)') > 0);
        assert.isTrue(body.indexOf("if (!config) { this._showToast(") > 0, '名冊沒人也要說一聲');
    });

    suite.test('還沒畫過分頁的宿主：打開名單回 false、不丟錯', () => {
        const { openLineageDojoBrowse } = require('../assets/scripts/ui/components/lineage/LineagePagesView');
        assert.isFalse(openLineageDojoBrowse({ getChildByName: () => null }));
    });

    suite.test('拜訪沒成功或出錯：摘要卡帶一句原因', () => {
        const src = read('assets/scripts/ui/components/lineage/LineagePagesView.ts');
        const start = src.indexOf('function visitCurrentDojo(');
        const body = src.slice(start, src.indexOf('function render(', start));
        assert.equals(2, body.split('requested.visitNotice = visitFailedText();').length - 1);
    });

    suite.test('命槽「查看詳情」有接點擊，按了有提示', () => {
        const { GeneralDetailBloodlineChild } = require('../assets/scripts/ui/components/general-detail/GeneralDetailBloodlineChild');
        const acts = new Map<string, () => unknown>();
        const fake = Object.assign(Object.create(GeneralDetailBloodlineChild.prototype), {
            hostNode: { getChildByPath: () => null },
            _set: () => undefined,
            _bindSpiritSlotClick: (name: string, _id: string, act: () => unknown) => { acts.set(name, act); },
        });
        fake._applySpiritSlot('zhang-fei');
        assert.isTrue(acts.has('SlotDetailButton'));
        const event = services().event as any;
        const own = Object.prototype.hasOwnProperty.call(event, 'emit');
        const orig = event.emit;
        const toasts: string[] = [];
        event.emit = (name: string, p: { message: string }) => { if (name === 'SHOW_TOAST') toasts.push(p.message); };
        try { acts.get('SlotDetailButton')!(); } finally { if (own) event.emit = orig; else delete event.emit; }
        assert.equals(1, toasts.length);
    });

    return suite;
}
