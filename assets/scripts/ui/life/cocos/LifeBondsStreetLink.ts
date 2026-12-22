// @spec-source → PROG-2-12623 生活圈結親生子畫面接線（草稿，待使用者審）
/**
 * LifeBondsStreetLink — 街上場景與結親生子的小接線：頭上標記表、季節推進生子泡泡。
 * StreetQHeadProto 只呼叫這裡，不直接碰 lifeBonds／lifeChildren；生子由 GameSession 換季結算處理（不靠進街），這裡只把「這次新生的」顯示成泡泡。
 */
import { GAME_SESSION_EVENTS } from '../../../core/managers/GameSession';
import { services } from '../../../core/managers/ServiceLoader';
import { emitLineBubble, buildLineBubblePayload } from '../StreetBubbleEvents';
import { bondBadgeMap, birthBubbleOf, type BondBirth, type BondBirthHost } from '../LifeBondsUiModel';

/** 生子泡泡初版短句（中文後備；i18n key life.bond.born.1～3，{0}＝配偶名） */
const BORN_FALLBACK_ZH: Readonly<Record<string, string>> = {
    'life.bond.born.1': '與{0}喜得貴子！',
    'life.bond.born.2': '家裡添了新丁，{0}笑得合不攏嘴。',
    'life.bond.born.3': '和{0}的孩子出生了。',
};

export class LifeBondsStreetLink {
    private badges = new Map<string, string>();
    private unsub: (() => void) | null = null;

    /** 訂閱季節推進；回傳解除函式也會存在內部，destroy 時呼叫 */
    public start(t: (key: string) => string): void {
        this.unsub = services().event.on(GAME_SESSION_EVENTS.SeasonAdvanced, () => { this.onSeasonAdvanced(t); });
    }

    public destroy(): void {
        this.unsub?.();
        this.unsub = null;
    }

    /** 重掃頭上標記（來源：session.lifeBonds） */
    public refreshBadges(bonds: BondBirthHost['lifeBonds']): void {
        this.badges = bondBadgeMap(bonds);
    }

    public badgeOf(id: string): string | undefined {
        return this.badges.get(id);
    }

    /** 季節推進：把這次換季新生的孩子在父方頭上冒泡泡（不再自己生）；沒有工作階段時略過 */
    public onSeasonAdvanced(t: (key: string) => string): number {
        let session: ReturnType<typeof services>['session'];
        try { session = services().session; } catch { return 0; }
        const births: BondBirth[] = session.lastLifeBondBirths.map((b) => ({ parentA: b.parentA, parentB: b.parentB, childId: b.childId }));
        const tr = (key: string): string => {
            const s = t(key);
            return s === key ? (BORN_FALLBACK_ZH[key] ?? '') : s;
        };
        const nameOf = (id: string): string => session.roster.find((g) => g.id === id)?.name ?? id;
        for (const birth of births) {
            const bubble = birthBubbleOf(birth, tr, nameOf);
            if (bubble) emitLineBubble(buildLineBubblePayload(bubble.actorId, bubble.text));
        }
        this.refreshBadges(session.lifeBonds);
        return births.length;
    }
}
