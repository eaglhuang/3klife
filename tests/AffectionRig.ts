import { giftToFemale, type FemaleSystemState } from '../assets/scripts/core/systems/FemaleSystemState';

/** 測試前置：直接放入「跨好幾季累積到的情意」，不受每季好感上限（上限另有 SeasonFriendshipCapWiring 測） */
export function setAffection(session: object, id: string, value: number): number {
    const s = session as { _femaleSystem: FemaleSystemState };
    s._femaleSystem = giftToFemale(s._femaleSystem, id, value);
    return s._femaleSystem.giftAffection[id] ?? 0;
}
