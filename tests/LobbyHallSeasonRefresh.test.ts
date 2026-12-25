/**
 * LobbyHallSeasonRefresh.test.ts — 換季時幕府大廳的窗外季節要跟著換（不能停在上一季）
 *
 * 大廳只在 _openLobbyHall 時刷新季節（背景、天氣、粒子）；換季事件只刷新主大廳底圖，
 * 所以停在大廳裡換季，窗外會慢一季（第 2 年第 1 季還在下雪）。
 * 鎖住：SeasonAdvanced 監聽會刷新大廳季節，開大廳與換季共用同一個刷新函式。
 */
import { readLobbySceneSources } from './helpers/readLobbySceneSources';
import { TestSuite, assert } from './TestRunner';

export function createLobbyHallSeasonRefreshSuite(): TestSuite {
    const suite = new TestSuite('LobbyHallSeasonRefresh (大廳窗景換季刷新)');

    suite.test('換季事件會刷新大廳季節（不只主大廳底圖）', () => {
        const lobby = readLobbySceneSources();
        assert.isTrue(
            /GAME_SESSION_EVENTS\.SeasonAdvanced,\s*\(\)\s*=>\s*this\._refreshLobbyHallSeason\(\)/.test(lobby),
            'SeasonAdvanced 應呼叫 _refreshLobbyHallSeason()',
        );
    });

    suite.test('刷新函式用遊戲時鐘的季節刷新大廳；開大廳也走同一個函式', () => {
        const lobby = readLobbySceneSources();
        assert.isTrue(
            /private _refreshLobbyHallSeason\(\): void \{[\s\S]{0,400}this\._lobbyHall\?\.refresh\(\s*services\(\)\.session\.gameTime\.currentSeason/.test(lobby),
            '_refreshLobbyHallSeason 應以 gameTime.currentSeason 呼叫 _lobbyHall.refresh',
        );
        const open = lobby.indexOf('private _openLobbyHall(): void {');
        const next = lobby.indexOf('\n    }\n', open);
        const openBody = open > 0 && next > open ? lobby.slice(open, next) : '';
        assert.isTrue(openBody.includes('this._refreshLobbyHallSeason()'), '_openLobbyHall 應改呼叫 _refreshLobbyHallSeason()');
        assert.isTrue(!openBody.includes('this._lobbyHall?.refresh('), '_openLobbyHall 不應再直接呼叫 refresh（避免兩份邏輯）');
    });

    return suite;
}
