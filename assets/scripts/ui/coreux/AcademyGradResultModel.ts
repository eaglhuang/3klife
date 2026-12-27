// @spec-source → 學府手機版（使用者裁定 2026-12-23）；結業結算直式入口接線，派工 2026-12-24
/**
 * AcademyGradResultModel — 把結業控制器寫進彈窗的同一份文字，整理成手機版結業頁的 AcademyGradView（純 TS）。
 */
import { generalStatsOf } from '../../core/systems/nurture/AcademyFinalAllocApply';
import { academyCapLine } from '../../core/systems/StatLayers';
import type { AcademyGraduationResult } from '../../core/systems/nurture/AcademyGraduation';
import type { AcademyGradShopItem, AcademyGradView } from './AcademyGradLayout';

/** 與結業彈窗的戰法購買列數一致（ACADEMY_GRADUATION_SHOP_ROWS） */
const SHOP_ROWS = 4;

const STAT_FALLBACK: Readonly<Record<string, string>> = { str: '武力', lea: '統率', int: '智力', pol: '政治', cha: '魅力' };

export function buildAcademyGradResultView(
    result: Readonly<AcademyGraduationResult>,
    texts: Readonly<Record<string, string>>,
    actives: Readonly<Record<string, boolean>>,
    lookup: (key: string) => string = (key) => key,
    shopItems?: readonly AcademyGradShopItem[],
    doneLabel?: string,
): AcademyGradView {
    const t = (key: string, fallback: string): string => {
        const v = lookup(key);
        return v && v !== key ? v : fallback;
    };
    const present = (list: (string | undefined)[]): string[] => list.filter((s): s is string => !!s);
    const rows: string[] = [];
    for (let i = 0; i < SHOP_ROWS; i++) {
        if (actives[`btnAcademyGradBuy${i}`]) rows.push(texts[`academyGradShopRow${i}`] ?? '');
    }
    const statName = (key: string): string => t(`ui.academy.ceremony.stat.${key}`, STAT_FALLBACK[key] ?? key);
    const stats = generalStatsOf(result.general);
    return {
        title: texts.academyGradTitle ?? '',
        subtitle: texts.academyGradGrade ?? '',
        heroName: result.general.name,
        heroId: result.general.id,
        grade: result.grade,
        scoreLabel: texts.academyGradStatTotal ?? '',
        stats: Object.entries(stats).map(([key, value]) => ({ label: statName(key), value, pct: value, key })),
        tactics: [],
        tacticsLimit: '',
        factors: [],
        factorsLimit: '',
        closeLabel: t('ui.common.confirm', '收下'),
        backLabel: t('academy.grad.back', '返回'),
        result: {
            lines: present([academyCapLine(stats, statName, lookup), texts.academyGradTactics, texts.academyGradTraits, texts.academyGradCareerMark]),
            recapLabel: t('academy.grad.recap_btn', '回顧與典禮'),
            gainsLabel: t('academy.grad.gains', '本年收穫'),
            moreLabel: t('academy.grad.more', '看全部'),
            recap: present([texts.academyGradRecap, texts.academyGradCeremony]),
            // 查得到餘額字才代表有戰法可買區（沒接商店或帳本時不顯示）
            shop: texts.academyGradShopBalance
                ? {
                    label: t('academy.grad.shop_btn', '買戰法'),
                    balance: texts.academyGradShopBalance,
                    rows,
                    empty: texts.academyGradShopRow0 ?? '',
                    items: shopItems ? [...shopItems] : undefined,
                    doneLabel: doneLabel ?? t('common.done', '完成'),
                }
                : null,
        },
    };
}
