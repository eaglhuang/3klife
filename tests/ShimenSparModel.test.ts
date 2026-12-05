import {
    exchangeTokensForHouseScore,
    settleShimenSpar,
} from '../assets/scripts/core/systems/ShimenSparModel';
import { TestSuite, assert } from './TestRunner';

export function createShimenSparModelSuite(): TestSuite {
    const suite = new TestSuite('ShimenSparModel');

    suite.test('師門切磋彩頭全數退回、勝敗皆有系統加發且不賠錢', () => {
        const res = settleShimenSpar({
            challengerTokens: 2,
            defenderTokens: 1,
            challengerMintedThisSeason: 0,
            defenderMintedThisSeason: 0,
            winner: 'challenger',
        });
        assert.isTrue(res.ok);
        if (res.ok) {
            assert.equals(res.challengerTokensAfter, 4);
            assert.equals(res.defenderTokensAfter, 2);
            assert.equals(res.challengerMintedAdded, 2);
            assert.equals(res.defenderMintedAdded, 1);
        }

        const capped = settleShimenSpar({
            challengerTokens: 3,
            defenderTokens: 2,
            challengerMintedThisSeason: 12,
            defenderMintedThisSeason: 12,
            winner: 'challenger',
        });
        assert.isTrue(capped.ok);
        if (capped.ok) {
            assert.equals(capped.challengerTokensAfter, 3, '達上限後押金照退、不賠錢');
            assert.equals(capped.challengerMintedAdded, 0);
        }
    });

    suite.test('師門切磋平手結算（TC-SPAR-03，provisional）：彩頭全退、雙方各加發 1 枚', () => {
        const draw = settleShimenSpar({
            challengerTokens: 2,
            defenderTokens: 2,
            challengerMintedThisSeason: 0,
            defenderMintedThisSeason: 12,
            winner: 'draw',
        });
        assert.isTrue(draw.ok);
        if (draw.ok) {
            assert.equals(draw.challengerTokensAfter, 3);
            assert.equals(draw.challengerMintedAdded, 1);
            assert.equals(draw.defenderTokensAfter, 2, '達每季上限時押金照退、不賠錢');
            assert.equals(draw.defenderMintedAdded, 0);
        }
    });

    suite.test('信物換積分：每枚 +60、每季封頂 300', () => {
        const res = exchangeTokensForHouseScore({
            ownedTokens: 6,
            tokensToSpend: 6,
            scoreGainedThisSeason: 0,
        });
        assert.isTrue(res.ok);
        if (res.ok) {
            assert.equals(res.spentTokens, 5);
            assert.equals(res.scoreAdded, 300);
            assert.equals(res.remainingTokens, 1);
        }

        const full = exchangeTokensForHouseScore({
            ownedTokens: 1,
            tokensToSpend: 1,
            scoreGainedThisSeason: 300,
        });
        assert.isFalse(full.ok);
        if (!full.ok) assert.equals(full.reason, 'SEASON_CAP_REACHED');
    });

    suite.run();
    return suite;
}
