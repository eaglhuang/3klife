/**
 * 標題背景預載大廳（1227-a）：失敗或沒完成都不影響按開始；語系同時呼叫只載一次。
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { LOBBY_WARMUP_JSON, startLobbyWarmup, type LobbyWarmupPorts } from '../assets/scripts/core/systems/LobbyWarmup';
import { I18nSystem } from '../assets/scripts/core/systems/I18nSystem';

const flush = () => new Promise((r) => setTimeout(r, 0));

export function createLobbyWarmup1227aSuite(): TestSuite {
    const suite = new TestSuite('LobbyWarmup 標題背景預載大廳（1227-a）');

    suite.test('預載清單的 json 都存在', () => {
        for (const p of LOBBY_WARMUP_JSON) {
            assert.isTrue(fs.existsSync(path.resolve(__dirname, '../assets/resources', `${p}.json`)), p);
        }
    });

    suite.test('三項各叫一次，不等完成就返回', () => {
        const calls: string[] = [];
        startLobbyWarmup({
            preloadScene: () => { calls.push('scene'); },
            preloadJson: (paths) => { calls.push(`json:${paths.length}`); },
            loadLocale: () => { calls.push('locale'); return new Promise(() => undefined); },
            warn: () => calls.push('warn'),
        });
        assert.equals(`locale,scene,json:${LOBBY_WARMUP_JSON.length}`, calls.join(','));
    });

    suite.test('任一項丟例外或回報失敗：只警告，其他照跑', async () => {
        const warns: string[] = [];
        let json = 0;
        const ports: LobbyWarmupPorts = {
            preloadScene: () => { throw new Error('x'); },
            preloadJson: (_p, done) => { json += 1; done(new Error('y')); },
            loadLocale: () => Promise.reject(new Error('z')),
            warn: (m) => warns.push(m),
        };
        startLobbyWarmup(ports);
        await flush();
        assert.equals(1, json);
        assert.equals(3, warns.length);
    });

    suite.test('語系：預載與進大廳同時呼叫只載一次；失敗後可再試', async () => {
        const i18n = new I18nSystem();
        let loads = 0;
        let release: (v: unknown) => void = () => undefined;
        let failed = true;
        (i18n as unknown as { loadLocaleAssets: () => Promise<unknown> }).loadLocaleAssets = () => {
            loads += 1;
            return new Promise((r) => { release = () => r({ strings: {}, fonts: {}, mainFailed: failed }); });
        };
        const a = i18n.ensureLoaded();
        const b = i18n.ensureLoaded();
        assert.equals(1, loads);
        release(null); await a; await b;
        assert.isFalse(i18n.isLoaded);
        failed = false;
        const c = i18n.ensureLoaded();
        assert.equals(2, loads);
        release(null); await c;
        assert.isTrue(i18n.isLoaded);
    });

    suite.test('接線：標題掛好才排預載；按開始先取消排程、流程不變', () => {
        const src = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/ui/scenes/LoginScene.ts'), 'utf8');
        assert.isTrue(src.indexOf('this.scheduleOnce(this._warmUpLobby') > src.indexOf('hostNode.active = true;'));
        const click = src.slice(src.indexOf('public onClickStart()'));
        assert.isTrue(click.indexOf('this.unschedule(this._warmUpLobby)') < click.indexOf('switchScene(SceneName.Lobby)'));
        assert.isFalse(click.slice(0, click.indexOf('switchScene')).includes('await'));
    });

    return suite;
}
