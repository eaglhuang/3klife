/**
 * BattleHighlightMoment — 高光時刻演出資料（PROG-2-11159）
 *
 * Unity 對照：EditMode 測試 VFX 參數表與橫幅佇列。
 */
import * as fs from 'fs';
import * as path from 'path';
import {
    HIGHLIGHT_KIND_BY_MECHANIC, HIGHLIGHT_STYLES, HighlightBannerOnce, highlightStrokes, taperOutline,
    type HighlightKind,
} from '../assets/scripts/battle/shared/BattleHighlightMoment';
import { SkillBannerQueue } from '../assets/scripts/battle/shared/SkillCastPresentation';
import { assert, TestSuite } from './TestRunner';

const KINDS = Object.keys(HIGHLIGHT_STYLES) as HighlightKind[];

export function createBattleHighlightMomentSuite(): TestSuite {
    const suite = new TestSuite('BattleHighlightMoment (高光時刻 PROG-2-11159)');

    suite.test('每種高光都有收尖光跡：兩端寬度為 0、中段最粗', () => {
        for (const kind of KINDS) {
            const strokes = highlightStrokes(kind);
            assert.isTrue(strokes.length > 0, kind);
            for (const stroke of strokes) {
                const outline = taperOutline(stroke);
                const n = stroke.points.length;
                const widthAt = (i: number) => Math.hypot(outline[i].x - outline[2 * n - 1 - i].x, outline[i].y - outline[2 * n - 1 - i].y);
                assert.isTrue(widthAt(0) < 1e-6 && widthAt(n - 1) < 1e-6, `${kind} 兩端未收尖`);
                assert.isTrue(Math.abs(widthAt((n - 1) / 2) - stroke.width) < 1e-6, `${kind} 中段寬度`);
            }
        }
    });

    suite.test('四種剋制機制都對得到演出', () => {
        for (const kind of Object.values(HIGHLIGHT_KIND_BY_MECHANIC)) assert.isTrue(KINDS.includes(kind), kind);
    });

    suite.test('中央橫幅同一鍵一場只播一次，reset 後可再播', () => {
        const once = new HighlightBannerOnce();
        assert.isTrue(once.take('a'));
        assert.isFalse(once.take('a'));
        once.reset();
        assert.isTrue(once.take('a'));
    });

    suite.test('獨立橫幅不與招式名合併；招式名也不併進獨立橫幅', () => {
        const queue = new SkillBannerQueue();
        queue.push({ side: 'player', caster: '甲', names: ['招'] }, 0);
        assert.equals('queued', queue.push({ side: 'player', caster: '乙', names: ['高光'], standalone: true }, 0.1));
        assert.equals(1, queue.showing!.names.length);
        assert.equals('乙', queue.finish(1)!.caster);
        assert.equals('queued', queue.push({ side: 'player', caster: '丙', names: ['招二'] }, 1.1));
        assert.equals(1, queue.showing!.names.length);
    });

    suite.test('四語系都有高光字串', () => {
        const keys = ['ascend.banner', 'ascend.float', 'combo.banner', 'combo.float', 'pikeWall', 'deepRaid', 'highGround', 'forestRaid'];
        for (const locale of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const raw = fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'i18n', `${locale}.json`), 'utf-8');
            for (const key of keys) assert.isTrue(raw.includes(`"ui.battle.highlight.${key}"`), `${locale} ${key}`);
        }
    });

    return suite;
}
