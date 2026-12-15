// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { SafeERC20 } from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import { AccessControl } from "@openzeppelin/contracts/access/AccessControl.sol";

/// @dev Test-only simulation of an OFT Adapter lockbox. Not a bridge implementation.
contract MockBridgeLockbox is AccessControl {
    using SafeERC20 for IERC20;

    bytes32 public constant RELEASE_ROLE = keccak256("RELEASE_ROLE");

    IERC20 public immutable token;
    mapping(address user => uint256 amount) public locked;

    event Locked(address indexed user, uint256 amount);
    event Released(address indexed user, uint256 amount);

    error ZeroAmount();
    error InsufficientLocked();

    constructor(address tokenAddress, address admin) {
        token = IERC20(tokenAddress);
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(RELEASE_ROLE, admin);
    }

    function lock(uint256 amount) external {
        if (amount == 0) revert ZeroAmount();
        token.safeTransferFrom(_msgSender(), address(this), amount);
        locked[_msgSender()] += amount;
        emit Locked(_msgSender(), amount);
    }

    function release(address user, uint256 amount) external onlyRole(RELEASE_ROLE) {
        if (amount == 0) revert ZeroAmount();
        if (locked[user] < amount) revert InsufficientLocked();
        locked[user] -= amount;
        token.safeTransfer(user, amount);
        emit Released(user, amount);
    }
}
