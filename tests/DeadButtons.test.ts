/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
/** DeadButtons.test.ts — 大廳按鈕與導流按下去一定有反應：開得了就開，開不了就說原因。 */
import { resources } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { INITIAL_WALKER_STATE } from '../assets/scripts/core/systems/HallWalkerPlan';
import { LobbyGuideQueue } from '../assets/scripts/ui/core/LobbyGuideQueue';

// 用 require：靜態匯入會把整個大廳畫面拉進 tsconfig.test 的型別檢查
const load = (path: string): any => require(path);
const lobbyClass = (): any => load('../assets/scripts/ui/scenes/LobbyScene').LobbyScene;

/** 換掉 services() 的幾個欄位，跑完還原 */
function withServices(fakes: Record<string, unknown>, body: () => void): void {
    const loader = services() as any;
    const old = Object.keys(fakes).map((key) => [key, Object.getOwnPropertyDescriptor(loader, key)] as const);
    for (const [key, value] of Object.entries(fakes)) Object.defineProperty(loader, key, { configurable: true, get: () => value });
    try { body(); }
    finally {
        for (const [key, descriptor] of old) {
            if (descriptor) Object.defineProperty(loader, key, descriptor); else Reflect.deleteProperty(loader, key);
        }
    }
}

function fakes(session: Record<string, unknown>, toasts: string[]): Record<string, unknown> {
    return {
        session,
        event: { emit: (name: string, data: { message: string }) => { if (name === 'SHOW_TOAST') toasts.push(data.message); } },
        i18n: { t: (key: string) => key, tr: (_key: string, zh: string) => zh },
    };
}

function scene(fields: Record<string, unknown>): any {
    const lobby = Object.create(lobbyClass().prototype);
    Object.assign(lobby, { _lobbyHall: null, _guideQueue: new LobbyGuideQueue() }, fields);
    return lobby;
}

const NO_CHILD = {
    canOpenEnrollView: false, messageKey: 'ui.academy.empty_guard.no_child_desc', messageParams: { minAge: 15 },
    actionButtonTextKey: 'ui.academy.empty_guard.btn_go_matchmaker', actionRedirectRoute: 'matchmaker',
};

export function createDeadButtonsSuite(): TestSuite {
    const suite = new TestSuite('DeadButtons (大廳按了要有反應)');

    suite.test('按學府進不去：當下就說原因，導流卡照樣排入', () => {
        const toasts: string[] = [];
        withServices(fakes({}, toasts), () => {
            const lobby = scene({});
            lobby._enqueueAcademyEmptyGuide(NO_CHILD);
            assert.equals('ui.academy.empty_guard.no_child_desc', toasts.join('|'));
            assert.equals('academy-empty-guide', lobby._guideQueue.peek()?.id);
        });
    });

    suite.test('學府導流「找媒人」：直接開媒人窗，不是再排一張卡', () => {
        const opened: unknown[] = [];
        const offer = { open: true, notice: '', remaining: 1, candidates: [] };
        withServices(fakes({ matchmakerOffer: () => offer, isAdultHousehold: () => true }, []), () => {
            const lobby = scene({ _openMatchmakerDialog: (notice: unknown) => { opened.push(notice); } });
            lobby._enqueueAcademyEmptyGuide(NO_CHILD);
            lobby._guideQueue.peek()!.onAccept();
            assert.equals(1, opened.length);
            assert.isFalse(lobby._guideQueue.hasPending);
        });
    });

    suite.test('學府導流「找媒人」開不了：成年家門也要說原因', () => {
        const toasts: string[] = [];
        const offer = { open: false, notice: '媒婆服務即將開放', remaining: 0, candidates: [] };
        withServices(fakes({ matchmakerOffer: () => offer, isAdultHousehold: () => true }, toasts), () => {
            const lobby = scene({});
            lobby._enqueueAcademyEmptyGuide(NO_CHILD);
            toasts.length = 0;
            lobby._guideQueue.peek()!.onAccept();
            assert.equals('媒婆服務即將開放', toasts.join('|'));
        });
    });

    suite.test('孩童與大人同場：導流與自薦的「！」不掛在孩童頭上', () => {
        const roster = [{ id: 'kid', age: 15 }, { id: 'adult', age: 20 }];
        const session = {
            roster, randomSource: () => 0.5,
            hallCandidates: () => roster.map((g) => ({ id: g.id, favorite: false, assigned: false })),
            hallStageProfile: (id: string) => ({ name: id, title: '' }),
            idleProposalIds: () => ['kid'],
        };
        const info = (resources as any).getInfoWithPath;
        (resources as any).getInfoWithPath = () => ({});
        try {
            withServices(fakes(session, []), () => {
                const queue = new LobbyGuideQueue();
                queue.enqueue({ id: 'officer-promotion', priority: 'officer-promotion', markStyle: 'promotion', guideSpeech: 's', acceptLabel: 'a', declineLabel: 'd', actionId: 'x' });
                const lobby = scene({ _guideQueue: queue, _hallBoard: null, _hallWalkerState: INITIAL_WALKER_STATE, _pendingPromotionGuide: null, _promotionGuideGeneralId: null });
                Object.defineProperty(lobby, 'isValid', { value: true });
                const cast = lobby._buildHallCast(null);
                assert.equals(2, cast.generals.length, '孩童照樣在大廳走動');
                assert.equals('adult', [...cast.taskMarkIds].join());
                assert.equals('adult', queue.anchorGeneralId);
            });
        } finally {
            (resources as any).getInfoWithPath = info;
        }
    });

    suite.test('畫面還沒掛好就按入口：說原因，不無聲', () => {
        const silent: string[] = [];
        const openers: Array<[string, unknown[]]> = [
            ['_openJournalHub', []], ['openGeneralJournal', []], ['_openBattleReview', []], ['_openTournament', []],
            ['_openWishAltar', []], ['openMentorCardDetail', [{}, '']], ['_openDestinyShop', []], ['_openSageOracle', [null]],
        ];
        withServices(fakes({}, []), () => {
            for (const [name, args] of openers) {
                let said = 0;
                const lobby = scene({
                    _showNotOpenYet: () => { said++; }, _destinyPoolOf: () => null,
                    _wishOffer: { wishAltarHost: null, openWishAltar: () => undefined },
                });
                Object.defineProperty(lobby, '_gachaPoolIndex', { configurable: true, value: 0 });
                void lobby[name](...args);
                if (said !== 1) silent.push(name);
            }
            const { LobbyRecordsPanels } = load('../assets/scripts/ui/scenes/lobby/LobbyRecordsPanels');
            const { LobbyCodexPanels } = load('../assets/scripts/ui/scenes/lobby/LobbyCodexPanels');
            let said = 0;
            const ctx = { showNotOpenYet: () => { said++; } };
            new LobbyRecordsPanels(ctx).openHonorWall();
            if (said !== 1) silent.push('openHonorWall');
            new LobbyCodexPanels(ctx).openUltimateCodex();
            if (said !== 2) silent.push('openUltimateCodex');
        });
        assert.equals('', silent.join());
    });

    return suite;
}
