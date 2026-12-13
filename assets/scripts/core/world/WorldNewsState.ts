/**
 * WorldNewsState — 本季邸報資料（PROG-2-12210，docs/season-turn-world-show.md §8、大廳系統 E-4A）
 *
 * 純邏輯，不依賴 cc。季末結算後寫入一次，生活圈（路人台詞、店家、物價）與大廳（閒聊、日報）共讀同一份，
 * 不再各自抽事件。只存「本季」，下一季開始時整份取代。
 */
import { CredibilityBand, GradedEvent, ShowGrade } from './SeasonShowTypes';

export interface WorldNewsEntry {
    eventId: string;
    kind: string;
    cityId?: string;
    provinceId?: string;
    grade: ShowGrade;
    /** 0..1 */
    credibility: number;
    band: CredibilityBand;
    goodsId?: string;
    /** 是否上了本季頭條 */
    headline: boolean;
}

const GRADE_RANK: Record<ShowGrade, number> = { S: 4, A: 3, B: 2, C: 1, D: 0 };

/** 話題語氣：詳報／可靠＝肯定，傳聞／風聲＝存疑（生活圈路人依此挑句型） */
export function toneOfBand(band: CredibilityBand): 'certain' | 'doubtful' {
    return band === 'detailed' || band === 'reliable' ? 'certain' : 'doubtful';
}

export class WorldNewsState {
    private _season = 0;
    private _entries: WorldNewsEntry[] = [];

    get season(): number { return this._season; }
    get size(): number { return this._entries.length; }

    /** 整份取代本季邸報 */
    setSeason(season: number, entries: WorldNewsEntry[]): void {
        this._season = season;
        this._entries = entries.map((e) => ({ ...e }));
    }

    /** 由分級結果建立；credibilityOf 缺的事件依級別給預設（S/A 詳報、B 可靠、C 傳聞、D 風聲） */
    setFromGraded(
        season: number,
        graded: GradedEvent[],
        credibilityOf: (eventId: string) => { credibility: number; band: CredibilityBand } | undefined,
        headlineIds: string[] = [],
    ): void {
        const heads = new Set(headlineIds);
        this.setSeason(season, graded.map((g) => {
            const c = credibilityOf(g.event.id);
            const fallbackBand: CredibilityBand = g.grade === 'S' || g.grade === 'A' ? 'detailed'
                : g.grade === 'B' ? 'reliable' : g.grade === 'C' ? 'rumor' : 'whisper';
            return {
                eventId: g.event.id, kind: g.event.kind, cityId: g.event.cityId, provinceId: g.event.provinceId,
                grade: g.grade, credibility: c ? c.credibility : (fallbackBand === 'detailed' ? 1 : 0.5),
                band: c ? c.band : fallbackBand, goodsId: g.event.goodsId, headline: heads.has(g.event.id),
            };
        }));
    }

    clear(): void {
        this._season = 0;
        this._entries = [];
    }

    all(): WorldNewsEntry[] {
        return this._entries.map((e) => ({ ...e }));
    }

    byCity(cityId: string): WorldNewsEntry[] {
        return this._sorted(this._entries.filter((e) => e.cityId === cityId));
    }

    byProvince(provinceId: string): WorldNewsEntry[] {
        return this._sorted(this._entries.filter((e) => e.provinceId === provinceId));
    }

    byKind(kind: string): WorldNewsEntry[] {
        return this._sorted(this._entries.filter((e) => e.kind === kind));
    }

    /** 級別不低於 minGrade 的事件（D 以外給閒聊用，S/A 給城內特寫用） */
    atLeast(minGrade: ShowGrade): WorldNewsEntry[] {
        return this._sorted(this._entries.filter((e) => GRADE_RANK[e.grade] >= GRADE_RANK[minGrade]));
    }

    /** 有物價影響的事件（物價連動讀取） */
    withGoods(): WorldNewsEntry[] {
        return this._sorted(this._entries.filter((e) => !!e.goodsId));
    }

    /** 路人話題：優先該城、其次該州、最後全天下頭條；回傳最多 limit 條，附語氣 */
    topicsFor(cityId: string | undefined, provinceId: string | undefined, limit: number): Array<WorldNewsEntry & { tone: 'certain' | 'doubtful' }> {
        const seen = new Set<string>();
        const out: WorldNewsEntry[] = [];
        const push = (list: WorldNewsEntry[]) => {
            for (const e of list) {
                if (out.length >= limit) return;
                if (e.grade === 'D' || seen.has(e.eventId)) continue;
                seen.add(e.eventId);
                out.push(e);
            }
        };
        if (cityId) push(this.byCity(cityId));
        if (provinceId) push(this.byProvince(provinceId));
        push(this._sorted(this._entries.filter((e) => e.headline)));
        push(this._sorted(this._entries));
        return out.map((e) => ({ ...e, tone: toneOfBand(e.band) }));
    }

    private _sorted(list: WorldNewsEntry[]): WorldNewsEntry[] {
        return list.map((e) => ({ ...e })).sort((a, b) => {
            const g = GRADE_RANK[b.grade] - GRADE_RANK[a.grade];
            if (g !== 0) return g;
            return a.eventId < b.eventId ? -1 : a.eventId > b.eventId ? 1 : 0;
        });
    }
}

export function createWorldNewsState(): WorldNewsState {
    return new WorldNewsState();
}
