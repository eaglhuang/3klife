/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
/**
 * AcademyDeadButtons.test.ts — 學府外圍「按了沒反應／沒提示／去錯地方」清查（dc-60）
 * 修業中一定回得去；開畫面出錯要說一聲；入學鈕按不下去要看得到原因。
 */
import { assert, TestSuite } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { academyEnrollWideScreen } from '../assets/scripts/ui/coreux/AcademyEnrollWideLayout';

const load = (path: string): any => require(path);
const flowProto = (): any => load('../assets/scripts/ui/core/AcademyFlowController').AcademyFlowController.prototype;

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

export function createAcademyDeadButtonsSuite(): TestSuite {
    const suite = new TestSuite('AcademyDeadButtons 學府外圍按鈕都有回應');

    suite.test('修業中、候選名單沒有子嗣：學府入口照樣回修業畫面', () => {
        const LobbyScene = load('../assets/scripts/ui/scenes/LobbyScene').LobbyScene;
        let opened = 0;
        let guided = 0;
        const session = {
            roster: [], familyHost: { service: { members: () => [] } }, breedingBirthRecords: () => [],
            currentYear: 2, isReworkSave: () => false, isAcademyActive: true,
        };
        withServices({ session }, () => {
            const scene = Object.assign(Object.create(LobbyScene.prototype), {
                _academyFlow: { enrollHost: {}, openFromMenu: () => { opened++; return new Promise(() => undefined); } },
                _enqueueAcademyEmptyGuide: () => { guided++; },
            });
            scene._openAcademyFlow();
        });
        assert.equals(1, opened);
        assert.equals(0, guided);
    });

    suite.test('開入學畫面出錯：給一句提示，不無聲卡住', async () => {
        const toasts: string[] = [];
        const flow = Object.assign(Object.create(flowProto()), {
            _deps: { toast: (m: string) => toasts.push(m), isActive: () => false },
            _t: (key: string) => key,
            _hydrate: async () => undefined,
            openEnroll: async () => { throw new Error('boom'); },
        });
        await flow.openFromMenu();
        assert.equals('enroll.loading,sess.err.generic', toasts.join(','));
    });

    suite.test('培育中的子嗣：入學鈕按不下去時帶原因', () => {
        const flow = Object.assign(Object.create(flowProto()), {
            _deps: {
                tokensLeft: () => 1, isActive: () => false,
                nurtureBlockReasons: () => ['already-nurturing'],
            },
            _t: (key: string, ...args: unknown[]) => [key, ...args].join('|'),
            _childIndex: 0, _notice: '',
            enrollChildren: () => [{ id: 'c1', name: '甲', age: 16 }],
            _chosenMentors: () => [{ name: '師', uid: 'u' }], _mentorSlots: () => 1, _ancestors: new Set(),
            courseBiasAvailable: () => false,
        });
        const vm = flow._enrollModel();
        assert.isFalse(vm.canEnroll);
        assert.equals('enroll.err.failed|培育進行中', vm.notice);
    });

    suite.test('橫版入學畫面：入學鈕停用時看得到原因', () => {
        const NOTE = '這位子嗣正任主事，卸下後才能入學';
        const data = {
            view: { texts: { acEnrollNotice: NOTE, acEnrollConfirmLabel: '入學' }, actives: {}, enabled: { btnAcEnrollConfirm: false } },
            student: { artId: 'x' }, mentorArt: [], vm: { needToken: false, child: { stats: { str: 1, lea: 2, int: 3, pol: 4, cha: 5 } }, childCount: 1, mentors: [] },
        } as never;
        const screen = academyEnrollWideScreen(844, 390, data, (k) => k);
        assert.equals(1, screen.items.filter((i) => i.k === 'text' && i.text === NOTE).length);
    });

    return suite;
}
