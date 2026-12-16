import { assert, TestSuite } from './TestRunner';
import type { SaveBrief } from '../assets/scripts/core/services/PlayerSaveService';
import { SAVE_RESTART_FALLBACK } from '../assets/scripts/core/services/SaveRestartText';
import { seasonText, settingsBackupScreen, settingsConfirmScreen, settingsMainScreen, type SettingsToggles } from '../assets/scripts/ui/coreux/SettingsLayout';
import { SETTINGS_TEXT, settingsText } from '../assets/scripts/ui/coreux/SettingsText';
import type { UxItem } from '../assets/scripts/ui/coreux/UxDraw';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const t = settingsText();
const ON: SettingsToggles = { bgm: true, sfx: true, reduceMotion: true, hitStop: true, autoPause: true };
const OFF: SettingsToggles = { bgm: false, sfx: false, reduceMotion: false, hitStop: false, autoPause: false };
const brief = (year: number, season: number, generals: number, savedAt: number | null = null): SaveBrief => ({ year, season, generals, savedAt });
const BACKUP = brief(12, 2, 114, new Date(2026, 11, 16, 21, 30).getTime());
const names = (items: readonly UxItem[]): string[] => items.flatMap((d) => (d.k === 'button' ? [d.name] : []));
const texts = (items: readonly UxItem[]): string[] => items.flatMap((d) => (d.k === 'text' ? [d.text] : []));
const VERSION = '版本 0.9.0-play　再點 4 次開啟測試工具';

