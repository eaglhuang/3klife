/** 錢莊室內熱點（life-bank-exchange.json 的 hotspots）：點了開店面二選一（openVenueChoice） */
export interface BankHotspot {
    readonly id: string;
    readonly sceneId: string;
    /** 全畫面 0～1 比例；x,y 為左下角，w,h 為寬高（同練習熱區） */
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
}

/** 開關關著回空陣列，畫面與原本一樣；開著只回指定場景的熱點 */
export function bankHotspotsIn(file: { enabled: boolean; hotspots?: readonly BankHotspot[] }, sceneId: string): BankHotspot[] {
    if (!file.enabled) return [];
    return (file.hotspots ?? []).filter((h) => h.sceneId === sceneId);
}
