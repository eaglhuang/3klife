/**
 * 戰場可見文字 i18n 守門（PROG-2-11478）
 *
 * 鎖住兩件事：
 * 1. 本輪新增的固定戰報／吐司鍵四語系齊全、佔位符一致，en／ja 不回退成繁中原文。
 * 2. 戰場 View 層的 showToast／appendLog／append 呼叫不再直接塞中文字面值（單引號、雙引號、樣板字串皆掃）。
 *    白名單只列「已知、尚未改」的呼叫；改掉一筆就從白名單拿掉，白名單不得新增。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';

const ROOT = path.resolve(__dirname, '..');
const I18N_DIR = path.join(ROOT, 'assets/resources/i18n');
const VIEWS_DIR = path.join(ROOT, 'assets/scripts/battle/views');
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];

const NEW_KEYS = [
    'battle.log.tactic_condition_blocked',
    'battle.log.ultimate_used',
    'battle.log.retreat_blocked',
    'battle.log.food_empty',
    'battle.log.sortie_pool_exhausted',
    'battle.delegate.off',
    'battle.delegate.on',
    'battle.log.wisdom_surge',
    'battle.enemy_thinking',
    'battle.aptitude.grade.S',
    'battle.aptitude.grade.A',
    'battle.aptitude.grade.B',
    'battle.aptitude.grade.C',
    'battle.aptitude.grade.D',
];

/** 已知尚未改為 i18n 的戰場吐司／戰報字面值（只能減少，不能新增） */
const KNOWN_UNLOCALIZED_CALLS: readonly string[] = [
    // 極速決戰不可用：{reason}（reason 本身來自 gate，另案處理）
    '極速決戰不可用：${gate.reason',
    // 精力／功勳與俘虜結算戰報（含多段模板，待下一批）
    '精力 ${entry.vitalityBefore}',
    '俘虜 ${record.targetName}',
    // 戰場前段分類摘要（BattleSceneFlow）
    '【${summary.label}】',
];

/** 日文與繁中同形的合法譯文（「普通」在日文照用），不算回退 */
const JA_SAME_AS_ZH_OK: readonly string[] = ['battle.aptitude.grade.B'];

function locale(lang: string): Record<string, string> {
    return JSON.parse(fs.readFileSync(path.join(I18N_DIR, `${lang}.json`), 'utf8')) as Record<string, string>;
}

function placeholders(text: string): string {
    return (text.match(/\{\d+\}/g) ?? []).sort().join(',');
}

const CALL_WITH_CJK = /\b(showToast|appendLog|append)\(\s*(['"`])([^'"`]*)\2/;

function scanViewFiles(): string[] {
    const hits: string[] = [];
    for (const file of fs.readdirSync(VIEWS_DIR).filter((f) => f.endsWith('.ts'))) {
        const lines = fs.readFileSync(path.join(VIEWS_DIR, file), 'utf8').split(/\r?\n/);
        lines.forEach((line, i) => {
            const trimmed = line.trim();
            if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
            const m = CALL_WITH_CJK.exec(line);
            if (!m || !/[一-鿿]/.test(m[3])) return;
            hits.push(`${file}:${i + 1}: ${trimmed}`);
        });
    }
    return hits;
}

export function createBattleVisibleTextI18nGuardSuite(): TestSuite {
    const suite = new TestSuite('BattleVisibleTextI18nGuard（戰場可見文字 i18n 守門 PROG-2-11478）');

    suite.test('新增的戰場固定字串鍵四語系齊全，佔位符一致，en／ja 不回退繁中', () => {
        const zh = locale('zh-TW');
        for (const key of NEW_KEYS) {
            for (const lang of LANGS) {
                const value = locale(lang)[key];
                assert.isTrue(typeof value === 'string' && value.length > 0, `${lang} 缺少 ${key}`);
                assert.equals(placeholders(zh[key]), placeholders(value), `${lang} ${key} 佔位符不一致`);
            }
            assert.isTrue(locale('en')[key] !== zh[key], `en ${key} 仍是繁中原文`);
            if (!JA_SAME_AS_ZH_OK.includes(key)) {
                assert.isTrue(locale('ja')[key] !== zh[key], `ja ${key} 仍是繁中原文`);
            }
        }
    });

    suite.test('戰場 View 吐司／戰報呼叫不新增寫死中文字面值（白名單外）', () => {
        const offenders = scanViewFiles().filter((hit) => !KNOWN_UNLOCALIZED_CALLS.some((w) => hit.includes(w)));
        assert.equals(0, offenders.length, `戰場 View 仍有寫死中文的吐司／戰報：\n${offenders.join('\n')}`);
    });

    return suite;
}
