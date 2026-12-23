// @spec-source → 大廳任務完整循環規格書 doc_spec_1178 §5、§6；任務新畫面（PROG-2-12393）
/**
 * MissionContext — 把目前的存檔整理成任務各頁要的資料：季節、庫存、武將能力、文字。
 *
 * 任務榜、詳情、進行中、回報共用這一份，數字才不會各頁不同。
 *
 * Unity 對照：ViewModel 的資料來源。
 */
import { personalityTypeOf } from '../../core/mind/MindRules';
import { MISSION_BLOCK_TEXT } from '../../core/mission/MissionTypes';
import type { GameSession } from '../../core/managers/GameSession';
import { GUIDE_NAME_KEY, guideText } from '../../core/systems/GuideName';
import { missionText, type MissionTr } from '../core/HallDetailActionStates';
import type { MissionDetailContext } from './MissionDetailModel';

/** 任務資料還沒載好時回 null */
export function missionContextOf(session: GameSession, tr: MissionTr): MissionDetailContext | null {
    const service = session.missionService;
    const balance = session.missionData?.balance;
    if (!service || !balance) return null;
    const facts = new Map(session.missionGeneralFacts().map((g) => [g.id, g.stats]));
    const roster = new Map(session.roster.map((g) => [g.id, g]));
    return {
        service,
        season: session.gameTime.totalSeasonsElapsed,
        stock: session.hallMissionStock(),
        reconGrainCost: balance.recon.grainCost,
        hiddenRevealIntel: balance.hiddenRevealIntel,
        intelMarks: [balance.intelBands.vague, balance.intelBands.clear],
        statsOf: (id) => facts.get(id),
        generalOf: (id) => roster.get(id),
        personalityOf: (id) => {
            const general = roster.get(id);
            return general && personalityTypeOf(general as unknown as Parameters<typeof personalityTypeOf>[0]);
        },
        blockLabel: (block) => missionText(tr, `ui.mission.block.${block}`, MISSION_BLOCK_TEXT[block]),
        guideName: guideText(`{@${GUIDE_NAME_KEY}}`),
        tr,
    };
}
