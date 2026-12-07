import {
    DOJO_SPAR_CONFIG,
    exchangeTokensForHouseScore,
    grantStarterTokens,
    settleDojoSpar,
} from '../assets/scripts/core/systems/DojoSparModel';
import { TestSuite, assert } from './TestRunner';

export function createDojoSparModelSuite(): TestSuite {
    const suite = new TestSuite('DojoSparModel');

    suite.test('道場切磋彩頭全數退回、勝敗皆有系統加發且不賠錢', () => {
        const res = settleDojoSpar({
            challengerTokens: 2,
            defenderTokens: 1,
            challengerMintedThisSeason: 0,
            defenderMintedThisSeason: 0,
            winner: 'challenger',
        });
        assert.isTrue(res.ok);
        if (res.ok) {
            assert.equals(res.challengerTokensAfter, 4, '贏家：彩頭退回 1 + 加發 2');
            assert.equals(res.defenderTokensAfter, 2, '輸家：彩頭退回 1 + 加發 1');
            assert.equals(res.challengerMintedAdded, 2);
            assert.equals(res.defenderMintedAdded, 1);
        }

        const capped = settleDojoSpar({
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

    suite.test('道場切磋平手結算（provisional）：彩頭全退、雙方各加發 1 枚', () => {
        const draw = settleDojoSpar({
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

    suite.test('首次成立道場贈 2 枚，且只贈一次', () => {
        assert.equals(grantStarterTokens({ alreadyGranted: false }).granted, 2);
        assert.equals(grantStarterTokens({ alreadyGranted: true }).granted, 0);
    });

    suite.test('信物不可購買，數值與草案一致', () => {
        assert.isFalse(DOJO_SPAR_CONFIG.purchasable);
        assert.equals(DOJO_SPAR_CONFIG.starterTokens, 2);
        assert.equals(DOJO_SPAR_CONFIG.winMintTokens, 2);
        assert.equals(DOJO_SPAR_CONFIG.loseMintTokens, 1);
        assert.equals(DOJO_SPAR_CONFIG.drawMintTokens, 1);
        assert.equals(DOJO_SPAR_CONFIG.tokenMintCapPerSeason, 12);
        assert.equals(DOJO_SPAR_CONFIG.tokenToHouseScore, 60);
        assert.equals(DOJO_SPAR_CONFIG.tokenHouseScoreCapPerSeason, 300);
    });

    suite.run();
    return suite;
}
