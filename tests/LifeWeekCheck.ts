/**
 * LifeWeekCheck — 一週劇情故事檔的檢查規則（docs/design/life-week-format-1226f.md 第 4 節）。
 * 只有測試用；第 9 條（story-config 紀錄條目）要等存檔方案拍板，這裡沒做。
 */
import { createConditionEvaluator, type Condition } from '../assets/scripts/shared/foundation/Condition';
import {
    choiceDays, lifeWeekDayView, lifeWeekEnding, lifeWeekFacts, lifeWeekTextKeys, lifeWeekWhen, normalizeLifeWeek,
    type LifeWeek, type LifeWeekPicks, type LifeWeekVariant,
} from '../assets/scripts/core/life/LifeWeek';

export const LIFE_WEEK_COMBO_MAX = 4096;
const POSES = ['down', 'faceDown', 'slump', 'hop', 'in', 'out', 'walkOff', 'lean', 'far', 'turned', 'noWeapon'];
const MOODS = ['sleepy', 'glum', 'angry', 'happy', 'drunk', 'fire', 'tender'];
const FX = ['toss_wine', 'snore', 'walk_off'];
const TIMES = ['morning', 'noon', 'dusk', 'night'];
const ADULT_TAGS = ['alcohol', 'romance'];

export interface LifeWeekCheckContext {
    generals: Readonly<Record<string, { age?: number; gender?: string }>>;
    sceneIds: readonly string[];
    /** resources 底下的圖（不含副檔名）是否存在 */
    hasImage(resourcePath: string): boolean;
    art: { icons: Record<string, string | null>; generals: Record<string, { weaponIcon?: string }> };
    /** 已申請（任一申請檔）或已翻好的翻譯鍵 */
    textKeys: ReadonlySet<string>;
}

export interface LifeWeekCheckResult { errors: string[]; warnings: string[] }

/** 列舉所有選法；超過上限回 null */
export function lifeWeekCombos(week: LifeWeek): LifeWeekPicks[] | null {
    let out: Array<Record<number, string>> = [{}];
    for (const d of choiceDays(week)) {
        if (out.length * d.choice!.options.length > LIFE_WEEK_COMBO_MAX) return null;
        const next: Array<Record<number, string>> = [];
        for (const p of out) for (const o of d.choice!.options) next.push({ ...p, [d.day]: o.id });
        out = next;
    }
    return out;
}

function leaves(c: Condition): Array<Record<string, unknown>> {
    const o = c as unknown as { all?: Condition[]; any?: Condition[]; not?: Condition };
    if (o.all || o.any) return ([] as Array<Record<string, unknown>>).concat(...(o.all ?? o.any!).map(leaves));
    if (o.not) return leaves(o.not);
    return [c as unknown as Record<string, unknown>];
}

