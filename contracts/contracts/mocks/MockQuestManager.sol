// SPDX-License-Identifier: MIT
pragma solidity ^0.8.39;

import {IGuildRewards} from "../interfaces/IGuildRewards.sol";
import {IQuestManager} from "../interfaces/IQuestManager.sol";

///@title Тестовая имитация QuestManager
///@notice Используется исключительно для тестирования GuildRewards.
contract MockQuestManager {

    IGuildRewards public immutable guildRewards;

    constructor(address rewardsAddress) {
        guildRewards = IGuildRewards(rewardsAddress);
    }

    ///@notice Имитирует успешное выполнение квеста.
    function rewardPlayer(
        address player,
        uint256 questId,
        IQuestManager.Category category
    ) external {
        guildRewards.rewardPlayer(player, questId, category);
    }

    ///@notice Имитирует провал квеста.
    function penalizePlayer(address player) external {
        guildRewards.penalizePlayer(player);
    }

    ///@notice Имитирует штраф судье за отсутствие голоса.
    ///@param judge Адрес судьи.
    function penalizeJudge(address judge) external {
        guildRewards.penalizeJudge(judge);
    }
}