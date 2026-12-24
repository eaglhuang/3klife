// @spec-source → 招賢館路人傳聞（PROG-2-12451）；武將所在來自生活層作息（LifeSceneChooser）
/**
 * RecruitAreas — 把生活層作息快照變成招賢館的 areaOf：路人說武將「現在在哪」用的是真實所在場景名，
 * 不在生活層名冊裡的武將、或場景名查不到的，回 null（畫面就不出傳聞，不亂編地點）。
 * Unity 對照：一個把 Snapshot 轉成地名的小 Adapter。
 */
import { defaultStatesFromRoster } from '../../core/life/LifeSceneChooser';
import { DEFAULT_SCHEDULE_PROVIDER } from '../../core/life/LifeScheduleProvider';
import type { ScheduleProvider } from '../../core/life/LifeScheduleProvider';
import type { LifeData, LifeSnapshot } from '../../core/life/types';
import type { GeneralConfig } from '../../core/models/GeneralUnit';
import type { UxLookup } from './UxText';

/** 依名冊與時段算出目前快照；同一輸入必得同一結果 */
export function lifeSnapshotNow(data: LifeData, quarter: number, slotSeq: number, schedule: ScheduleProvider = DEFAULT_SCHEDULE_PROVIDER): LifeSnapshot {
    return schedule.snapshot({ data, quarter, slotSeq, states: defaultStatesFromRoster(data) });
}

/** 名冊用底線（zhuge_liang），武將表用連字號（zhuge-liang）；兩種都找 */
function choiceOf(snapshot: LifeSnapshot, id: string): string | null {
    const c = snapshot.choices[id] ?? snapshot.choices[id.replace(/-/g, '_')] ?? snapshot.choices[id.replace(/_/g, '-')];
    return c?.sceneId ?? null;
}

export function lifeAreaOf(snapshot: LifeSnapshot | null | undefined, lookup: UxLookup | undefined): ((general: GeneralConfig) => string | null) {
    return (general) => {
        if (!snapshot || !lookup) return null;
        const sceneId = choiceOf(snapshot, general.id);
        if (!sceneId) return null;
        const key = `life.scene.${sceneId}`;
        const name = lookup(key);
        return name && name !== key ? name : null;
    };
}
