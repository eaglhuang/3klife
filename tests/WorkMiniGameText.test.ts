/**
 * WorkMiniGameText — 打工小遊戲繁中保底表測試。
 * 1) 保底表每個 key 都有繁中原文，且與 i18n-requests 兩份申請檔的 zhTW 完全一致。
 * 2) 申請檔涵蓋畫面用到的所有 work.mini.* 鍵（含 result.0/1/2、howto_short）。
 * 3) life.shop_game.leave 在四語檔都有譯文。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert as A } from './TestRunner';
import { WORK_MINI_ZH_TW, workMiniZhTw } from '../assets/scripts/core/life/work/WorkMiniGameText';

const assert = { isTrue: A.isTrue, equals: (actual: unknown, expected: unknown) => A.equals(expected, actual) };
const ROOT = path.join(__dirname, '..');

interface Req { key: string; zhTW: string }

function readRequests(file: string): Req[] {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n-requests', file), 'utf8')) as { requests: Req[] };
    return raw.requests;
}

/** 畫面（WorkMiniGame.ts）實際用到的 work.mini.* 鍵：兩種小遊戲共用 */
const SCREEN_KEYS = [
    'title', 'howto_short', 'pay', 'progress', 'hit', 'reward', 'result.0', 'result.1', 'result.2',
];
const FISHING_ONLY = ['wait', 'bite'];

export function createWorkMiniGameTextSuite(): TestSuite {
    const suite = new TestSuite('WorkMiniGameText（打工小遊戲繁中保底）');
    const reqs = new Map<string, string>();
    for (const f of ['work-mini-smithy-1223b.json', 'work-mini-fishing-1224.json', 'work-mini-feel-1224.json', 'work-mini-herb-1224.json', 'work-mini-tea-1224.json', 'work-mini-tutorial-1224.json']) {
        for (const r of readRequests(f)) reqs.set(r.key, r.zhTW);
    }

    suite.test('保底表與 i18n-requests 的 zhTW 逐條一致（不一致即紅）', () => {
        for (const [key, zh] of Object.entries(WORK_MINI_ZH_TW)) {
            if (key === 'life.shop_game.leave') continue; // 四語檔已有，不走申請檔
            const req = reqs.get(key);
            if (req === undefined) throw new Error(`申請檔缺 key：${key}`);
            if (req !== zh) throw new Error(`zhTW 不一致：${key}`);
        }
        assert.isTrue(true);
    });

    suite.test('申請檔涵蓋畫面用到的所有 work.mini.* 鍵（鐵匠與釣魚，含 result.0/1/2）', () => {
        for (const kind of ['smithy', 'fishing']) {
            const names = [...SCREEN_KEYS, ...(kind === 'fishing' ? FISHING_ONLY : [])];
            for (const n of names) {
                const key = `work.mini.${kind}.${n}`;
                if (!reqs.has(key)) throw new Error(`申請檔缺 key：${key}`);
                if (!WORK_MINI_ZH_TW[key]) throw new Error(`保底表缺 key：${key}`);
            }
        }
        assert.isTrue(true);
    });

    suite.test('離開鍵（life.shop_game.leave）保底為「離開」，且四語檔都有譯文', () => {
        assert.equals(workMiniZhTw('life.shop_game.leave'), '離開');
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/i18n', `${lang}.json`), 'utf8')) as Record<string, string>;
            if (!dict['life.shop_game.leave']) throw new Error(`${lang} 缺 life.shop_game.leave`);
        }
        assert.isTrue(true);
    });

    suite.test('未收錄的 key 回傳 key 本身（不偽造譯文）', () => {
        assert.equals(workMiniZhTw('work.mini.nope'), 'work.mini.nope');
    });

    return suite;
}
