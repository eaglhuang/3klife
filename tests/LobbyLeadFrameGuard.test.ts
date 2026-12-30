/**
 * LobbyLeadFrameGuard.test.ts — 大廳主將立繪守衛（PROG-2-12481）
 * 立繪 SpriteFrame 被別處釋放（銷毀）後，大廳不得再掛上空殼；守衛判斷為純函式。
 */
import { assert, TestSuite } from './TestRunner';
import { isUsableLobbyLeadFrame, presentLobbyLead } from '../assets/scripts/ui/core/LobbyLeadPresentation';

export function createLobbyLeadFrameGuardSuite(): TestSuite {
    const suite = new TestSuite('大廳主將立繪守衛（PROG-2-12481）');

    suite.test('有效且有貼圖的 frame 可用', () => {
        assert.isTrue(isUsableLobbyLeadFrame({ isValid: true, texture: {} }));
        assert.isTrue(isUsableLobbyLeadFrame({ texture: {} }));
    });

    suite.test('已銷毀（isValid=false）或無貼圖的 frame 不可用', () => {
        assert.isFalse(isUsableLobbyLeadFrame({ isValid: false, texture: {} }));
        assert.isFalse(isUsableLobbyLeadFrame({ isValid: true, texture: null }));
        assert.isFalse(isUsableLobbyLeadFrame({ isValid: false, texture: null }));
    });

    suite.test('null／undefined 不可用', () => {
        assert.isFalse(isUsableLobbyLeadFrame(null));
        assert.isFalse(isUsableLobbyLeadFrame(undefined));
    });

    suite.test('載入回來的 frame 已失效時，大廳不掛上它', async () => {
        const dead = { isValid: false, texture: null as unknown };
        const live = { isValid: true, texture: {} as unknown };
        const shown: unknown[] = [];
        const load = async (): Promise<typeof dead> => dead;
        await presentLobbyLead<typeof dead>({ id: 'wei-yan', name: '魏延' }, {
            setTexts: () => undefined,
            setVisible: () => undefined,
            isCurrent: () => true,
            load,
            setFrame: frame => { if (isUsableLobbyLeadFrame(frame)) shown.push(frame); },
        });
        assert.equals(0, shown.length);
        const shown2: unknown[] = [];
        await presentLobbyLead<typeof live>({ id: 'wei-yan', name: '魏延' }, {
            setTexts: () => undefined,
            setVisible: () => undefined,
            isCurrent: () => true,
            load: async () => live,
            setFrame: frame => { if (isUsableLobbyLeadFrame(frame)) shown2.push(frame); },
        });
        assert.equals(1, shown2.length);
    });

    return suite;
}
