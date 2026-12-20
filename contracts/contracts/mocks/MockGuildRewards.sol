// SPDX-License-Identifier: MIT
pragma solidity ^0.8.39;

import {IGuildRewards} from "../interfaces/IGuildRewards.sol";
import {IQuestManager} from "../interfaces/IQuestManager.sol";

contract MockGuildRewards is IGuildRewards {
    uint256 public rewardPlayerCalls;
    uint256 public penalizePlayerCalls;
    uint256 public penalizeJudgeCalls;

    address public lastRewardedPlayer;
    uint256 public lastRewardedQuestId;
    IQuestManager.Category public lastRewardedCategory;

    address public lastPenalizedPlayer;

    mapping(address => uint256) public playerLevels;
    mapping(address => uint256) public judgePenalizeCalls;

    function setLevel(address player, uint256 level) external {
        playerLevels[player] = level;
    }   

    function rewardPlayer(
        address player,
        uint256 questId,
        IQuestManager.Category category
    ) external override {
        rewardPlayerCalls++;

        lastRewardedPlayer = player;
        lastRewardedQuestId = questId;
        lastRewardedCategory = category;
    }

    function penalizePlayer(address player) external override {
        penalizePlayerCalls++;

        lastPenalizedPlayer = player;
    }

    function penalizeJudge(address judge) external override {
        penalizeJudgeCalls++;
        judgePenalizeCalls[judge]++;
    }

    function getStats(
        address player
    ) external view override returns (
        uint256 xp,
        uint256 level,
        uint256 hp
    ) {
        uint256 playerLevel = playerLevels[player];

        // Уровень 2 по умолчанию для тестов.
        if (playerLevel == 0) {
            playerLevel = 2;
        }

        return (0, playerLevel, 100);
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
