// @spec-source → 直屏戰果頁的明細頁：結算行列得出來、沒有明細就不出按鈕、晚到的行不遺失
import { Label, Node, UITransform } from 'cc';
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { battleResultView, type BattleResultInput } from '../assets/scripts/ui/coreux/BattleResultModel';
import { battleResultScreen } from '../assets/scripts/ui/coreux/BattleResultLayout';
import { battleResultText } from '../assets/scripts/ui/coreux/BattleResultText';
import { battleResultInputOf } from '../assets/scripts/ui/coreux/BattleResultWire';
import { withNodes } from './UiKit.test';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const t = battleResultText();
const input = (details: readonly string[], result = 'player-win'): BattleResultInput => battleResultInputOf({
    lookup: (key: string) => key, show: { result, generalId: 'liu-bei' }, verdict: '', nextStep: '', victory: null,
    highlights: null, replayAllowed: true, details,
});
const names = (view: ReturnType<typeof battleResultView>): string[] => battleResultScreen(390, 844, view, t).items
    .flatMap((i) => (i.k === 'button' ? [i.name] : []));

export function createBattleResultDetailsSuite(): TestSuite {
    const suite = new TestSuite('BattleResultDetails (戰果頁明細)');

    suite.test('有明細才出「明細」鈕；空行不算', () => {
        assert.isFalse(names(battleResultView(input(['', '  ']), 'main', t)).includes('BtnResultDetails'));
        for (const result of ['player-win', 'enemy-win']) {
            const view = battleResultView(input(['俘虜一人', '虎符 +1'], result), 'main', t);
            assert.isTrue(names(view).includes('BtnResultDetails'), result);
        }
    });

    suite.test('明細頁有返回鈕與清單範圍，兩種屏都過版面檢查', () => {
        const view = battleResultView(input(['教官券 ×10']), 'details', t);
        assert.equals('教官券 ×10', view.details.join(','));
        for (const size of UX_TEST_SIZES) {
            const screen = battleResultScreen(size.w, size.h, view, t, size.insets);
            assert.isTrue(!!screen.list && screen.list.h > 200, `${size.w}x${size.h} 清單太矮`);
            assert.equals('', checkUxScreen(size, screen.frame, screen.items).join('；'));
        }
    });

    suite.test('翻譯申請檔與文字表同值', () => {
        const req = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../i18n-requests/dc-66-result-details.json'), 'utf8')) as { requests: { key: string; zhTW: string }[] };
        const text = input([]).detailsText!;
        assert.equals(`${text.button},${text.title}`, req.requests.map((r) => r.zhTW).join());
    });
    suite.test('直屏開窗帶明細；窗開前追加與開窗後晚到的行都進明細頁', () => withNodes(async () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const orientation = require('../assets/scripts/ui/core/OrientationManager') as { peekOrientation: () => string };
        const original = orientation.peekOrientation;
        // 畫面元件替身少了幾個成員，只在本條補上
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const cc = require('cc') as { Widget: { prototype: { updateAlignment?: () => void } }; Button: { Transition?: unknown; EventType?: unknown } };
        const oldAlign = cc.Widget.prototype.updateAlignment;
        const oldTransition = cc.Button.Transition;
        const oldEvent = cc.Button.EventType;
        cc.Widget.prototype.updateAlignment = () => undefined;
        const nodeProto = Node.prototype as unknown as { getSiblingIndex?: () => number };
        const oldSibling = nodeProto.getSiblingIndex;
        nodeProto.getSiblingIndex = () => 0;
        cc.Button.Transition = oldTransition ?? { NONE: 0, COLOR: 1, SPRITE: 2, SCALE: 3 };
        cc.Button.EventType = oldEvent ?? { CLICK: 'click' };
        orientation.peekOrientation = () => 'portrait';
        try {
            const canvas = new Node('Canvas'); canvas.addComponent(UITransform).setContentSize(720, 1280);
            // 用 require 載入：頂層 import 會把整串畫面檔拉進型別檢查
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            const mod = require('../assets/scripts/ui/components/ResultPopupComposite') as {
                ResultPopupComposite: new () => { showResult(result: string, details?: string): Promise<void>; hide(): void; appendDetails(lines: string[]): void };
            };
            const popup = new mod.ResultPopupComposite();
            const host = new Node('Popup'); host.parent = canvas; host.active = false;
            const internals = popup as unknown as Record<string, unknown>;
            internals['node'] = host;
            internals['_initialized'] = true;
            internals['preloadAvatar'] = () => {};

            popup.appendDetails(['開窗前追加']);
            await popup.showResult('player-win', '俘虜一人');
            popup.appendDetails(['晚到的裝備']);
            const page = internals['_newPage'] as { _input: { details: string[] }; act(a: string): void; mode: string };
            assert.equals('俘虜一人,開窗前追加,晚到的裝備', page._input.details.join(','));
            page.act('details');
            assert.equals('details', page.mode);
            const rows: string[] = [];
            const walk = (n: Node): void => { const label = n.getComponent(Label); if (n.name.startsWith('Row') && label) rows.push(label.string); n.children.forEach(walk); };
            walk(host);
            assert.equals('俘虜一人,開窗前追加,晚到的裝備', rows.join(','));
            page.act('back');
            assert.equals('main', page.mode);
            popup.hide();
        } finally {
            orientation.peekOrientation = original;
            cc.Widget.prototype.updateAlignment = oldAlign;
            cc.Button.Transition = oldTransition;
            cc.Button.EventType = oldEvent;
            nodeProto.getSiblingIndex = oldSibling;
        }
    }));


    return suite;
}
