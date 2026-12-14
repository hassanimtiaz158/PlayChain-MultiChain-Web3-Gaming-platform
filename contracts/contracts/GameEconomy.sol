// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { SafeERC20 } from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import { AccessControl } from "@openzeppelin/contracts/access/AccessControl.sol";
import { Pausable } from "@openzeppelin/contracts/utils/Pausable.sol";
import { ReentrancyGuard } from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title PlayChain on-chain economy for payments, rewards, upgrades and boosts
contract GameEconomy is AccessControl, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    bytes32 public constant GAME_ROLE = keccak256("GAME_ROLE");

    IERC20 public immutable token;

    mapping(address player => uint256 level) public upgradeLevel;
    mapping(address player => uint256 until) public boostUntil;

    event Payment(address indexed player, uint256 amount);
    event Reward(address indexed player, uint256 amount);
    event UpgradePurchased(address indexed player, uint256 level);
    event BoostActivated(address indexed player, uint256 until);

    constructor(address tokenAddress, address admin) {
        token = IERC20(tokenAddress);
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(GAME_ROLE, admin);
    }

    function pay(uint256 amount) external whenNotPaused nonReentrant {
        token.safeTransferFrom(_msgSender(), address(this), amount);
        emit Payment(_msgSender(), amount);
    }

    function reward(address player, uint256 amount) external onlyRole(GAME_ROLE) whenNotPaused nonReentrant {
        token.safeTransfer(player, amount);
        emit Reward(player, amount);
    }

    function buyUpgrade(uint256 price) external whenNotPaused nonReentrant {
        token.safeTransferFrom(_msgSender(), address(this), price);
        upgradeLevel[_msgSender()] += 1;
        emit UpgradePurchased(_msgSender(), upgradeLevel[_msgSender()]);
    }

    function activateBoost(uint256 cost, uint256 duration) external whenNotPaused nonReentrant {
        token.safeTransferFrom(_msgSender(), address(this), cost);
        boostUntil[_msgSender()] = block.timestamp + duration;
        emit BoostActivated(_msgSender(), boostUntil[_msgSender()]);
    }

    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }
}
