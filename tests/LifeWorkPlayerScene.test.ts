/**
 * LifeWorkPlayerScene — 打工接進玩家大街：來打工鈕的避讓與文字、阻擋原因顯示、舊入口停用、接線（原始碼守衛）
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { LIFE_WORK, rollLifeWork } from '../assets/scripts/core/life/work/LifeWork';
import type { LifeWorker } from '../assets/scripts/core/life/work/LifeWork';
import type { LifeWorkBlock } from '../assets/scripts/core/life/work/LifeWorkDesk';
import { parseWorkEvents, pickWorkEvent, WORK_EVENTS_RAW } from '../assets/scripts/core/life/work/WorkEvents';
import { LIFE_WORK_ZH, WORK_JOB_ZH, workZhOf } from '../assets/scripts/ui/life/cocos/LifeWorkZh';
import { WORK_VENUE_IDS, isWorkVenue, workBlockKey, workButtonRel, workButtonText, workResultText, workRewardExtra } from '../assets/scripts/ui/life/LifeWorkButtonPlan';
import { layoutBottomRow, rectsOverlap } from '../assets/scripts/ui/life/LifeFindButtonLayout';
import requestJson from '../i18n-requests/life-work-1223.json';

const ROOT = path.join(__dirname, '..');
const SCENE = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/life/cocos/LifeProtoScene.ts'), 'utf8');
const requestZh = (): Record<string, string> => {
    const map: Record<string, string> = {};
    for (const r of (requestJson as { requests: { key: string; zhTW: string }[] }).requests) map[r.key] = r.zhTW;
    return map;
};
const BLOCKS: LifeWorkBlock[] = ['no_job', 'closed', 'busy', 'tired', 'quota'];
const SIZES: [number, number][] = [[390, 844], [844, 390], [360, 640], [1080, 1920], [1920, 1080], [768, 1024]];

/** 取出函式本體的原始碼段（從 start 到 end 之前） */
function segment(start: string, end: string): string {
    const i = SCENE.indexOf(start);
    const j = SCENE.indexOf(end, i + 1);
    assert.isTrue(i >= 0 && j > i, `找不到段落 ${start}`);
    return SCENE.slice(i, j);
}

