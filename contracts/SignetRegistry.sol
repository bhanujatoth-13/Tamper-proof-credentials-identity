// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title SignetRegistry
 * @notice Minimal certificate registry mapping a document's SHA-256 hash (bytes32)
 *         to its issuing wallet address, block timestamp, and optional IPFS CID.
 *         Deploy directly in Remix IDE or Hardhat on Polygon Amoy (80002) or Ethereum Sepolia (11155111).
 */
contract SignetRegistry {
    struct Record {
        address issuer;
        uint256 timestamp;
        string ipfsCid;
    }

    mapping(bytes32 => Record) public records;

    event DocumentIssued(
        bytes32 indexed docHash,
        address indexed issuer,
        uint256 timestamp,
        string ipfsCid
    );

    /**
     * @notice Permanently records a document's SHA-256 hash and Pinata IPFS CID on-chain.
     */
    function issue(bytes32 docHash, string calldata ipfsCid) external {
        require(docHash != bytes32(0), "Invalid hash");
        require(records[docHash].timestamp == 0, "Hash already issued");

        records[docHash] = Record({
            issuer: msg.sender,
            timestamp: block.timestamp,
            ipfsCid: ipfsCid
        });

        emit DocumentIssued(docHash, msg.sender, block.timestamp, ipfsCid);
    }

    /**
     * @notice Checks whether a document hash exists on-chain and returns its issuer, timestamp, and IPFS CID.
     */
    function verify(bytes32 docHash)
        external
        view
        returns (
            bool exists,
            address issuer,
            uint256 timestamp,
            string memory ipfsCid
        )
    {
        Record memory record = records[docHash];
        return (record.timestamp != 0, record.issuer, record.timestamp, record.ipfsCid);
    }
}
