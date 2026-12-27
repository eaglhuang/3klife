/** 劇情類測試用的假人物沒有年齡；這些測試測的不是年齡，整組當成年人（年齡另見 AdultGate.test） */
import { setActualAgeSource, setHouseholdAdultSource } from '../assets/scripts/core/systems/AdultGate';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import type { TestSuite } from './TestRunner';

export function asAdults(suite: TestSuite): TestSuite {
    const cases = (suite as unknown as { cases: Array<{ fn: () => void | Promise<void> }> }).cases;
    for (const tc of cases) {
        const fn = tc.fn;
        tc.fn = async () => {
            // 測試途中若有人建了 GameSession，它會接手年齡來源；所以原型上的查詢也一起換掉
            const real = GameSession.prototype.actualAgeOf;
            GameSession.prototype.actualAgeOf = () => 30;
            setActualAgeSource(() => 30);
            setHouseholdAdultSource(null); // 前面測試留下的當家判定不帶進來
            try { await fn(); } finally { GameSession.prototype.actualAgeOf = real; setActualAgeSource(null); }
        };
    }
    return suite;
}
