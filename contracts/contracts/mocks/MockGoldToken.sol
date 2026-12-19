// SPDX-License-Identifier: MIT
pragma solidity ^0.8.39;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract MockGoldToken is ERC20 {
    constructor() ERC20("Mock Guild Gold", "mGOLD") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    // Функция сжигания токенов на аккаунте.
    // Нужна для тестирования защиты от underflow при нарушении финансового инварианта в QuestManager.
    function burn(address from, uint256 amount) external {
        _burn(from, amount);
    }
}