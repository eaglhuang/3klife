/**
 * LifeStoryHostWire.test.ts — 武將自己過日子：接線結構檢查（讀原始碼，不載入 Cocos 節點）
 */
import * as fs from 'fs';
import { TestSuite, assert } from './TestRunner';

const SCENE = 'assets/scripts/ui/life/cocos/LifeProtoScene.ts';
const HOST = 'assets/scripts/ui/life/cocos/LifeStoryHost.ts';
const FLOW = 'assets/scripts/ui/life/LifeStoryFlow.ts';
const read = (f: string): string => fs.readFileSync(f, 'utf8');
function body(src: string, head: string, next: string): string {
    const a = src.indexOf(head);
    const b = src.indexOf(next, a + head.length);
    assert.isTrue(a >= 0 && b > a, `找不到 ${head}`);
    return src.slice(a, b);
}

export function createLifeStoryHostWireSuite(): TestSuite {
    const suite = new TestSuite('LifeStoryHostWire (武將自己過日子 接線)');

    suite.test('每幀 tick 在走位之後；換時段取消；離場用 step 釋放', () => {
        const s = read(SCENE);
        assert.isTrue(s.indexOf('this.story?.tickStory(dt)') > s.indexOf('this.stepActors(dt);'), 'tick 要在 stepActors 之後');
        assert.contains(body(s, 'private recompute(', 'private syncClockUi'), 'this.story?.onSlotChanged()');
        const d = body(s, 'public onDestroy()', "step('slotSkip.destroy'");
        assert.contains(d, "step('story.dispose', () => this.story?.dispose())");
        assert.contains(s, 'this.story = null;');
    });

    suite.test('watching 重用跳過鈕的條件（不含劇場自己），不抄一份', () => {
        const w = body(read(SCENE), 'watching: () =>', 'interrupted:');
        assert.contains(w, 'canWatchStory(this.slotSkipState())');
        assert.contains(w, 'this.practiceSceneId');
    });

    suite.test('取消路徑不 commit；結算只在 commit cue；分段不會卡排程器', () => {
        const h = read(HOST);
        const cancel = body(h, 'public cancelStory()', '// ──');
        assert.notContains(cancel, 'commit(');
        assert.notContains(cancel, 'emit(');
        assert.contains(cancel, 'this.director.done(perf.weight, null');
        assert.contains(h, "else if (cue === 'commit') this.commit(perf)");
        assert.contains(body(h, 'private startWalk(', 'private commit('), 'open.indexOf(dest) < 0');
        assert.contains(h, 'if (!watching) return; // 疊層開著：暫停，不取消');
        assert.contains(h, 'perf.slotSeq !== this.o.slotSeq()');
    });

    suite.test('釋放：取消訂閱、清事件簿、清圖示與泡泡', () => {
        const dsp = body(read(HOST), 'public dispose()', '\n}\n');
        assert.contains(dsp, 'this.cancelStory()');
        assert.contains(dsp, 'this.unsub?.()');
        assert.contains(dsp, 'this.log.clear()');
        const h = read(HOST);
        assert.contains(h, "ICON_NODE = 'LifeStoryIcon'");
        assert.contains(body(h, 'private clearVisuals()', '// ──'), 'BUBBLE_NODE');
    });

    suite.test('好感只在有動作代號時套；用正式武將 id；心情走現有 clampMood', () => {
        const f = read(FLOW);
        assert.contains(f, 'plan.affinityActionId !== null && targetId !== null');
        const s = read(SCENE);
        assert.contains(s, 'services().session.applyFriendshipAction(id, a, b)');
        assert.contains(s, 'st.mood = clampMood((st.mood ?? 0) + delta)');
        assert.contains(s, 'realId: this.realIdOfActor(a.id)');
    });

    suite.test('寫死的 Loyal 改讀真實個性', () => {
        const s = read(SCENE);
        assert.notContains(s, "personality: 'Loyal'");
        assert.contains(s, 'personalityFrom(this.rosterPersonalityOf(present.id))');
    });

    suite.test('點小人：why 走 toast（不蓋需求條與劇情頁），且在需求條之後；往事只偶爾出現', () => {
        const s = read(SCENE);
        const tap = body(s, 'private onPersonTapped(', 'private readonly chatTaps');
        assert.isTrue(tap.indexOf('this.social?.showNeeds(hit.id)') < tap.indexOf('this.showStoryWhy(hit)'));
        assert.contains(body(s, 'private showStoryWhy(', 'public debugStory()'), "services().event.emit('SHOW_TOAST'");
        assert.contains(read(HOST), 'this.rnd() >= RECALL_CHANCE');
        assert.contains(read(HOST), 'typeof e.extra.rule');
        assert.contains(s, 'if (recalled) return recalled;');
    });

    suite.test('debug 方法與 Flow 不放中文、不用 for..of', () => {
        const s = read(SCENE);
        assert.contains(s, 'public debugStory()');
        assert.contains(s, 'public debugStoryFire(weight: LifeHappeningWeight)');
        for (const f of [FLOW, HOST]) {
            assert.isFalse(/for\s*\([^)]*\sof\s/.test(read(f)), `${f} 不可 for..of`);
        }
        assert.isFalse(/[\u4e00-\u9fff]/.test(read(FLOW).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')), 'Flow 不放中文字串');
    });

    // ─── 存檔接續接線 ───

    suite.test('record 只在結算（commit）時呼叫一次；接 recordStory 選填接口，沒接就不做', () => {
        const h = read(HOST);
        const commit = body(h, 'private commit(', '/** 取消');
        assert.equals(1, commit.split('this.record(res.event)').length - 1, 'commit 內只呼叫一次 record');
        const rec = body(h, 'public record(', 'public savedPair(');
        assert.contains(rec, 'if (this.disposed || !this.o.recordStory) return;');
        assert.contains(rec, 'storyRealId(map, h.actorId)');
        assert.contains(rec, 'this.savedSlot = -1;');
        assert.contains(h, 'recordStory?(h: LifeHappening): void;');
    });

    suite.test('savedPair 經同一份生活 id ↔ 正式 id 對照讀；存讀入口是 readStory 選填接口', () => {
        const h = read(HOST);
        const sp = body(h, 'public savedPair(', '/** 規則引擎用');
        assert.contains(sp, 'storyRealId(map, a), storyRealId(map, b)');
        assert.contains(h, 'readStory?(): LifeStoryState;');
        assert.contains(h, 'carriedFor(sources.map((s) => s.realId))');
    });

    suite.test('存檔快照每個時段只讀一次（不每幀、不每件事都讀 session.lifeStory）', () => {
        const h = read(HOST);
        assert.notContains(body(h, 'public tickStory(', 'public onSlotChanged('), 'readStory');
        assert.notContains(body(h, 'public tickStory(', 'public onSlotChanged('), 'ensureSaved');
        const ens = body(h, 'private ensureSaved(', '/** 記一件');
        assert.contains(ens, 'if (this.savedSlot === slot) return;');
    });

    suite.test('旗標與舊存檔：Host 不讀同步旗標；沒有欄位時 readStory 給空、規則照常', () => {
        const h = read(HOST);
        assert.notContains(h, 'isLifeStorySyncEnabled');
        assert.contains(h, 'emptyLifeStory()');
    });

    return suite;
}
