/**
 * DailyRumorNews — 三國日報的「市井傳聞」段（純邏輯，不依賴 cc）
 *
 * 每個登入日產生 1 則：雜貨鋪特價（daily-news-rumor.json）加一件生活技能作品（life-skill-works.json）。
 * 挑選與句型都由登入日字串雜湊決定，不耗亂數，同一天結果一致。句庫與名字都在 JSON。
 *
 * Unity 對照：像一張每天換內容的告示板，內容由日期算出，不用抽獎。
 */
import rumorData from '../../../resources/data/daily-news-rumor.json';
import worksData from '../../../resources/data/life-skill-works.json';
import type { DailyNewsItem } from './DailyNewsEngine';

export interface RumorSpecial {
    readonly itemId: string;
    readonly name: string;
}

export interface DailyRumorData {
    readonly shop: string;
    readonly specials: readonly RumorSpecial[];
    readonly parts: {
        readonly character: string;
        readonly emotion: string;
        readonly templates: readonly string[];
        readonly resultLines: readonly string[];
    };
}

/** 生活技能作品表裡所有作品名（skills.<技能>.works[].name），作品表缺項時回傳空陣列 */
export function workNamesOf(data: unknown): string[] {
    const skills = (data as { skills?: Record<string, { works?: { name?: unknown }[] }> } | undefined)?.skills ?? {};
    return Object.values(skills).flatMap((skill) => (skill.works ?? []).flatMap((w) => (typeof w.name === 'string' && w.name ? [w.name] : [])));
}

/** 字串雜湊（32 位無號），只用來挑句子，不是安全用途 */
export function rumorHash(day: string): number {
    let h = 0;
    for (let i = 0; i < day.length; i++) h = (Math.imul(h, 31) + day.charCodeAt(i)) >>> 0;
    return h;
}

function fill(template: string, args: Readonly<Record<string, string>>): string {
    return template.replace(/\{(\w+)\}/g, (whole, key: string) => args[key] ?? whole);
}

/** 今天的市井傳聞（1 則）；雜貨鋪特價或作品名為空時不出 */
export function dailyRumorNews(
    day: string,
    data: DailyRumorData = rumorData as DailyRumorData,
    works: readonly string[] = workNamesOf(worksData),
): DailyNewsItem[] {
    const { specials, parts } = data;
    if (specials.length === 0 || works.length === 0 || parts.templates.length === 0 || parts.resultLines.length === 0) return [];
    const h = rumorHash(day);
    const special = specials[h % specials.length];
    const work = works[(h >>> 8) % works.length];
    const template = parts.templates[(h >>> 16) % parts.templates.length];
    const result = parts.resultLines[(h >>> 4) % parts.resultLines.length];
    return [{
        type: 'RUMOR',
        character: parts.character,
        emotion: parts.emotion,
        action: fill(template, { shop: data.shop, goods: special.name, work }),
        result,
    }];
}
