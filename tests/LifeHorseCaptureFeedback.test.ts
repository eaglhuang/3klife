/**
 * LifeHorseCaptureFeedback（r60）— 馬市名駒收服失敗要給玩家一句提示。
 * 已擁有、抓不到都不能靜默：GameSession 要回原因，LifeProtoScene 收到非 ok 就發 SHOW_TOAST。
 * 掃的是原始碼（LifeProtoScene 是 cc 元件，不能在無頭測試裡建立）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { parseFamousHorseData } from '../assets/scripts/core/systems/riding/FamousHorseEvents';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { captureHorseFeedback } from '../assets/scripts/ui/life/LifeHorseEventModel';

const ROOT = path.resolve(__dirname, '..');
const SCENE = path.join(ROOT, 'assets', 'scripts', 'ui', 'life', 'cocos', 'LifeProtoScene.ts');
const data = parseFamousHorseData(JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'data', 'riding', 'famous-horses.json'), 'utf8')));
const [h0] = [data.horses[0].id];

export function createLifeHorseCaptureFeedbackSuite(): TestSuite {
    const suite = new TestSuite('LifeHorseCaptureFeedback（名駒收服失敗要提示）');

    suite.test('GameSession 回原因：新收 ok、重複 already_owned、沒有此馬 not_found', () => {
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([]));
        session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
        assert.equals('ok', session.captureFamousHorseReason(h0, data));
        assert.equals('already_owned', session.captureFamousHorseReason(h0, data));
        assert.equals('not_found', session.captureFamousHorseReason('no-such-horse', data));
    });

    suite.test('提示文字：ok 不提示；已擁有與抓不到各有一句、兩句不同；缺譯退回中文', () => {
        const key = (k: string): string => k;
        assert.equals(null, captureHorseFeedback('ok', key));
        const owned = captureHorseFeedback('already_owned', key);
        const missing = captureHorseFeedback('not_found', key);
        assert.isTrue(typeof owned === 'string' && owned.length > 0);
        assert.isTrue(typeof missing === 'string' && missing.length > 0);
        assert.isFalse(owned === missing);
        const translated = captureHorseFeedback('not_found', (k) => `T:${k}`);
        assert.equals('T:life.horse.capture_missing', translated);
    });

    suite.test('畫面：馬市面板的收服回呼拿到非 ok 原因就發 SHOW_TOAST 提示', () => {
        const src = fs.readFileSync(SCENE, 'utf8');
        const start = src.indexOf('private openHorsePanel(): void');
        const end = src.indexOf('private openStable(): void');
        assert.isTrue(start >= 0 && end > start, '找不到 openHorsePanel 區段');
        const body = src.slice(start, end);
        assert.isTrue(body.includes('captureFamousHorseReason('), 'onCaptured 應取得收服原因');
        assert.isTrue(body.includes('captureHorseFeedback('), '非 ok 應由共用文案函式產生提示');
        assert.isTrue(body.includes("'SHOW_TOAST'"), '提示應走既有 SHOW_TOAST 事件');
    });

    return suite;
}
