import { expect } from "chai";
import { network } from "hardhat";

describe("QuestManager", function () {
    async function deployFixture() {
        const { ethers } = await network.create();

        const signers = await ethers.getSigners();

        const player = signers[0];
        const judges = signers.slice(1, 8);

        const gold = await ethers.deployContract("MockGoldToken");
        const guildRewards = await ethers.deployContract("MockGuildRewards");
        const questManager = await ethers.deployContract("QuestManager", [
            await gold.getAddress(),
            await guildRewards.getAddress(),
        ]);

        const playerTokens = ethers.parseEther("100000");

        await gold.mint(player.address, playerTokens);

        const latestBlock = await ethers.provider.getBlock("latest");
        const deadline = latestBlock!.timestamp + 3600;

        return {
            ethers,
            signers,
            player,
            judges,
            gold,
            guildRewards,
            questManager,
            deadline,
        };
    }

    async function approveStake(
        gold: any,
        player: any,
        questManager: any,
        amount: bigint
    ) {
        await gold.connect(player).approve(
            await questManager.getAddress(),
            amount
        );
    }

    async function fundTreasury(
        gold: any,
        questManager: any,
        amount: bigint
    ) {
        await gold.mint(await questManager.getAddress(), amount);
    }

    async function createTestQuest(judgesCount: number = 3) {
        const {
            ethers,
            signers,
            player,
            judges,
            gold,
            guildRewards,
            questManager,
            deadline,
        } = await deployFixture();

        const questStake = stake("100");

        await approveStake(
            gold,
            player,
            questManager,
            questStake
        );

        await fundTreasury(
            gold,
            questManager,
            stake("1000")
        );

        const selectedJudges = judges.slice(0, judgesCount);

        await questManager.createQuest(
            "Study Solidity",
            questStake,
            deadline,
            selectedJudges.map((j: any) => j.address),
            1
        );

        return {
            ethers,
            signers,
            player,
            judges: selectedJudges,
            gold,
            guildRewards,
            questManager,
            deadline,
        };
    }

    const stake = (amount: string) => BigInt(amount) * 10n ** 18n;

    // ---------------------------------------------------------------------
    // Развертывание
    // ---------------------------------------------------------------------

    describe("Deployment", function () {
        it("Should reject zero token address", async function () {
            const { ethers } = await network.create();

            const guildRewards = await ethers.deployContract("MockGuildRewards");
            const questManagerFactory = await ethers.getContractFactory("QuestManager");

            const deployment = questManagerFactory.deploy(
                ethers.ZeroAddress,
                await guildRewards.getAddress()
            );

            await expect(deployment).to.be.revertedWithCustomError(
                questManagerFactory,
                "InvalidTokenAddress"
            );
        });

        it("Should reject zero GuildRewards address", async function () {
            const { ethers } = await network.create();

            const gold = await ethers.deployContract("MockGoldToken");
            const questManagerFactory = await ethers.getContractFactory("QuestManager");

            const deployment = questManagerFactory.deploy(
                await gold.getAddress(),
                ethers.ZeroAddress
            );

            await expect(deployment).to.be.revertedWithCustomError(
                questManagerFactory,
                "InvalidGuildRewardsAddress"
            );
        });

        it("Should initialize external contract addresses", async function () {
            const { gold, guildRewards, questManager } = await deployFixture();

            expect(await questManager.goldToken()).to.equal(
                await gold.getAddress()
            );

            expect(await questManager.guildRewards()).to.equal(
                await guildRewards.getAddress()
            );
        });

        it("Should initialize quest ID with 1", async function () {
            const { questManager } = await deployFixture();

            expect(await questManager.nextQuestId()).to.equal(1);
        });

        it("Should have voting period of 2 days", async function () {
            const { questManager } = await deployFixture();

            expect(await questManager.VOTING_PERIOD()).to.equal(2 * 24 * 60 * 60);
        });
    });

    // ---------------------------------------------------------------------
    // Проверки createQuest
    // ---------------------------------------------------------------------

    describe("createQuest validation", function () {
        it("Should reject empty description", async function () {
            const { player, judges, questManager, deadline } =
                await deployFixture();

            await expect(
                questManager.createQuest(
                    "",
                    stake("100"),
                    deadline,
                    judges.slice(0, 3).map((j: any) => j.address),
                    1
                )
            ).to.be.revertedWithCustomError(
                questManager,
                "EmptyDescription"
            );
        });

        it("Should reject stake below minimum", async function () {
            const { player, judges, questManager, deadline } =
                await deployFixture();

            await expect(
                questManager.createQuest(
                    "Study Solidity",
                    stake("29"),
                    deadline,
                    judges.slice(0, 3).map((j: any) => j.address),
                    1
                )
            ).to.be.revertedWithCustomError(
                questManager,
                "InvalidStake"
            );
        });

        it("Should reject stake above maximum", async function () {
            const { judges, questManager, deadline } =
                await deployFixture();

            await expect(
                questManager.createQuest(
                    "Study Solidity",
                    stake("60001"),
                    deadline,
                    judges.slice(0, 3).map((j: any) => j.address),
                    1
                )
            ).to.be.revertedWithCustomError(
                questManager,
                "InvalidStake"
            );
        });

        it("Should reject deadline in the past or present", async function () {
            const { ethers, judges, questManager } =
                await deployFixture();

            const latestBlock = await ethers.provider.getBlock("latest");

            await expect(
                questManager.createQuest(
                    "Study Solidity",
                    stake("100"),
                    latestBlock!.timestamp,
                    judges.slice(0, 3).map((j: any) => j.address),
                    1
                )
            ).to.be.revertedWithCustomError(
                questManager,
                "InvalidDeadline"
            );
        });

        it("Should reject invalid number of judges", async function () {
            const { judges, questManager, deadline } =
                await deployFixture();

            await expect(
                questManager.createQuest(
                    "Study Solidity",
                    stake("100"),
                    deadline,
                    judges.slice(0, 2).map((j: any) => j.address),
                    1
                )
            ).to.be.revertedWithCustomError(
                questManager,
                "InvalidJudges"
            );
        });

        it("Should reject duplicate judges", async function () {
            const { judges, questManager, deadline } =
                await deployFixture();

            const judgeAddresses = [
                judges[0].address,
                judges[1].address,
                judges[0].address,
            ];

            await expect(
                questManager.createQuest(
                    "Study Solidity",
                    stake("100"),
                    deadline,
                    judgeAddresses,
                    1
                )
            ).to.be.revertedWithCustomError(
                questManager,
                "DuplicateJudge"
            ).withArgs(judges[0].address);
        });

        it("Should reject player as a judge", async function () {
            const { player, judges, questManager, deadline } =
                await deployFixture();

            const judgeAddresses = [
                player.address,
                judges[0].address,
                judges[1].address,
            ];

            await expect(
                questManager.createQuest(
                    "Study Solidity",
                    stake("100"),
                    deadline,
                    judgeAddresses,
                    1
                )
            ).to.be.revertedWithCustomError(
                questManager,
                "PlayerCannotBeJudge"
            );
        });

        it("Should reject zero address as a judge", async function () {
            const { ethers, judges, questManager, deadline } =
                await deployFixture();

            const judgeAddresses = [
                judges[0].address,
                judges[1].address,
                ethers.ZeroAddress,
            ];

            await expect(
                questManager.createQuest(
                    "Study Solidity",
                    stake("100"),
                    deadline,
                    judgeAddresses,
                    1
                )
            ).to.be.revertedWithCustomError(
                questManager,
                "InvalidJudges"
            );
        });
    });

    // ---------------------------------------------------------------------
    // Проверки средств
    // ---------------------------------------------------------------------

    describe("createQuest funds", function () {
        it("Should reject insufficient player balance", async function () {
            const {
                ethers,
                signers,
                judges,
                gold,
                questManager,
                deadline,
            } = await deployFixture();

            const brokePlayer = signers[8];

            await gold.connect(brokePlayer).getFunction("approve")(
                await questManager.getAddress(),
                stake("100")
            );

            await expect(
                questManager.connect(brokePlayer).createQuest(
                    "Study Solidity",
                    stake("100"),
                    deadline,
                    judges.slice(0, 3).map((j: any) => j.address),
                    1
                )
            ).to.be.revertedWithCustomError(
                questManager,
                "InsufficientBalance"
            );
        });

        it("Should reject insufficient allowance", async function () {
            const { player, judges, questManager, deadline } =
                await deployFixture();

            await expect(
                questManager.createQuest(
                    "Study Solidity",
                    stake("100"),
                    deadline,
                    judges.slice(0, 3).map((j: any) => j.address),
                    1
                )
            ).to.be.revertedWithCustomError(
                questManager,
                "InsufficientAllowance"
            );
        });

        it("Should reject insufficient treasury (empty)", async function () {
            const {
                player,
                judges,
                gold,
                questManager,
                deadline,
            } = await deployFixture();

            await approveStake(
                gold,
                player,
                questManager,
                stake("100")
            );

            await expect(
                questManager.createQuest(
                    "Study Solidity",
                    stake("100"),
                    deadline,
                    judges.slice(0, 3).map((j: any) => j.address),
                    1
                )
            ).to.be.revertedWithCustomError(
                questManager,
                "InsufficientTreasury"
            );
        });

        it("Should reject insufficient treasury (cannot cover all quest rewards)", async function () {
            const {
                player,
                judges,
                gold,
                questManager,
                deadline,
            } = await deployFixture();

            const questStake = stake("100");
            const insufficientTreasury = stake("49");

            await approveStake(
                gold,
                player,
                questManager,
                questStake
            );

            await fundTreasury(
                gold,
                questManager,
                insufficientTreasury
            );

            // При ставке 100 GOLD и трех судьях требуется 50 GOLD:
            // 20 GOLD - бонус игроку;
            // 10 GOLD x 3 - награды судьям.
            expect(await questManager.freeTreasury()).to.equal(
                insufficientTreasury
            );

            await expect(
                questManager.createQuest(
                    "Study Solidity",
                    questStake,
                    deadline,
                    judges.slice(0, 3).map((j: any) => j.address),
                    1
                )
            ).to.be.revertedWithCustomError(
                questManager,
                "InsufficientTreasury"
            );
        });

    });

    // ---------------------------------------------------------------------
    // Успешное создание квеста
    // ---------------------------------------------------------------------

    describe("createQuest success", function () {
        it("Should create quest and update all balances and lists", async function () {
            const {
                ethers,
                player,
                judges,
                gold,
                questManager,
                deadline,
            } = await deployFixture();

            const questStake = stake("100");
            const treasuryAmount = stake("1000");

            await approveStake(
                gold,
                player,
                questManager,
                questStake
            );

            await fundTreasury(
                gold,
                questManager,
                treasuryAmount
            );

            const playerBalanceBefore =
                await gold.balanceOf(player.address);

            const contractBalanceBefore =
                await gold.balanceOf(await questManager.getAddress());

            const tx = await questManager.createQuest(
                "Study Solidity",
                questStake,
                deadline,
                judges.slice(0, 3).map((j: any) => j.address),
                1
            );

            await expect(tx)
                .to.emit(questManager, "QuestCreated")
                .withArgs(
                    1,
                    player.address,
                    questStake,
                    deadline,
                    1
                );

            // Проверяем ID
            expect(await questManager.nextQuestId()).to.equal(2);

            // Проверяем балансы
            expect(await gold.balanceOf(player.address)).to.equal(
                playerBalanceBefore - questStake
            );

            expect(await gold.balanceOf(await questManager.getAddress()))
                .to.equal(contractBalanceBefore + questStake);

            // Проверяем allowance
            expect(
                await gold.allowance(
                    player.address,
                    await questManager.getAddress()
                )
            ).to.equal(0);

            // Проверяем финансовые обязательства
            const expectedReserve = stake("50");

            expect(await questManager.activeStakes()).to.equal(questStake);
            expect(await questManager.reservedRewards()).to.equal(
                expectedReserve
            );

            expect(
                await questManager.questReservedRewards(1)
            ).to.equal(expectedReserve);

            expect(await questManager.freeTreasury()).to.equal(
                treasuryAmount - expectedReserve
            );

            // Проверяем данные квеста
            const quest = await questManager.getQuest(1);

            expect(quest.player).to.equal(player.address);
            expect(quest.description).to.equal("Study Solidity");
            expect(quest.stake).to.equal(questStake);
            expect(quest.deadline).to.equal(deadline);
            expect(quest.judges).to.deep.equal(
                judges.slice(0, 3).map((j: any) => j.address)
            );
            expect(quest.proofURI).to.equal("");
            expect(quest.votesFor).to.equal(0);
            expect(quest.votesAgainst).to.equal(0);
            expect(quest.status).to.equal(0);
            expect(quest.category).to.equal(1);

            // Проверяем список игрока
            expect(
                await questManager.getQuestsByPlayer(player.address)
            ).to.deep.equal([1n]);

            // Проверяем списки судей
            for (const judge of judges.slice(0, 3)) {
                expect(
                    await questManager.getQuestsByJudge(judge.address)
                ).to.deep.equal([1n]);
            }
        });

        it("Should allow minimum stake", async function () {
            const { player, judges, gold, questManager, deadline } =
                await deployFixture();

            await approveStake(gold, player, questManager, stake("30"));
            await fundTreasury(gold, questManager, stake("100"));

            const tx = await questManager.createQuest(
                "Minimum stake",
                stake("30"),
                deadline,
                judges.slice(0, 3).map((j: any) => j.address),
                0
            );
            await tx.wait();

        });

        it("Should allow maximum stake", async function () {
            const { player, judges, gold, questManager, deadline } =
                await deployFixture();

            await approveStake(
                gold,
                player,
                questManager,
                stake("60000")
            );

            await fundTreasury(
                gold,
                questManager,
                stake("100000")
            );

            const tx = await questManager.createQuest(
                "Maximum stake",
                stake("60000"),
                deadline,
                judges.slice(0, 3).map((j: any) => j.address),
                0
            );
            await tx.wait();

        });

        it("Should allow 3, 5 and 7 judges", async function () {
            const { player, judges, gold, questManager, deadline } =
                await deployFixture();

            await approveStake(
                gold,
                player,
                questManager,
                stake("300")
            );

            await fundTreasury(
                gold,
                questManager,
                stake("10000")
            );

            for (const count of [3, 5, 7]) {
                await questManager.createQuest(
                    `Quest with ${count} judges`,
                    stake("100"),
                    deadline,
                    judges.slice(0, count).map((j: any) => j.address),
                    1
                );
            }

            expect(await questManager.nextQuestId()).to.equal(4);

            for (let i = 0; i < 7; i++) {
                const expectedCount = i < 3 ? 3 : i < 5 ? 2 : 1;

                expect(
                    await questManager.getQuestsByJudge(judges[i].address)
                ).to.have.lengthOf(expectedCount);
            }
        });
    });

    // ---------------------------------------------------------------------
    // Проверка submitProof
    // ---------------------------------------------------------------------

    describe("submitProof validation", function () {
        it("Should reject proof submission by another address", async function () {
            const { signers, questManager } = await createTestQuest();

            await expect(
                questManager.connect(signers[1]).submitProof(
                    1,
                    "ipfs://QmExampleProof"
                )
            ).to.be.revertedWithCustomError(
                questManager,
                "NotQuestCreator"
            );
        });

        it("Should reject proof submission for non-existent quest", async function () {
            const { player, questManager } = await deployFixture();

            const nonExistentQuestId = await questManager.nextQuestId();

            await expect(
                questManager.connect(player).submitProof(
                    nonExistentQuestId,
                    "ipfs://QmNonExistentQuest"
                )
            ).to.be.revertedWithCustomError(
                questManager,
                "QuestNotFound"
            );
        });

        it("Should reject empty proof URI", async function () {
            const { player, questManager } = await createTestQuest();

            await expect(
                questManager.connect(player).submitProof(1, "")
            ).to.be.revertedWithCustomError(
                questManager,
                "EmptyProofURI"
            );
        });

        it("Should reject proof submission exactly at deadline", async function () {
            const { ethers, player, questManager, deadline } =
                await createTestQuest();

            await ethers.provider.send("evm_setNextBlockTimestamp", [
                deadline,
            ]);

            await expect(
                questManager.connect(player).submitProof(
                    1,
                    "ipfs://QmExampleProof"
                )
            ).to.be.revertedWithCustomError(
                questManager,
                "ProofDeadlinePassed"
            );
        });

        it("Should reject proof submission one second after deadline", async function () {
            const { ethers, player, questManager, deadline } =
                await createTestQuest();

            await ethers.provider.send("evm_setNextBlockTimestamp", [
                deadline + 1,
            ]);

            await expect(
                questManager.connect(player).submitProof(
                    1,
                    "ipfs://QmExampleProof"
                )
            ).to.be.revertedWithCustomError(
                questManager,
                "ProofDeadlinePassed"
            );
        });

        it("Should reject repeated proof submission", async function () {
            const { player, questManager } = await createTestQuest();

            await questManager.connect(player).submitProof(
                1,
                "ipfs://QmFirstProof"
            );

            await expect(
                questManager.connect(player).submitProof(
                    1,
                    "ipfs://QmSecondProof"
                )
            ).to.be.revertedWithCustomError(
                questManager,
                "WrongStatus"
            ).withArgs(1);
        });

        it("Should reject proof submission after quest is closed", async function () {
            const { ethers, player, questManager, deadline } =
                await createTestQuest();

            await ethers.provider.send("evm_setNextBlockTimestamp", [
                deadline,
            ]);

            await questManager.finalizeQuest(1);

            await expect(
                questManager.connect(player).submitProof(
                    1,
                    "ipfs://QmLateProof"
                )
            ).to.be.revertedWithCustomError(
                questManager,
                "WrongStatus"
            ).withArgs(3); // Failed
        });
    });
    
    // ---------------------------------------------------------------------
    // Успешное предоставление доказательства
    // ---------------------------------------------------------------------
    
    describe("submitProof success", function () {
        it("Should submit proof and update quest status", async function () {
            const { player, questManager } = await createTestQuest();

            const proofURI = "ipfs://QmExampleProof";

            await expect(
                questManager.connect(player).submitProof(1, proofURI)
            )
                .to.emit(questManager, "ProofSubmitted")
                .withArgs(1, proofURI);

            const quest = await questManager.getQuest(1);

            expect(quest.proofURI).to.equal(proofURI);
            expect(quest.status).to.equal(1); // ProofSubmitted
        });
    });


    // ---------------------------------------------------------------------
    // Проверка vote
    // ---------------------------------------------------------------------

    describe("vote validation", function () {
        it("Should reject vote from non-judge", async function () {
            const {
                signers,
                player,
                questManager,
            } = await createTestQuest();

            await questManager.connect(player).submitProof(
                1,
                "ipfs://QmExampleProof"
            );

            await expect(
                questManager.connect(signers[8]).vote(1, true)
            ).to.be.revertedWithCustomError(
                questManager,
                "NotJudge"
            );
        });

        it("Should reject voting for non-existent quest", async function () {
            const { player, questManager } = await deployFixture();

            const nonExistentQuestId = await questManager.nextQuestId();

            await expect(
                questManager.connect(player).vote(
                    nonExistentQuestId,
                    true
                )
            ).to.be.revertedWithCustomError(
                questManager,
                "QuestNotFound"
            );
        });

        it("Should reject vote from judge with level below 2", async function () {
            const {
                judges,
                player,
                guildRewards,
                questManager,
            } = await createTestQuest();

            await guildRewards.setLevel(judges[0].address, 1);

            await questManager.connect(player).submitProof(
                1,
                "ipfs://QmExampleProof"
            );

            await expect(
                questManager.connect(judges[0]).vote(1, true)
            ).to.be.revertedWithCustomError(
                questManager,
                "InsufficientLevel"
            );
        });

        it("Should allow vote from judge with level 2", async function () {
            const {
                judges,
                player,
                guildRewards,
                questManager,
            } = await createTestQuest();

            await guildRewards.setLevel(judges[0].address, 2);

            await questManager.connect(player).submitProof(
                1,
                "ipfs://QmExampleProof"
            );

            await expect(
                questManager.connect(judges[0]).vote(1, true)
            ).not.to.be.revert;
        });

        it("Should reject repeated vote", async function () {
            const { judges, player, questManager } =
                await createTestQuest();

            await questManager.connect(player).submitProof(
                1,
                "ipfs://QmExampleProof"
            );

            await questManager.connect(judges[0]).vote(1, true);

            await expect(
                questManager.connect(judges[0]).vote(1, false)
            ).to.be.revertedWithCustomError(
                questManager,
                "AlreadyVoted"
            );
        });

        it("Should reject vote exactly at voting deadline", async function () {
            const {
                ethers,
                judges,
                player,
                questManager,
                deadline,
            } = await createTestQuest();

            await questManager.connect(player).submitProof(
                1,
                "ipfs://QmExampleProof"
            );

            const votingDeadline =
                deadline + Number(await questManager.VOTING_PERIOD());

            await ethers.provider.send("evm_setNextBlockTimestamp", [
                votingDeadline,
            ]);

            await expect(
                questManager.connect(judges[0]).vote(1, true)
            ).to.be.revertedWithCustomError(
                questManager,
                "VotingDeadlinePassed"
            );
        });

        it("Should reject vote one second after voting deadline", async function () {
            const {
                ethers,
                judges,
                player,
                questManager,
                deadline,
            } = await createTestQuest();

            await questManager.connect(player).submitProof(
                1,
                "ipfs://QmExampleProof"
            );

            const votingDeadline =
                deadline + Number(await questManager.VOTING_PERIOD());

            await ethers.provider.send("evm_setNextBlockTimestamp", [
                votingDeadline + 1,
            ]);

            await expect(
                questManager.connect(judges[0]).vote(1, true)
            ).to.be.revertedWithCustomError(
                questManager,
                "VotingDeadlinePassed"
            );
        });

        it("Should reject the fourth vote in one UTC+8 calendar day", async function () {
            const {
                ethers,
                player,
                judges,
                gold,
                questManager,
                deadline,
            } = await deployFixture();

            const questStake = stake("100");
            const questCount = 4;

            await approveStake(
                gold,
                player,
                questManager,
                questStake * BigInt(questCount)
            );

            await fundTreasury(
                gold,
                questManager,
                stake("1000")
            );

            // Создаём четыре квеста с одинаковыми судьями.
            for (let i = 0; i < questCount; i++) {
                await questManager.createQuest(
                    `Quest ${i + 1}`,
                    questStake,
                    deadline,
                    judges.slice(0, 3).map((j: any) => j.address),
                    1
                );

                await questManager.connect(player).submitProof(
                    i + 1,
                    `ipfs://proof-${i + 1}`
                );
            }

            // Первые три голоса разрешены.
            for (let questId = 1; questId <= 3; questId++) {
                await expect(
                    questManager.connect(judges[0]).vote(questId, true)
                ).not.to.be.revert;
            }

            // Четвёртый голос в тот же календарный день запрещён.
            await expect(
                questManager.connect(judges[0]).vote(4, true)
            ).to.be.revertedWithCustomError(
                questManager,
                "DailyVoteLimitExceeded"
            );
        });

        it("Should reset daily vote limit at the next UTC+8 calendar day", async function () {
            const {
                ethers,
                player,
                judges,
                gold,
                questManager,
                deadline,
            } = await deployFixture();

            const questStake = stake("100");
            const questCount = 4;

            await approveStake(
                gold,
                player,
                questManager,
                questStake * BigInt(questCount)
            );

            await fundTreasury(
                gold,
                questManager,
                stake("1000")
            );

            for (let i = 0; i < questCount; i++) {
                await questManager.createQuest(
                    `Quest ${i + 1}`,
                    questStake,
                    deadline,
                    judges.slice(0, 3).map((j: any) => j.address),
                    1
                );

                await questManager.connect(player).submitProof(
                    i + 1,
                    `ipfs://proof-${i + 1}`
                );
            }

            // Используем три голоса в текущем дне.
            for (let questId = 1; questId <= 3; questId++) {
                await questManager.connect(judges[0]).vote(questId, true);
            }

            // Вычисляем начало следующих суток UTC+8.
            const latestBlock = await ethers.provider.getBlock("latest");
            const offset = 8 * 60 * 60;
            const day = 24 * 60 * 60;

            const nextDay =
                (Math.floor((latestBlock!.timestamp + offset) / day) + 1)
                * day - offset;

            await ethers.provider.send("evm_setNextBlockTimestamp", [nextDay]);

            // После смены дня голос снова разрешён.
            await expect(
                questManager.connect(judges[0]).vote(4, true)
            ).not.to.be.revert;
        });

        it("Should correctly report whether judge reached daily vote limit", async function () {
            const {
                player,
                judges,
                gold,
                questManager,
                deadline,
            } = await deployFixture();

            const questStake = stake("100");
            const questCount = 3;

            await approveStake(
                gold,
                player,
                questManager,
                questStake * BigInt(questCount)
            );

            await fundTreasury(
                gold,
                questManager,
                stake("1000")
            );

            for (let i = 0; i < questCount; i++) {
                await questManager.createQuest(
                    `Quest ${i + 1}`,
                    questStake,
                    deadline,
                    judges.slice(0, 3).map((j: any) => j.address),
                    1
                );

                await questManager.connect(player).submitProof(
                    i + 1,
                    `ipfs://proof-${i + 1}`
                );
            }

            // До голосования лимит не исчерпан.
            expect(
                await questManager.hasReachedDailyVoteLimit(judges[0].address)
            ).to.equal(false);

            // После двух голосов лимит ещё не исчерпан.
            await questManager.connect(judges[0]).vote(1, true);
            await questManager.connect(judges[0]).vote(2, true);

            expect(
                await questManager.hasReachedDailyVoteLimit(judges[0].address)
            ).to.equal(false);

            // После третьего голоса лимит исчерпан.
            await questManager.connect(judges[0]).vote(3, true);

            expect(
                await questManager.hasReachedDailyVoteLimit(judges[0].address)
            ).to.equal(true);

            // У другого судьи лимит не исчерпан.
            expect(
                await questManager.hasReachedDailyVoteLimit(judges[1].address)
            ).to.equal(false);
        });

        it("Should reject vote on resolved quest", async function () {
            const { judges, player, questManager } =
                await createTestQuest();

            await questManager.connect(player).submitProof(
                1,
                "ipfs://QmExampleProof"
            );

            await questManager.connect(judges[0]).vote(1, true);
            await questManager.connect(judges[1]).vote(1, true);

            await expect(
                questManager.connect(judges[2]).vote(1, false)
            ).to.be.revertedWithCustomError(
                questManager,
                "WrongStatus"
            ).withArgs(2);
        });
    });

    // ---------------------------------------------------------------------
    // Успешное голосование
    // ---------------------------------------------------------------------

    describe("vote success", function () {
        for (const judgesCount of [3, 5, 7]) {
            it(`Should resolve quest successfully with ${judgesCount} judges`, async function () {
                const {
                    player,
                    judges,
                    gold,
                    guildRewards,
                    questManager,
                } = await createTestQuest(judgesCount);

                await questManager.connect(player).submitProof(
                    1,
                    "ipfs://QmExampleProof"
                );

                const majority = Math.floor(judgesCount / 2) + 1;

                const playerBalanceBefore =
                    await gold.balanceOf(player.address);

                const contractBalanceBefore =
                    await gold.balanceOf(await questManager.getAddress());

                const playerBonus = stake("20");
                const judgeReward = stake("10");

                for (let i = 0; i < majority; i++) {
                    const tx = questManager.connect(judges[i]).vote(1, true);

                    if (i === majority - 1) {
                        await expect(tx)
                            .to.emit(questManager, "Voted")
                            .withArgs(1, judges[i].address, true)
                            .and.to.emit(questManager, "QuestResolved")
                            .withArgs(1, player.address, true);
                    } else {
                        await expect(tx)
                            .to.emit(questManager, "Voted")
                            .withArgs(1, judges[i].address, true);
                    }
                }

                const quest = await questManager.getQuest(1);

                expect(quest.status).to.equal(2); // Completed
                expect(quest.votesFor).to.equal(majority);
                expect(quest.votesAgainst).to.equal(0);

                // Проверяем вызов GuildRewards.
                expect(await guildRewards.rewardPlayerCalls()).to.equal(1);
                expect(await guildRewards.penalizePlayerCalls()).to.equal(0);

                expect(await guildRewards.lastRewardedPlayer()).to.equal(
                    player.address
                );

                expect(await guildRewards.lastRewardedQuestId()).to.equal(1);
                expect(await guildRewards.lastRewardedCategory()).to.equal(1);

                // Игрок получает ставку и бонус.
                expect(await gold.balanceOf(player.address)).to.equal(
                    playerBalanceBefore + stake("100") + playerBonus
                );

                // Голосовавшие за получают награду.
                for (let i = 0; i < judgesCount; i++) {
                    const expectedBalance =
                        i < majority ? judgeReward : 0n;

                    expect(
                        await gold.balanceOf(judges[i].address)
                    ).to.equal(expectedBalance);
                }

                // Проверяем финансовые обязательства.
                expect(await questManager.activeStakes()).to.equal(0);
                expect(await questManager.reservedRewards()).to.equal(0);
                expect(
                    await questManager.questReservedRewards(1)
                ).to.equal(0);

                expect(await gold.balanceOf(await questManager.getAddress()))
                    .to.equal(
                        contractBalanceBefore
                        - stake("100")
                        - playerBonus
                        - judgeReward * BigInt(majority)
                    );
            });
        }
    });

    // ---------------------------------------------------------------------
    // Неуспешное голосование
    // ---------------------------------------------------------------------

    describe("vote failure", function () {
        for (const judgesCount of [3, 5, 7]) {
            it(`Should fail quest with ${judgesCount} judges`, async function () {
                const {
                    player,
                    judges,
                    gold,
                    guildRewards,
                    questManager,
                } = await createTestQuest(judgesCount);

                await questManager.connect(player).submitProof(
                    1,
                    "ipfs://QmExampleProof"
                );

                const majority = Math.floor(judgesCount / 2) + 1;

                const playerBalanceBefore =
                    await gold.balanceOf(player.address);

                const contractBalanceBefore =
                    await gold.balanceOf(await questManager.getAddress());

                const judgeReward = stake("10");

                for (let i = 0; i < majority; i++) {
                    const tx = questManager.connect(judges[i]).vote(1, false);

                    if (i === majority - 1) {
                        await expect(tx)
                            .to.emit(questManager, "Voted")
                            .withArgs(1, judges[i].address, false)
                            .and.to.emit(questManager, "QuestResolved")
                            .withArgs(1, player.address, false);
                    } else {
                        await expect(tx)
                            .to.emit(questManager, "Voted")
                            .withArgs(1, judges[i].address, false);
                    }
                }

                const quest = await questManager.getQuest(1);

                expect(quest.status).to.equal(3); // Failed
                expect(quest.votesFor).to.equal(0);
                expect(quest.votesAgainst).to.equal(majority);

                // Проверяем вызов GuildRewards.
                expect(await guildRewards.rewardPlayerCalls()).to.equal(0);
                expect(await guildRewards.penalizePlayerCalls()).to.equal(1);

                expect(await guildRewards.lastPenalizedPlayer()).to.equal(
                    player.address
                );

                // Игрок теряет ставку.
                expect(await gold.balanceOf(player.address)).to.equal(
                    playerBalanceBefore
                );

                // Голосовавшие против получают награду.
                for (let i = 0; i < judgesCount; i++) {
                    const expectedBalance =
                        i < majority ? judgeReward : 0n;

                    expect(
                        await gold.balanceOf(judges[i].address)
                    ).to.equal(expectedBalance);
                }

                // Ставка остаётся в контракте, резервы освобождаются.
                expect(await questManager.activeStakes()).to.equal(0);
                expect(await questManager.reservedRewards()).to.equal(0);
                expect(
                    await questManager.questReservedRewards(1)
                ).to.equal(0);

                expect(await gold.balanceOf(await questManager.getAddress()))
                    .to.equal(
                        contractBalanceBefore
                        - judgeReward * BigInt(majority)
                    );
            });
        }
    });

    // ---------------------------------------------------------------------
    // Закрытие квеста
    // ---------------------------------------------------------------------

    describe("finalizeQuest validation", function() {
        it("Should reject finalizeQuest of non-existent quest", async function () {
            const { questManager } = await deployFixture();

            const nonExistentQuestId = await questManager.nextQuestId();

            await expect(
                questManager.finalizeQuest(nonExistentQuestId)
            ).to.be.revertedWithCustomError(
                questManager,
                "QuestNotFound"
            );
        });

        it("Should reject finalizeQuest of active quest before proof submission deadline", async function () {
            const { questManager } = await createTestQuest();

            await expect(
                questManager.finalizeQuest(1)
            ).to.be.revertedWithCustomError(
                questManager,
                "ProofDeadlineNotPassed"
            );
        });

        it("Should reject finalizeQuest before voting deadline when there is no majority", async function () {
            const { player, questManager, judges } =
                await createTestQuest();

            await questManager.connect(player).submitProof(
                1,
                "ipfs://QmExampleProof"
            );

            await questManager.connect(judges[0]).vote(1, true);

            await expect(
                questManager.finalizeQuest(1)
            ).to.be.revertedWithCustomError(
                questManager,
                "VotingDeadlineNotPassed"
            );
        });

        it("Should reject repeated finalizeQuest", async function () {
            const { ethers, questManager, deadline } =
                await createTestQuest();

            await ethers.provider.send("evm_setNextBlockTimestamp", [
                deadline,
            ]);

            await questManager.finalizeQuest(1);

            await expect(
                questManager.finalizeQuest(1)
            ).to.be.revertedWithCustomError(
                questManager,
                "WrongStatus"
            ).withArgs(3); // Failed
        });
    });

    describe("finalizeQuest timeout", function () {
        it("Should expire quest when voting period ends without majority", async function () {
            const {
                ethers,
                player,
                judges,
                gold,
                guildRewards,
                questManager,
                deadline,
            } = await createTestQuest();

            await questManager.connect(player).submitProof(
                1,
                "ipfs://QmExampleProof"
            );

            const playerBalanceBefore =
                await gold.balanceOf(player.address);

            const contractBalanceBefore =
                await gold.balanceOf(await questManager.getAddress());

            const votingDeadline =
                deadline + Number(await questManager.VOTING_PERIOD());

            await ethers.provider.send("evm_setNextBlockTimestamp", [
                votingDeadline,
            ]);
            await ethers.provider.send("evm_mine", []);

            const questBeforeFinalize = await questManager.getQuest(1);

            await expect(
                questManager.finalizeQuest(1)
            )
                .to.emit(questManager, "QuestExpired")
                .withArgs(1, questBeforeFinalize.stake, judges.map(
                    (judge: any) => judge.address
                ));

            const quest = await questManager.getQuest(1);

            expect(quest.status).to.equal(4); // Expired

            // Игрок теряет ставку.
            expect(await gold.balanceOf(player.address)).to.equal(
                playerBalanceBefore + quest.stake
            );

            // Судьи не получают награды.
            for (const judge of judges) {
                expect(await gold.balanceOf(judge.address)).to.equal(0);
            }

            // Ставка возвращена игроку.
            expect(await gold.balanceOf(await questManager.getAddress()))
                .to.equal(contractBalanceBefore - quest.stake);

            // Резервы освобождены.
            expect(await questManager.activeStakes()).to.equal(0);
            expect(await questManager.reservedRewards()).to.equal(0);
            expect(await questManager.questReservedRewards(1)).to.equal(0);

            // Игрок не получает штраф и награду.
            expect(await guildRewards.penalizePlayerCalls()).to.equal(0);
            expect(await guildRewards.rewardPlayerCalls()).to.equal(0);

            // Все три судьи промолчали и получили штраф.
            expect(await guildRewards.penalizeJudgeCalls()).to.equal(3);

            for (const judge of judges) {
                expect(
                    await guildRewards.judgePenalizeCalls(judge.address)
                ).to.equal(1);
            }
        });

        it("Should penalize only judges who did not vote before expiration", async function () {
            const {
                ethers,
                player,
                judges,
                gold,
                guildRewards,
                questManager,
                deadline,
            } = await createTestQuest();

            await questManager.connect(player).submitProof(
                1,
                "ipfs://QmExampleProof"
            );

            // Один голос за, один против.
            await questManager.connect(judges[0]).vote(1, true);
            await questManager.connect(judges[1]).vote(1, false);

            const votingDeadline =
                deadline + Number(await questManager.VOTING_PERIOD());

            await ethers.provider.send("evm_setNextBlockTimestamp", [
                votingDeadline,
            ]);
            await ethers.provider.send("evm_mine", []);

            const questBeforeFinalize = await questManager.getQuest(1);

            await expect(questManager.finalizeQuest(1))
                .to.emit(questManager, "QuestExpired")
                .withArgs(1, questBeforeFinalize.stake, [judges[2].address]);

            const quest = await questManager.getQuest(1);

            expect(quest.status).to.equal(4); // Expired
            expect(quest.votesFor).to.equal(1);
            expect(quest.votesAgainst).to.equal(1);

            // Штраф только судье, который не проголосовал.
            expect(await guildRewards.penalizeJudgeCalls()).to.equal(1);

            expect(
                await guildRewards.judgePenalizeCalls(judges[0].address)
            ).to.equal(0);

            expect(
                await guildRewards.judgePenalizeCalls(judges[1].address)
            ).to.equal(0);

            expect(
                await guildRewards.judgePenalizeCalls(judges[2].address)
            ).to.equal(1);

            // Игрок не получает штраф и награду.
            expect(await guildRewards.penalizePlayerCalls()).to.equal(0);
            expect(await guildRewards.rewardPlayerCalls()).to.equal(0);

            // Судьи не получают выплат.
            for (const judge of judges) {
                expect(await gold.balanceOf(judge.address)).to.equal(0);
            }
        });

        it("Should reject repeated finalizeQuest after expiration", async function () {
            const {
                ethers,
                player,
                questManager,
                deadline,
            } = await createTestQuest();

            await questManager.connect(player).submitProof(
                1,
                "ipfs://QmExampleProof"
            );

            const votingDeadline =
                deadline + Number(await questManager.VOTING_PERIOD());

            await ethers.provider.send("evm_setNextBlockTimestamp", [
                votingDeadline,
            ]);
            await ethers.provider.send("evm_mine", []);

            await questManager.finalizeQuest(1);

            await expect(
                questManager.finalizeQuest(1)
            ).to.be.revertedWithCustomError(
                questManager,
                "WrongStatus"
            ).withArgs(4); // Expired
        });

        it("Should reject vote on expired quest", async function () {
            const {
                ethers,
                judges,
                player,
                questManager,
                deadline,
            } = await createTestQuest();

            await questManager.connect(player).submitProof(
                1,
                "ipfs://QmExampleProof"
            );

            const votingDeadline =
                deadline + Number(await questManager.VOTING_PERIOD());

            await ethers.provider.send("evm_setNextBlockTimestamp", [
                votingDeadline,
            ]);
            await ethers.provider.send("evm_mine", []);

            await questManager.finalizeQuest(1);

            await expect(
                questManager.connect(judges[0]).vote(1, true)
            ).to.be.revertedWithCustomError(
                questManager,
                "WrongStatus"
            ).withArgs(4); // Expired
        });

        it("Should fail quest when proof was not submitted before deadline", async function () {
            const {
                ethers,
                player,
                judges,
                gold,
                guildRewards,
                questManager,
                deadline,
            } = await createTestQuest();

            const playerBalanceBefore =
                await gold.balanceOf(player.address);

            const contractBalanceBefore =
                await gold.balanceOf(await questManager.getAddress());

            await ethers.provider.send("evm_setNextBlockTimestamp", [
                deadline,
            ]);
            await ethers.provider.send("evm_mine", []);

            await expect(
                questManager.finalizeQuest(1)
            )
                .to.emit(questManager, "QuestResolved")
                .withArgs(1, player.address, false);

            const quest = await questManager.getQuest(1);

            expect(quest.status).to.equal(3); // Failed

            // Игрок теряет ставку.
            expect(await gold.balanceOf(player.address)).to.equal(
                playerBalanceBefore
            );

            // Судьи не получают награды.
            for (const judge of judges) {
                expect(await gold.balanceOf(judge.address)).to.equal(0);
            }

            // Ставка остаётся в контракте.
            expect(await gold.balanceOf(await questManager.getAddress()))
                .to.equal(contractBalanceBefore);

            // Резервы освобождены.
            expect(await questManager.activeStakes()).to.equal(0);
            expect(await questManager.reservedRewards()).to.equal(0);
            expect(await questManager.questReservedRewards(1)).to.equal(0);

            // Игрок получает штраф, но не награду.
            expect(await guildRewards.penalizePlayerCalls()).to.equal(1);
            expect(await guildRewards.rewardPlayerCalls()).to.equal(0);
        });
    });

    // ---------------------------------------------------------------------
    // Защита от повторного входа
    // ---------------------------------------------------------------------

    describe("Reentrancy protection", function () {
        it("Should reject reentrant vote and finalizeQuest calls from GuildRewards", async function () {
            const { ethers } = await network.create();

            const signers = await ethers.getSigners();
            const player = signers[0];
            const judges = signers.slice(1, 4);

            const gold = await ethers.deployContract("MockGoldToken");

            const guildRewards = await ethers.deployContract(
                "ReentrantMockGuildRewards"
            );

            const questManager = await ethers.deployContract("QuestManager", [
                await gold.getAddress(),
                await guildRewards.getAddress(),
            ]);

            const questStake = stake("100");

            await gold.mint(player.address, stake("100000"));

            const latestBlock = await ethers.provider.getBlock("latest");
            const deadline = latestBlock!.timestamp + 3600;

            await gold.mint(
                await questManager.getAddress(),
                stake("1000")
            );

            await gold.connect(player).approve(
                await questManager.getAddress(),
                questStake
            );

            await questManager.createQuest(
                "Reentrancy test",
                questStake,
                deadline,
                judges.map((judge: any) => judge.address),
                1
            );

            await questManager.connect(player).submitProof(
                1,
                "ipfs://QmReentrancyTest"
            );

            await guildRewards.configureAttack(
                await questManager.getAddress(),
                1
            );

            // Два голоса "за" закрывают квест успешно.
            await questManager.connect(judges[0]).vote(1, true);
            await questManager.connect(judges[1]).vote(1, true);

            const reentrancyError = ethers.id(
                "ReentrancyGuardReentrantCall()"
            ).slice(0, 10);

            expect(await guildRewards.rewardPlayerCalls()).to.equal(1);

            expect(await guildRewards.voteCallSucceeded()).to.equal(false);
            expect(await guildRewards.finalizeCallSucceeded()).to.equal(false);

            expect(await guildRewards.voteError()).to.equal(reentrancyError);
            expect(await guildRewards.finalizeError()).to.equal(reentrancyError);
        });
    });

    // ---------------------------------------------------------------------
    // Геттеры
    // ---------------------------------------------------------------------

    describe("Getters", function () {
        it("Should reject non-existent quest", async function () {
            const { questManager } = await deployFixture();

            await expect(
                questManager.getQuest(0)
            ).to.be.revertedWithCustomError(
                questManager,
                "QuestNotFound"
            );

            await expect(
                questManager.getQuest(1)
            ).to.be.revertedWithCustomError(
                questManager,
                "QuestNotFound"
            );
        });

        it("Should return empty lists for unknown player and judge", async function () {
            const { signers, questManager } = await deployFixture();

            expect(
                await questManager.getQuestsByPlayer(signers[8].address)
            ).to.deep.equal([]);

            expect(
                await questManager.getQuestsByJudge(signers[9].address)
            ).to.deep.equal([]);
        });

        it("Should return zero when balance is less than liabilities", async function () {
            const { gold, questManager } = await createTestQuest();

            const questManagerAddress = await questManager.getAddress();

            const contractBalance = await gold.balanceOf(questManagerAddress);

            await gold.burn(questManagerAddress, contractBalance);

            expect(await questManager.freeTreasury()).to.equal(0);
        });
    });
});
