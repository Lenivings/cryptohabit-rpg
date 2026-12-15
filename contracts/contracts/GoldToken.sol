// SPDX-License-Identifier: MIT
pragma solidity ^0.8.39;
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Burnable} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";

contract GoldToken is ERC20, ERC20Burnable {
    //тут просто задаем время сброса и кол токенов 
    uint256 public constant FAUCET_AMOUNT = 100 * 10 ** 18;
    uint256 public constant FAUCET_COOLDOWN = 1 days;
    //стартовый размер казны гильдии
    uint256 public constant INITIAL_TREASURY = 1_000_000 * 10 ** 18;

    //запоминаем время след выдачи
    mapping(address => uint256) public nextClaimTime;
    
    //токен и символ
    ///@notice Создаёт токен и выпускает стартовую казну гильдии.
    ///@param treasury Адрес первоначального получателя казны.
    constructor(address treasury) ERC20("Guild Gold", "GOLD") {
        _mint(treasury, INITIAL_TREASURY);
    }

    //бесплатная выдача игровой валюты
    function faucet() external {
        require(
            block.timestamp >= nextClaimTime[msg.sender],
            "Faucet: wait 24 hours"
        );

        //новый таймер
        nextClaimTime[msg.sender] = block.timestamp + FAUCET_COOLDOWN;

        //создание токенов
        _mint(msg.sender, FAUCET_AMOUNT);
    }
}