/**
 * GachaTenClaimOnce.test.ts - the destiny ten-pull is claimed once, however often its exits fire.
 * The global tap guard is not involved: the coordinator handlers are called directly.
 */
import { Node } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { fakeDrawing } from './GachaTenPortraitModel.test';
import { fixture } from './LobbyOpeningPanels.test';
import { PremiumButton } from '../assets/scripts/ui/components/PremiumButton';
import type { GachaFlowCoordinator as Coordinator } from '../assets/scripts/ui/core/GachaFlowCoordinator';

// The coordinator's imports reach 'cc/env', which only the engine provides
const Module = require('module');
const load = Module._load;
Module._load = function (request: string, parent: unknown, isMain: boolean) {
    if (request === 'cc/env') return { EDITOR: false, PREVIEW: false };
    return load.call(this, request, parent, isMain);
};
const { GachaFlowCoordinator } = require('../assets/scripts/ui/core/GachaFlowCoordinator');

const flush = () => new Promise<void>(resolve => setImmediate(resolve));

interface Exits {
    _onResultBack(): void;
    _onResultClose(): void;
}

export function createGachaTenClaimOnceSuite(): TestSuite {
    const suite = new TestSuite('GachaTenClaimOnce (destiny ten-pull claimed once)');

    for (const exit of ['gold button', 'close card']) {
        suite.test(`${exit} fired twice, then again after the claim: one new game, one stage advance`, async () => {
            const f = fixture();
            let claims = 0;
            const start = f.session.startNewGameWithStarters.bind(f.session);
            f.session.startNewGameWithStarters = async (...args: Parameters<typeof start>) => { claims++; return start(...args); };
            await f.panels.mountDestiny();
            f.panels.openDestiny();
            await flush();
            const confirm = (): void => f.click('DestinyOpeningHost', 'btnDestinyConfirm');

            const restore = fakeDrawing();
            const attach = PremiumButton.attach;
            const on = Node.prototype.on;
            const answers: Array<() => void> = [];
            PremiumButton.attach = (_node, options) => { answers.push(options.onClick!); return undefined as unknown as PremiumButton; };
            Reflect.set(Node.prototype, 'on', (type: string, callback: () => void): void => {
                if (type === Node.EventType.TOUCH_END) answers.push(callback);
            });
            try {
                const stage = new Node('GachaPullResult_stage');
                new Node('screen').addChild(stage);
                const coordinator: Coordinator = Object.create(GachaFlowCoordinator.prototype);
                Object.assign(coordinator, {
                    _options: {}, _portraitPage: true, _confirmDialog: null, _resultRepullPending: false,
                    _portraitBatch: { count: 10, topLabel: 'SSR', topName: 'x', topId: '', freeReroll: true },
                    _showcaseBinder: { getNode: () => stage },
                    _resultBackAction: confirm, _resultCloseAction: confirm,
                });
                const exits = coordinator as unknown as Exits;
                const leave = (): void => {
                    if (exit === 'gold button') { exits._onResultBack(); exits._onResultBack(); return; }
                    answers.length = 0;
                    exits._onResultClose();
                    // Order of attach: No panel, No button, Yes panel, Yes button
                    const yes = answers.slice(2);
                    yes.forEach(answer => answer());
                    yes.forEach(answer => answer());
                };
                leave();
                await flush();
                await flush();
                leave();
                await flush();
            } finally {
                Reflect.set(Node.prototype, 'on', on);
                PremiumButton.attach = attach;
                restore();
            }
            assert.equals(1, claims);
            assert.equals(1, f.events.filter(e => e === 'destiny-locked').length);
            assert.equals(f.session.roster.length, new Set(f.session.roster.map(g => g.id)).size);
        });
    }

    return suite;
}
