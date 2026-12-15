import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("GoldTokenModule", (m) => {
  //получатель стартовой казны
  const treasury = m.getAccount(1);

  //развёртывание контракта GoldToken
  const goldToken = m.contract("GoldToken", [treasury]);

  //возвращаем контракт для дальнейшего использования
  return { goldToken };
});
