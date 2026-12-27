// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import { AccessControl } from "@openzeppelin/contracts/access/AccessControl.sol";
import { Pausable } from "@openzeppelin/contracts/utils/Pausable.sol";
import { ReentrancyGuard } from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import { PlayChainToken } from "./PlayChainToken.sol";

/// @title Destination-chain token adapter (Ethereum / BSC)
/// @notice Receives verified bridge messages, mints wrapped WHITE, and burns on return.
contract DestinationTokenAdapter is AccessControl, Pausable, ReentrancyGuard {
    bytes32 public constant MESSAGE_ROLE = keccak256("MESSAGE_ROLE");

    PlayChainToken public immutable token;
    uint32 public immutable localEid;

    mapping(bytes32 messageId => bool processed) public processedMessages;
    mapping(address user => uint256 nonce) public lastNonce;

    event TokenMinted(
        address indexed to,
        uint32 indexed sourceEid,
        uint256 amount,
        bytes32 indexed messageId
    );
    event ReturnBurned(
        address indexed from,
        uint32 indexed destinationEid,
        uint256 amount,
        uint256 nonce,
        bytes32 messageId
    );

    error ZeroAddress();
    error ZeroAmount();
    error InvalidEid();
    error InvalidSourceEid();
    error InvalidDestinationEid();
    error MessageAlreadyProcessed();
    error InvalidNonce();
    error InvalidMessage();

    constructor(address tokenAddress, uint32 eid, address admin) {
        if (tokenAddress == address(0) || admin == address(0)) revert ZeroAddress();
        if (eid == 0) revert InvalidEid();
        token = PlayChainToken(tokenAddress);
        localEid = eid;
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(MESSAGE_ROLE, admin);
    }

    /// @notice Mint destination tokens after a verified inbound message.
    function credit(address to, uint32 sourceEid, uint256 amount, bytes32 messageId)
        external
        onlyRole(MESSAGE_ROLE)
        whenNotPaused
        nonReentrant
    {
        if (to == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();
        if (sourceEid == 0 || sourceEid == localEid) revert InvalidSourceEid();
        if (messageId == bytes32(0)) revert InvalidMessage();
        if (processedMessages[messageId]) revert MessageAlreadyProcessed();

        processedMessages[messageId] = true;
        token.mint(to, amount);
        emit TokenMinted(to, sourceEid, amount, messageId);
    }

    /// @notice Burn destination tokens and emit a return message.
    /// @dev Requires the user to approve this adapter to spend tokens.
    function debit(uint256 amount, uint32 destinationEid, uint256 nonce)
        external
        whenNotPaused
        nonReentrant
    {
        if (amount == 0) revert ZeroAmount();
        if (destinationEid == 0 || destinationEid == localEid) revert InvalidDestinationEid();
        if (nonce == 0 || nonce <= lastNonce[_msgSender()]) revert InvalidNonce();

        lastNonce[_msgSender()] = nonce;
        token.burnFrom(_msgSender(), amount);

        bytes32 messageId = keccak256(
            abi.encode(block.chainid, address(this), _msgSender(), nonce, destinationEid, amount)
        );
        emit ReturnBurned(_msgSender(), destinationEid, amount, nonce, messageId);
    }

    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }
}