export function checkLifeWeek(raw: unknown, ctx: LifeWeekCheckContext): LifeWeekCheckResult {
    const errors: string[] = [];
    const warnings: string[] = [];
    const week = normalizeLifeWeek(raw);
    if (!week) return { errors: ['結構：形狀不對'], warnings };
    const bad = (rule: string, msg: string): void => { errors.push(`${rule}：${week.id} ${msg}`); };

    if (!/^[a-z0-9_]+$/.test(week.id)) bad('結構', 'id 只能用小寫英數與底線');
    week.days.forEach((d, i) => { if (d.day !== i + 1) bad('結構', `天數要從 1 連號（第 ${i + 1} 筆寫 ${d.day}）`); });
    for (const d of choiceDays(week)) {
        const ids = d.choice!.options.map((o) => o.id);
        if (ids.some((id, i) => ids.indexOf(id) !== i)) bad('結構', `第 ${d.day} 天選項 id 重複`);
    }
    const endingIds = week.endings.map((e) => e.id);
    if (endingIds.some((id, i) => endingIds.indexOf(id) !== i)) bad('結構', '結局 id 重複');

    // 斷鏈
    const castKeys = Object.keys(week.cast);
    for (const who of castKeys) if (week.cast[who].generalId.charAt(0) !== '@' && !ctx.generals[week.cast[who].generalId]) bad('斷鏈', `cast.${who} 沒有這位武將`);
    const scene = (id: string): void => {
        if (ctx.sceneIds.indexOf(id) < 0) bad('斷鏈', `沒有場景 ${id}`);
        else if (!ctx.hasImage(`life/scenes/${id}`)) warnings.push(`素材：場景 ${id} 沒圖（走 fallbackSceneId）`);
    };
    scene(week.fallbackSceneId);
    const icon = (code: string): void => {
        const weapon = /^weapon:(.+)$/.exec(code);
        if (weapon) {
            const cast = week.cast[weapon[1]];
            if (!cast) { bad('斷鏈', `${code} 沒有這個角色`); return; }
            const path = ctx.art.generals[cast.generalId]?.weaponIcon;
            if (!path) warnings.push(`素材：${cast.generalId} 沒有兵器圖（不畫）`);
            else if (!ctx.hasImage(path)) bad('斷鏈', `兵器圖不存在 ${path}`);
            return;
        }
        if (!(code in ctx.art.icons)) { bad('斷鏈', `沒有圖示代號 ${code}`); return; }
        const path = ctx.art.icons[code];
        if (path === null) warnings.push(`素材：圖示 ${code} 還沒有圖`);
        else if (!ctx.hasImage(path)) bad('斷鏈', `圖示圖不存在 ${path}`);
    };
    const variants: Array<{ at: string; day: number; v: LifeWeekVariant }> = [];
    for (const d of week.days) d.variants.forEach((v, i) => variants.push({ at: `第 ${d.day} 天版本 ${i + 1}`, day: d.day, v }));
    week.endings.forEach((e) => e.variants.forEach((v, i) => variants.push({ at: `結局 ${e.id} 版本 ${i + 1}`, day: week.days.length + 1, v })));
    for (const { at, v } of variants) {
        scene(v.sceneId);
        if (TIMES.indexOf(v.time) < 0) bad('斷鏈', `${at} time ${v.time}`);
        if (v.fx !== undefined && FX.indexOf(v.fx) < 0) bad('斷鏈', `${at} fx ${v.fx}`);
        for (const a of v.actors) {
            if (castKeys.indexOf(a.who) < 0) bad('斷鏈', `${at} 角色 ${a.who}`);
            for (const p of a.pose ?? []) if (POSES.indexOf(p) < 0) bad('斷鏈', `${at} pose ${p}`);
            if (a.mood !== undefined && MOODS.indexOf(a.mood) < 0) bad('斷鏈', `${at} mood ${a.mood}`);
        }
        for (const p of v.props ?? []) icon(p.icon);
    }
    for (const d of choiceDays(week)) for (const o of d.choice!.options) {
        icon(o.icon);
        if (o.genderOf !== undefined && castKeys.indexOf(o.genderOf) < 0) bad('斷鏈', `genderOf ${o.genderOf}`);
    }

    // 條件
    const evaluator = createConditionEvaluator();
    const optionIds = ([] as string[]).concat(...choiceDays(week).map((d) => d.choice!.options.map((o) => o.id)));
    /** validate 只查 kind；欄位缺漏或型別錯要試算一次才抓得到 */
    const fieldError = (leaf: Record<string, unknown>): string | null => {
        if (leaf.kind === 'flag' && leaf.value !== undefined && typeof leaf.value !== 'boolean') return 'flag 的 value 要是布林';
        try { evaluator.evaluate(leaf as unknown as Condition, {}); return null; } catch (e) { return String((e as Error).message); }
    };
    const cond = (at: string, c: Condition | undefined, day: number): void => {
        if (c === undefined) return;
        const invalid = evaluator.validate(c);
        if (invalid.length) { bad('條件', `${at} ${invalid.join('；')}`); return; }
        for (const leaf of leaves(c)) {
            const wrong = fieldError(leaf);
            if (wrong) bad('條件', `${at} ${wrong}`);
            if (leaf.kind === 'flag') {
                const m = /^pick\.(\d+)\.(.+)$/.exec(String(leaf.key));
                const d = m ? choiceDays(week).find((x) => x.day === Number(m[1])) : undefined;
                if (!m || !d || d.day >= day || !d.choice!.options.some((o) => o.id === m[2])) bad('條件', `${at} 旗標 ${String(leaf.key)} 要指向更早的選擇`);
            } else if (leaf.kind === 'compare') {
                const fact = String(leaf.fact);
                if (fact !== 'meter' && !(fact.indexOf('count.') === 0 && optionIds.indexOf(fact.slice(6)) >= 0)) bad('條件', `${at} 沒有事實 ${fact}`);
            } else if (leaf.kind !== 'const') {
                bad('條件', `${at} 播放器不提供 ${String(leaf.kind)}`);
            }
        }
    };
    for (const { at, day, v } of variants) {
        cond(at, v.when, day);
        v.actors.forEach((a) => cond(at, a.when, day));
        (v.props ?? []).forEach((p) => cond(at, p.when, day));
    }
    week.endings.forEach((e) => cond(`結局 ${e.id}`, e.when, week.days.length + 1));
    if (week.requires.when !== undefined) {
        const invalid = evaluator.validate(week.requires.when);
        if (invalid.length) bad('條件', `requires.when ${invalid.join('；')}`);
        else for (const leaf of leaves(week.requires.when)) {
            const wrong = fieldError(leaf);
            if (wrong) bad('條件', `requires.when ${wrong}`);
            if (leaf.kind !== 'flag' && !(leaf.kind === 'compare' && (leaf.fact === 'season' || leaf.fact === 'seasons')) && leaf.kind !== 'const') bad('條件', 'requires.when 只能查 season、seasons、flag');
        }
    }

    // 保底
    const last = <T>(list: readonly T[]): T => list[list.length - 1];
    for (const d of week.days) if (last(d.variants).when !== undefined) bad('保底', `第 ${d.day} 天最後一個版本不能有 when`);
    if (last(week.endings).when !== undefined) bad('保底', '最後一個結局不能有 when');
    for (const e of week.endings) if (last(e.variants).when !== undefined) bad('保底', `結局 ${e.id} 最後一個版本不能有 when`);

    // 到不了＋每個畫面至少一人
    const combos = lifeWeekCombos(week);
    if (!combos) bad('到不了', `選法超過 ${LIFE_WEEK_COMBO_MAX} 種，請拆分`);
    else {
        const used = new Set<unknown>();
        const pick = (list: readonly LifeWeekVariant[], day: number, picks: LifeWeekPicks): void => {
            const facts = lifeWeekFacts(week, picks, day);
            const v = list.find((x) => lifeWeekWhen(x.when, facts));
            if (!v) return;
            used.add(v);
            v.actors.concat().forEach((a) => { if (lifeWeekWhen(a.when, facts)) used.add(a); });
            (v.props ?? []).forEach((p) => { if (lifeWeekWhen(p.when, facts)) used.add(p); });
        };
        for (const picks of combos) {
            for (const d of week.days) {
                pick(d.variants, d.day, picks);
                if (!lifeWeekDayView(week, picks, d.day)?.screen?.actors.length) bad('畫面', `第 ${d.day} 天有畫面沒有人`);
            }
            const end = lifeWeekEnding(week, picks);
            if (!end) { bad('到不了', '有選法沒有結局'); continue; }
            const e = week.endings.find((x) => x.id === end.id)!;
            used.add(e);
            pick(e.variants, week.days.length + 1, picks);
            if (!end.screen?.actors.length) bad('畫面', `結局 ${end.id} 有畫面沒有人`);
        }
        for (const e of week.endings) if (!used.has(e)) bad('到不了', `結局 ${e.id}`);
        for (const { at, v } of variants) {
            if (!used.has(v)) { bad('到不了', at); continue; }
            if (v.actors.some((a) => a.when !== undefined && !used.has(a)) || (v.props ?? []).some((p) => p.when !== undefined && !used.has(p))) bad('到不了', `${at} 有元素永遠不出現`);
        }
    }

    // 缺鍵。.she 缺、但 .he 有＝待企劃：只提醒（執行時女性伙伴會因缺鍵不出現）。四語是否翻好由執行時 hasText 把關。
    for (const gender of ['male', 'female'] as const) {
        for (const key of lifeWeekTextKeys(week, () => gender)) {
            if (ctx.textKeys.has(key)) continue;
            if (/\.she$/.test(key) && ctx.textKeys.has(key.replace(/she$/, 'he'))) warnings.push(`待企劃：${key}`);
            else bad('缺鍵', key);
        }
    }
    if (/[\u3400-\u9fff]/.test(JSON.stringify(raw))) bad('缺鍵', '故事檔不可內嵌中文');

    // 年齡
    const minAge = week.requires.minAge;
    if ((week.tags ?? []).some((t) => ADULT_TAGS.indexOf(t) >= 0) && minAge < 18) bad('年齡', '含酒或戀愛的故事 minAge 要 18 以上');
    for (const who of castKeys) {
        const g = ctx.generals[week.cast[who].generalId];
        if (g && !((g.age ?? 0) >= minAge)) bad('年齡', `${week.cast[who].generalId} 未滿 ${minAge}`);
    }

    const unique = (list: string[]): string[] => list.filter((x, i) => list.indexOf(x) === i);
    return { errors: unique(errors), warnings: unique(warnings) };
}
