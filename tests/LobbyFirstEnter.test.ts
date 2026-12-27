// @spec-source → 首次進大廳彈出物一次一個；換城鈕點擊區至少 44×44
import { assert, TestSuite } from './TestRunner';

export function createLobbyFirstEnterSuite(): TestSuite {
    const suite = new TestSuite('首次進大廳與換城鈕');

    /** 只跑排隊那幾個方法：橫幅事件、補給查詢、計時器都用假的 */
    const rig = () => {
        const LobbyScene = require('../assets/scripts/ui/scenes/LobbyScene').LobbyScene;
        const speech = require('../assets/scripts/ui/core/LobbyGuideSpeech');
        const gate = require('../assets/scripts/ui/core/DailySubsidyPopupGate');
        const svc = require('../assets/scripts/core/managers/ServiceLoader').services();
        const keep = { show: speech.showLobbyGuideSpeech, event: Object.getOwnPropertyDescriptor(svc, 'event'), i18n: Object.getOwnPropertyDescriptor(svc, 'i18n') };
        const log: string[] = [];
        let show = () => { log.push('bubble'); };
        speech.showLobbyGuideSpeech = () => show();
        Object.defineProperty(svc, 'event', { configurable: true, value: { emit: (_n: string, p: { on: boolean }) => log.push(p.on ? 'banner-hold' : 'banner-release') } });
        Object.defineProperty(svc, 'i18n', { configurable: true, value: { t: (k: string) => k } });
        const scene = Object.create(LobbyScene.prototype) as any;
        const timers: Array<() => void> = [];
        Object.assign(scene, {
            _bannerHolds: new Set<string>(), _guideSpeaking: false,
            scheduleOnce: (fn: () => void) => timers.push(fn),
            _refreshPopupAvailability: () => log.push('supply'),
        });
        scene._endFirstGuide = () => { if (!scene._guideSpeaking) return; scene._guideSpeaking = false; scene._refreshPopupAvailability(); scene._holdBanners('sortieHint', false); };
        return {
            scene, log, timers, breakBubble: () => { show = () => { throw new Error('no bubble'); }; },
            done: () => {
                gate.releaseDailySubsidyNotice();
                speech.showLobbyGuideSpeech = keep.show;
                for (const key of ['event', 'i18n'] as const) {
                    if (keep[key]) Object.defineProperty(svc, key, keep[key]!); else delete (svc as any)[key];
                }
            },
        };
    };

    suite.test('傳令在播：補給不開、橫幅壓住', () => {
        const r = rig();
        try {
            const gate = require('../assets/scripts/ui/core/DailySubsidyPopupGate');
            r.scene._sayFirstGuide({});
            assert.equals('banner-hold,bubble', r.log.join());
            gate.holdDailySubsidyNotice({} as any);
            let taken = 0;
            r.scene.node = { isValid: true };
            r.scene._sortieHint = { refresh: () => { taken++; } };
            r.scene._flushPendingSubsidy();
            r.scene._reserveSubsidy = () => { throw new Error('傳令沒播完就開了補給'); };
            r.scene._flushPendingSubsidy();
            assert.equals(2, taken);
            assert.isTrue(!!gate.peekDailySubsidyNotice(), '補給要留著等下一次');
        } finally { r.done(); }
    });

    suite.test('時間到：先開補給、再放橫幅（原始收尾）', () => {
        const src = require('fs').readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8') as string;
        const body = src.slice(src.indexOf('private _endFirstGuide = '), src.indexOf('/** 大廳上的任務資訊'));
        assert.isTrue(body.indexOf('this._refreshPopupAvailability()') < body.indexOf("this._holdBanners('sortieHint', false)"));
        assert.isTrue(body.includes('finally'), '補給開不起來也要放掉橫幅');
    });

    suite.test('泡泡開不起來也排了收尾，不卡住後面', () => {
        const r = rig();
        try {
            r.breakBubble();
            try { r.scene._sayFirstGuide({}); } catch { /* 泡泡壞掉 */ }
            assert.equals(1, r.timers.length);
            r.timers[0]();
            r.timers[0]();
            assert.equals('banner-hold,supply,banner-release', r.log.join());
        } finally { r.done(); }
    });

    suite.test('換城鈕：直拿橫拿點擊區都至少 44 css，外觀尺寸不變', () => {
        const cc = require('cc');
        const { installCssTouchTarget } = require('../assets/scripts/ui/core/TouchTargetHitArea');
        const keep = cc.view;
        try {
            // [css 寬高, 設計寬高, 鈕的設計寬高]
            for (const [cw, ch, dw, dh, bw, bh] of [[390, 844, 1080, 2337, 160, 88], [844, 390, 2337, 1080, 112, 40]]) {
                cc.view = { getFrameSize: () => ({ width: cw, height: ch }), getDesignResolutionSize: () => ({ width: dw, height: dh }) };
                const scale = cw / dw;
                const size = { width: bw, height: bh }, anchor = { x: 0.5, y: 0.5 };
                const transform = {
                    contentSize: size, anchorPoint: anchor,
                    hitTest: (p: { x: number; y: number }) => Math.abs(p.x + (anchor.x - 0.5) * size.width) <= size.width / 2 && Math.abs(p.y + (anchor.y - 0.5) * size.height) <= size.height / 2,
                };
                const node = { worldScale: { x: 1, y: 1 }, worldPosition: { x: 0, y: 0 }, parent: null, getComponent: () => transform };
                installCssTouchTarget(node, 44);
                installCssTouchTarget(node, 44);
                const edge = 22 / scale - 1;
                assert.isTrue(transform.hitTest({ x: 0, y: edge }), `${cw}x${ch} 高度不足`);
                assert.isTrue(transform.hitTest({ x: edge, y: 0 }), `${cw}x${ch} 寬度不足`);
                assert.isFalse(transform.hitTest({ x: 0, y: Math.max(edge, bh / 2) + 4 }), '超出太多');
                assert.equals(`${bw},${bh}`, `${size.width},${size.height}`);
            }
        } finally { cc.view = keep; }
    });

    return suite;
}
