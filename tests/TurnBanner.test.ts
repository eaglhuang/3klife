/**
 * TurnBanner.test.ts — 回合開始橫幅文字、配色與去抖（主戰場UI規格書 doc_ui_0001，PROG-2-1888）
 *
 * PROG-2-10766：文字走 i18n key（四語系都要有）；去抖以陣營分開，我方結束後接敵方不會被吞。
 *
 * Unity 對照：EditMode 測試 static class 的顯示資料與節流。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { Faction } from '../assets/scripts/core/config/Constants';
import { claimTurnBannerSlot, turnBannerOf, type TurnBannerClock } from '../assets/scripts/battle/shared/TurnBanner';
import { assert, TestSuite } from './TestRunner';

const root = join(__dirname, '..');
const KEYS = ['ui.battle.turn.player', 'ui.battle.turn.enemy'];

export function createTurnBannerSuite(): TestSuite {
    const suite = new TestSuite('TurnBanner (回合開始橫幅 PROG-2-1888／10766)');
    const P = String(Faction.Player);
    const E = String(Faction.Enemy);

    suite.test('我方藍字、敵方紅字（缺譯時回繁中原文）', () => {
        assert.equals('我方回合開始', turnBannerOf(Faction.Player).text);
        assert.equals('敵方回合開始', turnBannerOf(Faction.Enemy).text);
        assert.equals(90, turnBannerOf(Faction.Player).rgba[0]);
        assert.equals(255, turnBannerOf(Faction.Enemy).rgba[0]);
    });

    suite.test('文字經翻譯器取 i18n key', () => {
        const tr = (key: string): string => `T[${key}]`;
        assert.equals('T[ui.battle.turn.player]', turnBannerOf(Faction.Player, tr).text);
        assert.equals('T[ui.battle.turn.enemy]', turnBannerOf(Faction.Enemy, tr).text);
    });

    suite.test('四語系 JSON 都有兩個回合橫幅 key', () => {
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const json = JSON.parse(readFileSync(join(root, `assets/resources/i18n/${lang}.json`), 'utf8'));
            for (const key of KEYS) assert.isTrue(typeof json[key] === 'string' && json[key].length > 0, `${lang} 缺少 ${key}`);
        }
    });

    suite.test('第一次一定顯示；同陣營去抖時間內的第二次被擋下', () => {
        const clock: TurnBannerClock = {};
        assert.equals(true, claimTurnBannerSlot(1000, 2500, P, clock));
        assert.equals(false, claimTurnBannerSlot(3000, 2500, P, clock));
        assert.equals(1000, clock.__lastTurnBannerByKey?.[P]);
    });

    suite.test('超過去抖時間後可再顯示（同陣營）', () => {
        const clock: TurnBannerClock = {};
        assert.equals(true, claimTurnBannerSlot(0, 2500, P, clock));
        assert.equals(true, claimTurnBannerSlot(4300, 2500, P, clock));
        assert.equals(4300, clock.__lastTurnBannerByKey?.[P]);
    });

    suite.test('我方結束後 800 毫秒內接敵方回合，敵方橫幅不被吞（PROG-2-10766）', () => {
        const clock: TurnBannerClock = {};
        assert.equals(true, claimTurnBannerSlot(0, 2500, P, clock));
        assert.equals(true, claimTurnBannerSlot(800, 2500, E, clock));
    });

    return suite;
}
