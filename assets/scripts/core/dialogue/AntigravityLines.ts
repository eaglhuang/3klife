// @spec-source → Antigravity 12/17 v3 台詞（PROG-2-12451）；資料 data/antigravity-1217
/**
 * AntigravityLines — 換季短句、招賢館／茶館路人、喜酒與孩子出生的取句函式（純 TS，不依賴 cc）。
 * 規則：同一個「桶」（同一季、同一個人、同一類）不會連續兩次抽到同一句；
 * 文字先查四語系（lookup），缺譯顯示資料檔裡的中文備援。演出與畫面由各接線處負責。
 * Unity 對照：像一個無狀態的 DialoguePicker，上一句記在 LineRotator。
 */
import seasonRaw from '../../../resources/data/antigravity-1217/season-transition.json';
import passerbyRaw from '../../../resources/data/antigravity-1217/passerby-lookup.json';
import weddingRaw from '../../../resources/data/antigravity-1217/wedding-lines.json';

export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';
export type PasserbyGroup = 'recruit_hall' | 'teahouse';
export type WeddingKind = 'couple' | 'birth';
/** 四語系查表；沒翻譯回 undefined 或原鍵 */
export type LineLookup = (key: string, ...args: string[]) => string | undefined;

export interface CoupleLine { speaker: string; text: string }
export interface CoupleExchange { id: string; personality: string; a: CoupleLine; b: CoupleLine }

const ZH: Readonly<Record<string, string>> = { ...seasonRaw.zh, ...passerbyRaw.zh, ...weddingRaw.zh };

/** 查字：四語系有就用，沒有用中文備援；{0}{1} 代入 */
export function lineText(key: string, lookup?: LineLookup, ...args: string[]): string {
    const found = lookup?.(key, ...args);
    const text = found && found !== key ? found : (ZH[key] ?? key).replace(/\{(\d)\}/g, (_m, i: string) => args[Number(i)] ?? '');
    return text;
}

/** 記每個桶上一次抽到哪句，下一次避開 */
export class LineRotator {
    private readonly _last = new Map<string, string>();

    /** rng 回 0～1；只有一句可選時照給 */
    public pick(bucket: string, keys: readonly string[], rng: () => number = Math.random): string {
        const last = this._last.get(bucket);
        const pool = keys.length > 1 ? keys.filter((k) => k !== last) : keys;
        const key = pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
        this._last.set(bucket, key);
        return key;
    }
}

const SEASONS = seasonRaw.seasons as Readonly<Record<SeasonId, readonly string[]>>;

/** 換季過場的一句（每季 10 句；同一季不連續重複） */
export function seasonTransitionLine(season: SeasonId, rot: LineRotator, rng?: () => number, lookup?: LineLookup): string {
    return lineText(rot.pick(`season:${season}`, SEASONS[season], rng), lookup);
}

/** 路人說話看人：武力高才說身手，智力高才說腦袋好，其他用中性句 */
export type PasserbyTrait = 'str' | 'int' | null;

/** 某項 80 以上、且比另一項高 10 以上才算特別突出 */
export function passerbyTrait(str: number, int: number): PasserbyTrait {
    if (str >= 80 && str - int >= 10) return 'str';
    if (int >= 80 && int - str >= 10) return 'int';
    return null;
}

/** 路人報武將在哪：招賢館（找人）或茶館（八卦）；同一位武將不連續重複。trait 只對招賢館有用 */
export function passerbyLine(group: PasserbyGroup, name: string, area: string, rot: LineRotator, rng?: () => number, lookup?: LineLookup, trait: PasserbyTrait = null): string {
    const pool = group === 'recruit_hall' && trait === 'str' ? passerbyRaw.recruit_str
        : group === 'recruit_hall' && trait === 'int' ? passerbyRaw.recruit_int
            : passerbyRaw[group];
    return lineText(rot.pick(`passerby:${group}:${trait ?? ''}:${name}`, pool, rng), lookup, name, area);
}

/** 招賢館路人傳聞（不帶地點）：武將沒有真實所在時用；同一位武將不連續重複 */
export function passerbyNoAreaLine(name: string, rot: LineRotator, rng?: () => number, lookup?: LineLookup): string {
    return lineText(rot.pick(`passerby:noarea:${name}`, passerbyRaw.recruit_noarea, rng), lookup, name);
}

/** 喜酒賓客祝福一句 */
export function weddingBlessing(rot: LineRotator, rng?: () => number, lookup?: LineLookup): string {
    return lineText(rot.pick('wedding:blessing', weddingRaw.blessings, rng), lookup);
}

/**
 * 夫妻對話一組（喜酒：couple；孩子出生：birth）。給了性格就挑同性格那組（沒有就任挑）；
 * 同一類不連續出同一組。
 */
export function coupleExchange(kind: WeddingKind, rot: LineRotator, personality?: string, rng?: () => number, lookup?: LineLookup): CoupleExchange {
    const sets = weddingRaw[kind];
    const match = personality ? sets.filter((s) => s.personality === personality) : [];
    const pool = match.length > 0 ? match : sets;
    const id = rot.pick(`wedding:${kind}`, pool.map((s) => s.id), rng);
    const set = sets.find((s) => s.id === id)!;
    return {
        id, personality: set.personality,
        a: { speaker: set.a.speaker, text: lineText(set.a.key, lookup) },
        b: { speaker: set.b.speaker, text: lineText(set.b.key, lookup) },
    };
}

/** 一場喜酒的台詞：賓客祝福一句＋夫妻一問一答一組；同一場共用一個 rotator，不會重複 */
export function banquetLines(lookup?: LineLookup, rng?: () => number): { blessing: string; couple: CoupleExchange } {
    const rot = new LineRotator();
    return { blessing: weddingBlessing(rot, rng, lookup), couple: coupleExchange('couple', rot, undefined, rng, lookup) };
}
