// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import { SafeERC20 } from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import { AccessControl } from "@openzeppelin/contracts/access/AccessControl.sol";
import { Pausable } from "@openzeppelin/contracts/utils/Pausable.sol";
import { ReentrancyGuard } from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title GateLayer original-token adapter
/// @notice Locks the original GateLayer WHITE token and emits cross-chain messages.
/// @dev Production messaging must be wired to the selected LayerZero Endpoint; this
///      contract exposes the adapter accounting and authorization boundary.
contract GateLayerTokenAdapter is AccessControl, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    bytes32 public constant RELEASE_ROLE = keccak256("RELEASE_ROLE");
    bytes32 public constant MESSAGE_ROLE = keccak256("MESSAGE_ROLE");

    enum TransferStatus {
        LOCKED,
        RELEASED
    }

    struct OutgoingTransfer {
        address user;
        uint32 destinationEid;
        uint256 amount;
        uint256 timestamp;
        bytes32 messageId;
        TransferStatus status;
    }

    IERC20 public immutable token;

    mapping(address user => uint256 nonce) public lastNonce;
    mapping(address user => mapping(uint256 nonce => OutgoingTransfer transfer)) public outgoing;
    mapping(bytes32 messageId => bool processed) public processedMessages;

    event DepositLocked(
        address indexed user,
        uint256 indexed nonce,
        uint32 indexed destinationEid,
        uint256 amount,
        bytes32 messageId
    );
    event ReleaseCompleted(
        address indexed user,
        uint256 indexed nonce,
        uint256 amount,
        bytes32 messageId
    );

    error ZeroAddress();
    error ZeroAmount();
    error InvalidNonce();
    error InvalidDestinationEid();
    error UnknownTransfer();
    error AlreadyReleased();
    error MessageAlreadyProcessed();
    error InvalidMessage();
    error ReleaseUserMismatch();

    constructor(address tokenAddress, address admin) {
        if (tokenAddress == address(0) || admin == address(0)) revert ZeroAddress();
        token = IERC20(tokenAddress);
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(RELEASE_ROLE, admin);
        _grantRole(MESSAGE_ROLE, admin);
    }

    /// @notice Accept an approved deposit, lock tokens, and emit a cross-chain message.
    function depositAndLock(uint256 amount, uint32 destinationEid, uint256 nonce)
        external
        whenNotPaused
        nonReentrant
    {
        if (amount == 0) revert ZeroAmount();
        if (destinationEid == 0) revert InvalidDestinationEid();
        if (nonce == 0 || nonce <= lastNonce[_msgSender()]) revert InvalidNonce();

        lastNonce[_msgSender()] = nonce;
        token.safeTransferFrom(_msgSender(), address(this), amount);

        bytes32 messageId = keccak256(
            abi.encode(block.chainid, address(this), _msgSender(), nonce, destinationEid, amount)
        );
        outgoing[_msgSender()][nonce] = OutgoingTransfer({
            user: _msgSender(),
            destinationEid: destinationEid,
            amount: amount,
            timestamp: block.timestamp,
            messageId: messageId,
            status: TransferStatus.LOCKED
        });

        emit DepositLocked(_msgSender(), nonce, destinationEid, amount, messageId);
    }

    /// @notice Release original tokens after a verified return message.
    function release(address user, uint256 nonce, bytes32 messageId)
        external
        onlyRole(RELEASE_ROLE)
        whenNotPaused
        nonReentrant
    {
        if (user == address(0)) revert ZeroAddress();
        OutgoingTransfer storage transfer = outgoing[user][nonce];
        if (transfer.user == address(0)) revert UnknownTransfer();
        if (transfer.user != user) revert ReleaseUserMismatch();
        if (transfer.status == TransferStatus.RELEASED) revert AlreadyReleased();
        if (processedMessages[messageId]) revert MessageAlreadyProcessed();
        if (messageId == bytes32(0) || transfer.messageId != messageId) revert InvalidMessage();

        processedMessages[messageId] = true;
        transfer.status = TransferStatus.RELEASED;
        token.safeTransfer(user, transfer.amount);

        emit ReleaseCompleted(user, nonce, transfer.amount, messageId);
    }

    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }

    function lockedBalance() external view returns (uint256) {
        return token.balanceOf(address(this));
    }
}