export function createCoreUxSettingsSuite(): TestSuite {
    const suite = new TestSuite('CoreUxSettings（設定新畫面 PROG-2-12418）');

    suite.test('還原上一局有備份才出現，並寫出那一局的年季與武將數', () => {
        const none = settingsMainScreen(1600, 860, { back: '回標題', toggles: ON, backup: null, version: VERSION }, t).items;
        assert.isFalse(names(none).includes('RestoreLast'));
        const some = settingsMainScreen(1600, 860, { back: '回標題', toggles: ON, backup: BACKUP, version: VERSION }, t).items;
        assert.isTrue(names(some).includes('RestoreLast'));
        assert.isTrue(texts(some).includes('第12年夏季　武將114位'));
        assert.equals('春季,夏季,秋季,冬季', [1, 2, 3, 4].map((s) => seasonText(brief(1, s, 1), t).slice(-2)).join());
    });

    suite.test('開關亮的那一半跟真實值一致', () => {
        const lit = (toggles: SettingsToggles): string => settingsMainScreen(390, 844, { back: '回大廳', toggles, backup: null, version: VERSION }, t).items
            .flatMap((d) => (d.k === 'text' && d.color === 'ink' ? [d.text] : [])).join('');
        assert.equals('開開開開開', lit(ON));
        assert.equals('關關關關關', lit(OFF));
        assert.equals('開開關開關', lit({ ...OFF, bgm: true, sfx: true, hitStop: true }));
    });

    suite.test('確認頁：金色是取消；進行中兩顆都不能按；沒有進度時只剩關閉', () => {
        const base = { kind: 'restart', title: '要重新開始嗎？', body: '', ok: '確定重新開始', current: brief(1, 1, 6), backup: null, status: '', busy: false, messageOnly: false } as const;
        const buttons = (v: Parameters<typeof settingsConfirmScreen>[2]) => settingsConfirmScreen(390, 844, v, t).items
            .flatMap((d) => (d.k === 'button' && d.name !== 'BtnConfirmBack' ? [`${d.action}:${d.style}:${!!d.disabled}`] : [])).join();
        assert.equals('back:gold:false,ok:danger:false', buttons(base));
        assert.equals('back:gold:true,ok:danger:true', buttons({ ...base, busy: true }));
        assert.equals('back:gold:false', buttons({ ...base, messageOnly: true }));
    });

    suite.test('大廳開的存檔備份沒有匯入，改寫去哪裡匯入', () => {
        const lobby = settingsBackupScreen(390, 844, { back: '回設定', canImport: false, status: '' }, t).items;
        assert.isFalse(names(lobby).includes('Import'));
        assert.isTrue(texts(lobby).includes(SETTINGS_TEXT['ui.settings.import.where']));
        assert.isTrue(names(settingsBackupScreen(390, 844, { back: '回標題', canImport: true, status: '' }, t).items).includes('Import'));
    });

    suite.test('各種手機與平板：不出界、不重疊、字至少 12px、按鈕至少 44px', () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const io = require('../assets/resources/i18n/parts/T10.zh-TW.json') as Record<string, string>;
        const messages = ['', ...Object.entries(io).filter(([k]) => /^save\.io\.(fail|import|export)\./.test(k)).map(([, v]) => v), ...Object.entries(SAVE_RESTART_FALLBACK).filter(([k]) => /\.(working|done|fail\..+)$/.test(k)).map(([, v]) => v)];
        for (const size of UX_TEST_SIZES) {
            const check = (s: { frame: Parameters<typeof checkUxScreen>[1]; items: UxItem[] }): void => { assert.equals('', checkUxScreen(size, s.frame, s.items).join('\n')); };
            for (const backup of [null, BACKUP]) check(settingsMainScreen(size.w, size.h, { back: '回大廳', toggles: OFF, backup, version: VERSION }, t, size.insets));
            for (const status of messages) {
                for (const canImport of [true, false]) check(settingsBackupScreen(size.w, size.h, { back: '回標題', canImport, status }, t, size.insets));
                for (const kind of ['restart', 'restore'] as const) {
                    for (const current of [null, brief(10, 4, 120)]) {
                        check(settingsConfirmScreen(size.w, size.h, {
                            kind, title: SAVE_RESTART_FALLBACK[`save.${kind}.confirm.title`], ok: SAVE_RESTART_FALLBACK[`save.${kind}.confirm.ok`],
                            body: kind === 'restart' ? SAVE_RESTART_FALLBACK['save.restart.confirm.brief'] : t('ui.settings.restore.swap'),
                            current, backup: BACKUP, status, busy: false, messageOnly: kind === 'restart' && !current,
                        }, t, size.insets));
                    }
                }
            }
        }
    });

    suite.test('換頁：匯入取消沒回音也回得去；確定執行中不能返回，失敗才解開；返回首頁再按就關閉', async () => {
        // 畫面外殼用到測試替身沒有的型別，所以用 require 載入
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { SettingsPage } = require('../assets/scripts/ui/coreux/SettingsPage') as { SettingsPage: { prototype: object } };
        const calls: string[] = [];
        let finish: (ok: boolean) => void = () => undefined;
        const host = {
            version: '0', toggles: () => ON, toggle: (key: string) => { calls.push(key); },
            restartInfo: () => Promise.resolve({ current: brief(1, 1, 6), backup: BACKUP }),
            runRestart: (kind: string, onStatus: (text: string) => void): Promise<boolean> => { calls.push(kind); onStatus('進行中'); return new Promise<boolean>((resolve) => { finish = resolve; }); },
            exportSave: () => Promise.resolve('ok'), importSave: () => new Promise(() => undefined), onClosed: () => { calls.push('closed'); },
        };
        // 只測換頁流程，畫面外殼換成假的
        const page = Object.create(SettingsPage.prototype) as unknown as { _act: (a: string) => void; _step: string; _busy: boolean; _status: string };
        const node = { isValid: true, active: true };
        Object.assign(page, { _host: host, _t: t, _page: { render: () => undefined, hide: () => { node.active = false; } }, node, _first: 'main', _step: 'main', _info: { current: null, backup: null }, _status: '', _hint: '', _busy: false, _fileJob: 0 });
        const settle = async (): Promise<void> => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
        page._act('toggle:bgm');
        page._act('backup');
        page._act('import');
        page._act('back');
        assert.equals('main', page._step);
        page._act('restart');
        await settle();
        assert.equals('restart', page._step);
        page._act('ok');
        page._act('ok');
        page._act('back');
        assert.equals('restart:true:進行中', `${page._step}:${page._busy}:${page._status}`);
        finish(false);
        await settle();
        page._act('back');
        page._act('back');
        assert.equals('bgm,restart,closed', calls.join());
    });

    suite.test('翻譯申請檔與程式裡的中文同值，沿用的舊文字真的存在', () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const asked = (require('../i18n-requests/PROG-2-12418.json') as { requests: Array<{ key: string; zhTW: string }> }).requests;
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const zh = { ...(require('../assets/resources/i18n/zh-TW.json') as Record<string, string>), ...(require('../assets/resources/i18n/parts/T10.zh-TW.json') as Record<string, string>) };
        const known = new Map([...Object.entries(zh), ...asked.map((r): [string, string] => [r.key, r.zhTW])]);
        for (const [key, text] of Object.entries(SETTINGS_TEXT)) assert.equals(text, known.get(key), key);
    });

    return suite;
}