export function createLifeWorkPlayerSceneSuite(): TestSuite {
    const suite = new TestSuite('LifeWorkPlayerScene（打工接進玩家大街）');

    suite.test('可打工的地方含行會雜差；非工作店不出現來打工鈕', () => {
        assert.equals(WORK_VENUE_IDS.slice().sort().join(), ['mkt_grocery', 'mkt_guild', 'mkt_pharmacy', 'mkt_smithy', 'mkt_tavern', 'mkt_teahouse', 'out_ferry'].join());
        assert.isTrue(isWorkVenue('mkt_tavern'));
        assert.isFalse(isWorkVenue('gov_library'));
    });

    suite.test('按鈕避讓：來打工鈕在找人鈕左邊同一列，各種畫面都不重疊、不出界', () => {
        for (const [w, h] of SIZES) {
            const p = h >= w;
            const row = layoutBottomRow(w, h, [p ? 0.36 : 0.17, p ? 0.3 : 0.105, workButtonRel(p)]);
            const find = row.find;
            const work = row.others[2];
            const city = row.others[0];
            const works = row.others[1];
            assert.isTrue(find.fits, `${w}x${h} 找人鈕放不下`);
            assert.isFalse(rectsOverlap(work, find), `${w}x${h} 來打工鈕蓋到找人鈕`);
            assert.isFalse(rectsOverlap(work, city), `${w}x${h} 來打工鈕蓋到城市地圖`);
            assert.isFalse(rectsOverlap(work, works), `${w}x${h} 來打工鈕蓋到我的作品`);
            assert.isFalse(rectsOverlap(city, works), `${w}x${h} 原來兩顆互相蓋到`);
            assert.isTrue(work.x + work.w <= city.x + city.w + 1e-6, `${w}x${h} 來打工鈕應在最左`);
            assert.equals(work.y, find.y, `${w}x${h} 與找人鈕不同列`);
            assert.equals(work.h, find.h, `${w}x${h} 與找人鈕不同高`);
            assert.isTrue(work.x >= -w / 2 - 1e-6, `${w}x${h} 來打工鈕超出左緣`);
        }
    });

    suite.test('直式來打工鈕比橫式寬（好按）', () => {
        assert.isTrue(workButtonRel(true) > workButtonRel(false));
    });

    suite.test('阻擋原因：每種都有翻譯鍵、申請檔與中文後備一致，畫面顯示的是字不是鍵', () => {
        const zh = requestZh();
        for (const b of BLOCKS) {
            const key = workBlockKey(b);
            assert.isTrue(!!zh[key], `申請檔缺 ${key}`);
            assert.equals(LIFE_WORK_ZH[key], zh[key], `${key} 後備與申請檔不同`);
            const sub = workButtonText(b, 0, workZhOf).sub;
            assert.equals(sub, zh[key]);
            assert.isTrue(sub !== key, `${key} 沒有翻成字`);
        }
    });

    suite.test('沒被擋：第一行來打工，第二行是本季剩幾次', () => {
        const t = workButtonText(null, 2, workZhOf);
        assert.equals(t.title, '來打工');
        assert.equals(t.sub, '本季還能打工 2 次');
    });

    suite.test('結算文字：台詞、故事（可 null）與工錢都對得上', () => {
        const worker: LifeWorker = { generalId: 'zhang-fei', personality: 'Playful', levelOf: () => 0 };
        const r = rollLifeWork('mkt_smithy', worker, () => 0.99)!;
        const out = workResultText(r, '張飛', workZhOf);
        assert.isTrue(out.body.indexOf(workZhOf(r.lineKey)) === 0, '內文先放台詞');
        assert.isTrue(out.body.indexOf(workZhOf(r.storyKey!)) > 0, '有故事就接在後面');
        assert.equals(out.status, `張飛領到工錢 ${LIFE_WORK.gold.ok} 金，收進私房錢`);
        // 招牌橋段沒有故事：內文只剩台詞
        const quirk = rollLifeWork('mkt_grocery', { generalId: 'lu-bu', personality: 'Brave', levelOf: () => 0 }, () => 0)!;
        assert.equals(quirk.storyKey, null);
        assert.equals(workResultText(quirk, '呂布', workZhOf).body, workZhOf(quirk.lineKey));
    });

    suite.test('領獎通知帶評級與台詞副標（flop 對 fail）', () => {
        const worker: LifeWorker = { generalId: 'zhang-fei', personality: 'Playful', levelOf: () => 0 };
        const r = rollLifeWork('mkt_grocery', worker, () => 0.99)!;
        const smith = rollLifeWork('mkt_smithy', worker, () => 0.99)!;
        const event = workRewardExtra(smith, '張飛', workZhOf).subtitle;
        assert.isTrue(event.indexOf('「') === 0 && event.indexOf('」') > 0, '有小事件的工作用小事件當副標');
        const extra = workRewardExtra({ ...r, venueId: 'no_event_venue' }, '張飛', workZhOf);
        assert.equals(extra.grade, 'ok');
        assert.equals(extra.subtitle, workResultText(r, '張飛', workZhOf).body);
        assert.equals(workRewardExtra({ ...r, grade: 'flop' }, '張飛', workZhOf).grade, 'fail');
        assert.isTrue(SCENE.includes('workRewardExtra(work.result, work.name'), '場景要把評級與副標交給領獎通知');
    });

    suite.test('舊入口停用：工坊勞動的按鈕與函式都移除，不再有 workshop 來源的加錢或加經驗', () => {
        assert.isFalse(SCENE.includes("'work_labor'"), '還有 work_labor 按鈕');
        assert.isFalse(SCENE.includes('doWorkshopWork'), '還有 doWorkshopWork');
        assert.isFalse(SCENE.includes("game: 'workshop'"), '還有 workshop 經驗來源');
        assert.isFalse(SCENE.includes('rule.goldReward'), '還有工坊金幣');
        // 「進去玩技能玩法」不是打工，保留
        assert.isTrue(SCENE.includes("'work_play'"));
    });

    suite.test('接線：私房錢、次數、結算、事件、演出都接到同一個打工入口', () => {
        assert.isTrue(SCENE.includes('new LifePurse({'));
        assert.isTrue(SCENE.includes('read: () => services().session.economySlice'));
        assert.isTrue(SCENE.includes('commit: (next) => services().session.commitEconomySlice(next)'));
        assert.isFalse(/economySlice\s*\?\?/.test(SCENE), '不可在 economySlice 為 null 時自己建');
        assert.isTrue(SCENE.includes('new LifeWorkDesk({'));
        assert.isTrue(SCENE.includes('quota: () => services().session.lifeWorkQuota'));
        assert.isTrue(SCENE.includes('commit: (g, sk, exp, q) => services().session.commitLifeWork(g, sk, exp, q)'));
        assert.isTrue(SCENE.includes('isBusy: (realId) => this.workAwayOf(realId)'));
        assert.isTrue(SCENE.includes('emitSettled(workHappening('));
        assert.isTrue(SCENE.includes('LifeWorkActView.play(anchor, workActSteps(r.act)'));
        const away = segment('private workAwayOf(', 'private workPerson(');
        assert.isTrue(away.includes('whereaboutsOf(') && away.includes('.away'), '忙碌要用行蹤的 away');
        // 演出與結算路徑不可再直接加錢或加經驗
        const work = segment('private onWorkTap(', 'private cancelWork(');
        assert.isFalse(work.includes('wallet.credit'), '打工路徑不可另外加錢');
        assert.isFalse(work.includes('applyLifeSkillPractice'), '打工路徑不可另外加經驗');
    });

    suite.test('只對自己的家臣：訪客不能叫來打工（原始碼守衛）', () => {
        const who = segment('private workPerson(', 'private workerOf(');
        assert.isTrue(who.includes('ownedLivingGenerals(services().session.roster)'));
        assert.isTrue(who.includes('x.arrived') && who.includes('x.sceneId === this.practiceSceneId'));
    });

    suite.test('演出中：找人鈕隱藏、不能重按（原始碼守衛）', () => {
        const blocked = segment('private findBlocked(', 'private refreshFindButton(');
        assert.isTrue(blocked.includes('!!this.workActing'));
        const tap = segment('private onWorkTap(', 'private finishWork(');
        assert.isTrue(tap.includes('|| this.workActing) return;'));
    });

    suite.test('離場清掉節點：演出錨點與來打工鈕在場景拆除時都清', () => {
        assert.isTrue(SCENE.includes("step('workAct.cancel', () => this.cancelWork());"));
        assert.isTrue(SCENE.includes("step('workBtn.destroy'"));
    });

    suite.test('打工小事件 81 筆全載入，27 種工作都抽得到三種結果', () => {
        const names = Object.keys(WORK_JOB_ZH).map((id) => WORK_JOB_ZH[id]);
        const { events, errors } = parseWorkEvents(WORK_EVENTS_RAW, new Set(names));
        assert.equals(errors.length, 0, errors.join('；'));
        assert.equals(events.length, 81);
        assert.equals(names.length, 27);
        for (const job of names) {
            const got = new Set<string>();
            for (let season = 0; season < 200 && got.size < 3; season++) got.add(pickWorkEvent(events, job, 'zhang-fei', season)!.grade);
            assert.equals(got.size, 3, job);
        }
    });

    suite.test('每家打工店的親派都抽得到小事件', () => {
        const worker: LifeWorker = { generalId: 'zhang-fei', personality: 'Playful', levelOf: () => 0 };
        // 行會雜差沒有角色小事件（不寫台詞），結算退回一般結果字
        for (const venueId of WORK_VENUE_IDS.filter((id) => id !== 'mkt_guild')) {
            const r = { ...rollLifeWork(venueId, worker, () => 0.99)!, quirkId: null };
            assert.isTrue(workRewardExtra(r, '張飛', workZhOf).subtitle.indexOf('「') === 0, venueId);
        }
    });

    return suite;
}
