// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title DynamicLabWhitelist
 * @notice Registre on-chain anti-spoofing et anti-address poisoning pour l'écosystème DynamicLab (Base Mainnet).
 * @dev Permet de vérifier programmatiquement (front-end, agents M2M, Safe) qu'une adresse cible est légitime.
 */
contract DynamicLabWhitelist {
    address public owner;

    struct Entry {
        bool isWhitelisted;
        string label;      // Ex: "Safe Treasury", "FactoryV3", "ERC8004", "Node:dynamiclab"
        uint64 updatedAt;
    }

    mapping(address => Entry) private _entries;
    address[] private _allAddresses;
    mapping(address => bool) private _known;

    event AddressWhitelisted(address indexed account, string label);
    event AddressRemoved(address indexed account);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    error NotOwner();
    error ZeroAddress();
    error ArrayLengthMismatch();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor(address initialOwner) {
        if (initialOwner == address(0)) revert ZeroAddress();
        owner = initialOwner;
        emit OwnershipTransferred(address(0), initialOwner);
    }

    /**
     * @notice Ajoute ou met à jour une adresse dans la liste blanche.
     */
    function addAddress(address account, string calldata label) external onlyOwner {
        _setAddress(account, label);
    }

    /**
     * @notice Ajoute plusieurs adresses et leurs étiquettes en une seule transaction.
     */
    function addBatch(address[] calldata accounts, string[] calldata labels) external onlyOwner {
        uint256 len = accounts.length;
        if (len != labels.length) revert ArrayLengthMismatch();
        for (uint256 i = 0; i < len; ) {
            _setAddress(accounts[i], labels[i]);
            unchecked { ++i; }
        }
    }

    /**
     * @notice Révoque une adresse de la liste blanche (en cas de compromission ou dépréciation).
     */
    function removeAddress(address account) external onlyOwner {
        if (!_entries[account].isWhitelisted) return;
        _entries[account].isWhitelisted = false;
        _entries[account].updatedAt = uint64(block.timestamp);
        emit AddressRemoved(account);
    }

    /**
     * @notice Vérifie rapidement si une adresse est autorisée (utilisé par les agents & le front-end).
     */
    function isWhitelisted(address account) external view returns (bool) {
        return _entries[account].isWhitelisted;
    }

    /**
     * @notice Retourne les détails complets d'une adresse (statut, nom officiel, horodatage).
     */
    function getEntry(address account) external view returns (bool allowed, string memory label, uint64 updatedAt) {
        Entry memory e = _entries[account];
        return (e.isWhitelisted, e.label, e.updatedAt);
    }

    /**
     * @notice Transfère la gouvernance (ex: vers le Safe Multisig DynamicLab).
     */
    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }

    function _setAddress(address account, string calldata label) internal {
        if (account == address(0)) revert ZeroAddress();
        if (!_known[account]) {
            _known[account] = true;
            _allAddresses.push(account);
        }
        _entries[account] = Entry({
            isWhitelisted: true,
            label: label,
            updatedAt: uint64(block.timestamp)
        });
        emit AddressWhitelisted(account, label);
    }
}
