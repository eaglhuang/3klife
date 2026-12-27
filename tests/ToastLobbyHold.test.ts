// @spec-source → 大廳彈窗不要蓋進學府（總PM 12/27）：大廳要聞收著、子頁提示照出、回大廳一則不漏
import { assert, TestSuite } from './TestRunner';
import { ToastQueue } from '../assets/scripts/ui/core/ToastQueue';
import { ToastMessage } from '../assets/scripts/ui/components/ToastMessage';

export function createToastLobbyHoldSuite(): TestSuite {
    const suite = new TestSuite('大廳要聞在子頁先收著');

    /** 畫面換成紀錄；drain 模擬每句播完接下一句 */
    function rig() {
        const shown: string[] = [];
        const toast = new ToastMessage() as any;
        toast.node = { active: false };
        toast._present = async (t: { message: string }) => { shown.push(t.message); };
        const drain = () => {
            for (let next = toast._queue.next(Date.now() / 1000); next; next = toast._queue.next(Date.now() / 1000)) shown.push(next.message);
        };
        return { toast: toast as ToastMessage, shown, drain };
    }
    const news = Array.from({ length: 9 }, (_, i) => `換季要聞${i + 1}`);

    suite.test('進子頁前後則數一樣：9 則要聞進時 0、回大廳 9，順序照舊', () => {
        const { toast, shown, drain } = rig();
        toast.setLobbyHeld(true);
        for (const message of news) void toast.show(message, 3, { lobby: true });
        void toast.show('學員入學完成', 2);
        drain();
        assert.equals('學員入學完成', shown.join());
        shown.length = 0;
        toast.setLobbyHeld(false);
        drain();
        assert.equals(news.join(), shown.join());
    });

    suite.test('進子頁時大廳正在排隊的要聞也收走；子頁的提示留著', () => {
        const { toast, shown, drain } = rig();
        void toast.show('要聞甲', 3, { lobby: true });
        void toast.show('一般乙', 2);
        void toast.show('要聞丙', 3, { lobby: true });
        shown.length = 0;
        toast.setLobbyHeld(true);
        drain();
        assert.equals('一般乙', shown.join());
        shown.length = 0;
        toast.setLobbyHeld(false);
        drain();
        assert.equals('要聞甲,要聞丙', shown.join());
    });

    suite.test('大廳場景換掉（子頁裡離開）收著的不丟，下一個大廳補播', () => {
        const first = rig();
        first.toast.setLobbyHeld(true);
        void first.toast.show('要聞丁', 3, { lobby: true });
        const second = rig();
        second.toast.setLobbyHeld(false);
        second.drain();
        assert.equals('要聞丁', second.shown.join());
    });

    suite.test('排隊滿了只丟一般句，要聞一則不丟', () => {
        const queue = new ToastQueue<{ message: string; keep?: boolean }>();
        queue.offer({ message: '首句' }, 100);
        for (const message of news) queue.offer({ message, keep: true }, 100);
        for (let i = 0; i < 10; i++) queue.offer({ message: `一般${i}` }, 100);
        const rest = queue.drain().slice(1);
        assert.equals(9, rest.filter((t) => t.keep).length);
        assert.equals(6, rest.filter((t) => !t.keep).length);
    });

    suite.test('大廳接線：換季、年紀、生死這類提示都標成大廳要聞', () => {
        const lobby = require('fs').readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8') as string;
        assert.isTrue((lobby.match(/lobby: true/g) ?? []).length >= 24);
        assert.isTrue(lobby.includes("emit('TOAST_HOLD_LOBBY', { on })"));
    });

    return suite;
}
