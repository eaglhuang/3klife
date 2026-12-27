/**
 * AvatarFaceHold.test.ts — 頭像框持有記帳（學府離開貼圖未還）
 *
 * 用假載入器模擬資源管理器的持有次數（load +1、release -1）。
 * 驗證：load/drop 後持有歸零、重複 show 不累加、換人歸還舊的、載入中被收起或換人時載完即還。
 */
import { assert, TestSuite } from './TestRunner';
import { AvatarFaceHold, type FaceLoader, type FaceRef } from '../assets/scripts/ui/core/AvatarFaceHold';

interface Pending {
    id: string;
    resolve: (ref: FaceRef<string> | null) => void;
}

/** 假載入器：holders 記每個 path 的持有數；可手動控制載入何時完成。 */
class FakeLoader implements FaceLoader<string> {
    public readonly holders = new Map<string, number>();
    public readonly calls: string[] = [];
    public manual = false;
    private readonly _pending: Pending[] = [];

    load(id: string): Promise<FaceRef<string> | null> {
        this.calls.push(id);
        if (!this.manual) return Promise.resolve(this._hold(id));
        return new Promise((resolve) => this._pending.push({ id, resolve }));
    }

    /** 手動模式：完成最早一筆載入（null 表示找不到圖）。 */
    finishNext(ok = true): void {
        const p = this._pending.shift();
        if (!p) throw new Error('沒有等待中的載入');
        p.resolve(ok ? this._hold(p.id) : null);
    }

    release(ref: FaceRef<string>): void {
        const n = this.holders.get(ref.path) ?? 0;
        assert.isTrue(n > 0, `重複歸還：${ref.path}`);
        this.holders.set(ref.path, n - 1);
    }

    total(): number {
        let sum = 0;
        for (const n of this.holders.values()) sum += n;
        return sum;
    }

    private _hold(id: string): FaceRef<string> {
        const path = `avatar/${id}`;
        this.holders.set(path, (this.holders.get(path) ?? 0) + 1);
        return { path, frame: `frame:${id}` };
    }
}

const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

export function createAvatarFaceHoldSuite(): TestSuite {
    const suite = new TestSuite('AvatarFaceHold (頭像持有記帳)');

    suite.test('載入一次後收起，持有歸零', async () => {
        const loader = new FakeLoader();
        const hold = new AvatarFaceHold<string>(loader);
        let shown: string | null = null;
        hold.show('lu_bu', (f) => { shown = f; });
        await flush();
        assert.equals('frame:lu_bu', shown, '載入完成應回呼');
        assert.equals(1, loader.total(), '載入後持有 1');
        assert.equals('lu_bu', hold.shownId);
        hold.drop();
        assert.equals(0, loader.total(), '收起後持有應歸零');
        assert.equals(null, hold.shownId);
    });

    suite.test('同一武將重複重繪不累加持有', async () => {
        const loader = new FakeLoader();
        const hold = new AvatarFaceHold<string>(loader);
        for (let i = 0; i < 5; i++) {
            hold.show('lu_bu', () => undefined);
            await flush();
        }
        assert.equals(1, loader.calls.length, '同一張只應載入一次');
        assert.equals(1, loader.total(), '重繪後持有仍為 1');
        hold.drop();
        assert.equals(0, loader.total(), '收起後歸零');
    });

    suite.test('換人時先歸還舊的，只剩新的一份', async () => {
        const loader = new FakeLoader();
        const hold = new AvatarFaceHold<string>(loader);
        hold.show('lu_bu', () => undefined);
        await flush();
        hold.show('cao_cao', () => undefined);
        await flush();
        assert.equals(0, loader.holders.get('avatar/lu_bu') ?? 0, '舊頭像應已歸還');
        assert.equals(1, loader.holders.get('avatar/cao_cao') ?? 0, '新頭像持有 1');
        assert.equals(1, loader.total());
        hold.drop();
        assert.equals(0, loader.total());
    });

    suite.test('重複收起不會多還（不變負數）', async () => {
        const loader = new FakeLoader();
        const hold = new AvatarFaceHold<string>(loader);
        hold.show('lu_bu', () => undefined);
        await flush();
        hold.drop();
        hold.drop();
        hold.drop();
        assert.equals(0, loader.total());
        assert.equals(0, hold.heldCount);
    });

    suite.test('載入中被收起：載完即還，不回呼、不留持有', async () => {
        const loader = new FakeLoader();
        loader.manual = true;
        const hold = new AvatarFaceHold<string>(loader);
        let called = false;
        hold.show('lu_bu', () => { called = true; });
        hold.drop();
        loader.finishNext();
        await flush();
        assert.isTrue(!called, '過期載入不應回呼');
        assert.equals(0, loader.total(), '過期載入應立即歸還');
        assert.equals(null, hold.shownId);
    });

    suite.test('載入中換人：舊的結果被還，只保留最新的', async () => {
        const loader = new FakeLoader();
        loader.manual = true;
        const hold = new AvatarFaceHold<string>(loader);
        const shown: string[] = [];
        hold.show('lu_bu', (f) => shown.push(f));
        hold.show('cao_cao', (f) => shown.push(f));
        loader.finishNext();
        loader.finishNext();
        await flush();
        assert.equals(1, shown.length, '只回呼最新那一次');
        assert.equals('frame:cao_cao', shown[0]);
        assert.equals(0, loader.holders.get('avatar/lu_bu') ?? 0, '過期的 lu_bu 應歸還');
        assert.equals(1, loader.total(), '最後只持有 cao_cao 一份');
        hold.drop();
        assert.equals(0, loader.total());
    });

    suite.test('找不到圖（null）不持有、不回呼', async () => {
        const loader = new FakeLoader();
        loader.manual = true;
        const hold = new AvatarFaceHold<string>(loader);
        let called = false;
        hold.show('nobody', () => { called = true; });
        loader.finishNext(false);
        await flush();
        assert.isTrue(!called);
        assert.equals(0, loader.total());
        assert.equals(null, hold.shownId);
    });

    suite.test('載入中同一武將重複 show 不重載、不多持有', async () => {
        const loader = new FakeLoader();
        loader.manual = true;
        const hold = new AvatarFaceHold<string>(loader);
        const shown: string[] = [];
        hold.show('lu_bu', (f) => shown.push(f));
        hold.show('lu_bu', (f) => shown.push(f));
        hold.show('lu_bu', (f) => shown.push(f));
        assert.equals(1, loader.calls.length, '同一張載入中只應呼叫一次 load');
        assert.equals('lu_bu', hold.pendingId);
        loader.finishNext();
        await flush();
        assert.equals(1, shown.length, '只回呼一次');
        assert.equals(1, loader.total(), '只持有一份');
        assert.equals(null, hold.pendingId);
        hold.drop();
        assert.equals(0, loader.total());
    });

    return suite;
}
