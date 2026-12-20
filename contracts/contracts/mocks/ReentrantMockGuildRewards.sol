// SPDX-License-Identifier: MIT
pragma solidity ^0.8.39;

import {IGuildRewards} from "../interfaces/IGuildRewards.sol";
import {IQuestManager} from "../interfaces/IQuestManager.sol";

contract ReentrantMockGuildRewards is IGuildRewards {
    address public questManager;
    uint256 public questId;
    bool public attackEnabled;

    bool public voteCallSucceeded;
    bool public finalizeCallSucceeded;

    bytes4 public voteError;
    bytes4 public finalizeError;

    uint256 public rewardPlayerCalls;
    uint256 public penalizePlayerCalls;
    uint256 public penalizeJudgeCalls;

    mapping(address => uint256) public playerLevels;

    function configureAttack(
        address questManagerAddress,
        uint256 targetQuestId
    ) external {
        questManager = questManagerAddress;
        questId = targetQuestId;
        attackEnabled = true;
    }

    function rewardPlayer(
        address,
        uint256,
        IQuestManager.Category
    ) external override {
        rewardPlayerCalls++;
        _attack();
    }

    function penalizePlayer(address) external override {
        penalizePlayerCalls++;
        _attack();
    }

    function penalizeJudge(address) external override {
        penalizeJudgeCalls++;
        _attack();
    }

    function _attack() internal {
        if (!attackEnabled) return;

        // Не допускаем повторного запуска атаки.
        attackEnabled = false;

        (bool voteOk, bytes memory voteData) =
            questManager.call(
                abi.encodeWithSignature(
                    "vote(uint256,bool)",
                    questId,
                    true
                )
            );

        (bool finalizeOk, bytes memory finalizeData) =
            questManager.call(
                abi.encodeWithSignature(
                    "finalizeQuest(uint256)",
                    questId
                )
            );

        voteCallSucceeded = voteOk;
        finalizeCallSucceeded = finalizeOk;

        voteError = _getErrorSelector(voteData);
        finalizeError = _getErrorSelector(finalizeData);
    }

    function _getErrorSelector(
        bytes memory data
    ) private pure returns (bytes4 result) {
        if (data.length >= 4) {
            assembly {
                result := mload(add(data, 32))
            }
        }
    }

    function getStats(
        address player
    ) external view override returns (
        uint256 xp,
        uint256 level,
        uint256 hp
    ) {
        level = playerLevels[player];

        if (level == 0) {
            level = 2;
        }

        return (0, level, 100);
    }

    function previewRewards(
        address
    ) external pure override returns (
        uint256 rewardXP,
        uint256 penaltyXP
    ) {
        return (0, 0);
    }
}