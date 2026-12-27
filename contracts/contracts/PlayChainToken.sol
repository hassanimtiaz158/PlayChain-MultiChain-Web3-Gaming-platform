// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import { ERC20 } from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import { AccessControl } from "@openzeppelin/contracts/access/AccessControl.sol";
import { Pausable } from "@openzeppelin/contracts/utils/Pausable.sol";

/// @title PlayChain bridged WHITE token representation
/// @notice Supply on destination chains is controlled by the bridge adapter role.
contract PlayChainToken is ERC20, AccessControl, Pausable {
    bytes32 public constant BRIDGE_ROLE = keccak256("BRIDGE_ROLE");

    event BridgeMint(address indexed to, uint256 amount);
    event BridgeBurn(address indexed from, uint256 amount);

    error ZeroAddress();

    constructor(address admin) ERC20("WHITE", "$WHITE") {
        if (admin == address(0)) revert ZeroAddress();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
    }

    function mint(address to, uint256 amount) external onlyRole(BRIDGE_ROLE) whenNotPaused {
        _mint(to, amount);
        emit BridgeMint(to, amount);
    }

    function burnFrom(address account, uint256 amount) external onlyRole(BRIDGE_ROLE) whenNotPaused {
        _spendAllowance(account, _msgSender(), amount);
        _burn(account, amount);
        emit BridgeBurn(account, amount);
    }

    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }

    function _update(address from, address to, uint256 value) internal override whenNotPaused {
        super._update(from, to, value);
    }
}
