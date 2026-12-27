// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { SafeERC20 } from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import { AccessControl } from "@openzeppelin/contracts/access/AccessControl.sol";
import { Pausable } from "@openzeppelin/contracts/utils/Pausable.sol";
import { ReentrancyGuard } from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title PlayChain game economy
/// @notice Single contract for payments, purchases, rewards, upgrades and boosts.
/// @dev Config is stored in mappings so no proxy or per-feature contracts are needed.
contract GameEconomy is AccessControl, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    bytes32 public constant GAME_ROLE = keccak256("GAME_ROLE");
    bytes32 public constant CONFIG_ROLE = keccak256("CONFIG_ROLE");

    IERC20 public immutable token;

    mapping(uint256 id => uint256 price) public packagePrices;
    mapping(uint256 id => uint256 price) public upgradePrices;
    mapping(uint256 id => uint256 price) public boostPrices;
    mapping(uint256 id => uint256 duration) public boostDurations;
    mapping(uint256 id => uint256 amount) public rewardAmounts;

    mapping(address player => uint256 level) public upgradeLevel;
    mapping(address player => uint256 until) public boostUntil;
    mapping(address player => uint256 nonce) public lastNonce;

    event Payment(address indexed player, uint256 amount);
    event Purchase(address indexed player, uint256 indexed packageId, uint256 price);
    event Reward(address indexed player, uint256 indexed rewardId, uint256 amount);
    event UpgradePurchased(address indexed player, uint256 indexed upgradeId, uint256 level);
    event BoostActivated(address indexed player, uint256 indexed boostId, uint256 until);
    event ConfigUpdated(string indexed key, uint256 indexed id, uint256 value);
    event NonceConsumed(address indexed player, uint256 nonce);

    error NotConfigured();
    error ZeroAmount();
    error ZeroAddress();
    error InvalidNonce();

    constructor(address tokenAddress, address admin) {
        if (tokenAddress == address(0) || admin == address(0)) revert ZeroAddress();
        token = IERC20(tokenAddress);
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(GAME_ROLE, admin);
        _grantRole(CONFIG_ROLE, admin);
    }

    // ----- Gameplay operations -----

    function pay(uint256 amount, uint256 nonce) external whenNotPaused nonReentrant {
        if (amount == 0) revert ZeroAmount();
        _consumeNonce(_msgSender(), nonce);
        token.safeTransferFrom(_msgSender(), address(this), amount);
        emit Payment(_msgSender(), amount);
    }

    function purchase(uint256 packageId, uint256 nonce) external whenNotPaused nonReentrant {
        uint256 price = packagePrices[packageId];
        if (price == 0) revert NotConfigured();
        _consumeNonce(_msgSender(), nonce);
        token.safeTransferFrom(_msgSender(), address(this), price);
        emit Purchase(_msgSender(), packageId, price);
    }

    function reward(address player, uint256 rewardId, uint256 nonce)
        external
        onlyRole(GAME_ROLE)
        whenNotPaused
        nonReentrant
    {
        uint256 amount = rewardAmounts[rewardId];
        if (amount == 0) revert NotConfigured();
        _consumeNonce(player, nonce);
        token.safeTransfer(player, amount);
        emit Reward(player, rewardId, amount);
    }

    function buyUpgrade(uint256 upgradeId, uint256 nonce) external whenNotPaused nonReentrant {
        uint256 price = upgradePrices[upgradeId];
        if (price == 0) revert NotConfigured();
        _consumeNonce(_msgSender(), nonce);
        token.safeTransferFrom(_msgSender(), address(this), price);
        upgradeLevel[_msgSender()] += 1;
        emit UpgradePurchased(_msgSender(), upgradeId, upgradeLevel[_msgSender()]);
    }

    function activateBoost(uint256 boostId, uint256 nonce)
        external
        whenNotPaused
        nonReentrant
    {
        uint256 cost = boostPrices[boostId];
        uint256 duration = boostDurations[boostId];
        if (cost == 0 || duration == 0) revert NotConfigured();
        _consumeNonce(_msgSender(), nonce);
        token.safeTransferFrom(_msgSender(), address(this), cost);
        boostUntil[_msgSender()] = block.timestamp + duration;
        emit BoostActivated(_msgSender(), boostId, boostUntil[_msgSender()]);
    }

    // ----- Administrative configuration -----

    function setPackagePrice(uint256 id, uint256 price) external onlyRole(CONFIG_ROLE) {
        packagePrices[id] = price;
        emit ConfigUpdated("package", id, price);
    }

    function setUpgradePrice(uint256 id, uint256 price) external onlyRole(CONFIG_ROLE) {
        upgradePrices[id] = price;
        emit ConfigUpdated("upgrade", id, price);
    }

    function setBoostPrice(uint256 id, uint256 price) external onlyRole(CONFIG_ROLE) {
        boostPrices[id] = price;
        emit ConfigUpdated("boost", id, price);
    }

    function setBoostDuration(uint256 id, uint256 duration) external onlyRole(CONFIG_ROLE) {
        if (duration == 0) revert ZeroAmount();
        boostDurations[id] = duration;
        emit ConfigUpdated("boostDuration", id, duration);
    }

    function setRewardAmount(uint256 id, uint256 amount) external onlyRole(CONFIG_ROLE) {
        rewardAmounts[id] = amount;
        emit ConfigUpdated("reward", id, amount);
    }

    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }

    function _consumeNonce(address player, uint256 nonce) internal {
        if (player == address(0)) revert ZeroAddress();
        if (nonce == 0 || nonce <= lastNonce[player]) revert InvalidNonce();
        lastNonce[player] = nonce;
        emit NonceConsumed(player, nonce);
    }
}
