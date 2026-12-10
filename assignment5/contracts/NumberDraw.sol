// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// @notice Single-operator number matching exercise for private test networks.
contract NumberDraw {
    uint256 public constant BET_LIMIT = 100;
    uint256 public immutable minimumBet;
    address public immutable operator;
    uint256 public currentRound;
    uint256 public carryWei;

    struct Round {
        bytes32 commitment;
        uint256 count;
        uint256 pool;
        uint256 prize;
        uint8 winner;
    }

    mapping(uint256 => Round) public rounds;
    mapping(uint256 => mapping(address => uint8)) public choices;
    mapping(uint256 => mapping(uint8 => uint256)) public numberCounts;
    mapping(uint256 => mapping(address => bool)) public claimed;

    event RoundOpened(uint256 indexed round, bytes32 commitment, uint256 carryWei);
    event BetPlaced(uint256 indexed round, address indexed player, uint8 number, uint256 amount);
    event RoundSettled(uint256 indexed round, uint8 winner, uint256 winners, uint256 pot, uint256 prize, uint256 carryWei);
    event PrizeClaimed(uint256 indexed round, address indexed player, uint256 amount);

    constructor(uint256 minimum) {
        require(minimum > 0, "Zero minimum");
        minimumBet = minimum;
        operator = msg.sender;
    }

    function commitmentFor(uint256 round, bytes32 drawSeed) public view returns (bytes32) {
        return keccak256(abi.encode(block.chainid, address(this), round, drawSeed));
    }

    function openRound(bytes32 commitment) external {
        require(msg.sender == operator, "Operator only");
        require(currentRound == 0 || rounds[currentRound].winner != 0, "Round still active");
        require(commitment != bytes32(0), "Empty commitment");
        uint256 round = ++currentRound;
        uint256 carry = carryWei;
        carryWei = 0;
        rounds[round] = Round(commitment, 0, carry, 0, 0);
        emit RoundOpened(round, commitment, carry);
    }

    function bet(uint256 roundId, uint8 number) external payable {
        require(roundId != 0 && roundId == currentRound, "Wrong round");
        Round storage round = rounds[roundId];
        require(round.count < BET_LIMIT, "Betting closed");
        require(number >= 1 && number <= 10, "Choose 1 to 10");
        require(msg.value >= minimumBet, "Below minimum");
        require(choices[roundId][msg.sender] == 0, "Already entered");
        choices[roundId][msg.sender] = number;
        ++numberCounts[roundId][number];
        ++round.count;
        round.pool += msg.value;
        emit BetPlaced(roundId, msg.sender, number, msg.value);
    }

    function reveal(uint256 roundId, bytes32 drawSeed) external {
        require(msg.sender == operator, "Operator only");
        require(roundId != 0 && roundId == currentRound, "Wrong round");
        Round storage round = rounds[roundId];
        require(round.count == BET_LIMIT && round.winner == 0, "Round cannot settle");
        bytes32 digest = commitmentFor(roundId, drawSeed);
        require(digest == round.commitment, "Wrong seed");
        // Domain separation keeps the public commitment from disclosing the result.
        uint8 winner = uint8(uint256(keccak256(abi.encode(digest, drawSeed))) % 10 + 1);
        uint256 winners = numberCounts[roundId][winner];
        uint256 prize = winners == 0 ? 0 : round.pool / winners;
        round.winner = winner;
        round.prize = prize;
        carryWei = round.pool - prize * winners;
        emit RoundSettled(roundId, winner, winners, round.pool, prize, carryWei);
    }

    function claim(uint256 roundId) external {
        Round storage round = rounds[roundId];
        require(round.winner != 0 && choices[roundId][msg.sender] == round.winner, "No prize");
        require(!claimed[roundId][msg.sender] && round.prize != 0, "Prize unavailable");
        claimed[roundId][msg.sender] = true;
        (bool success,) = payable(msg.sender).call{value: round.prize}("");
        require(success, "Prize transfer failed");
        emit PrizeClaimed(roundId, msg.sender, round.prize);
    }
}
