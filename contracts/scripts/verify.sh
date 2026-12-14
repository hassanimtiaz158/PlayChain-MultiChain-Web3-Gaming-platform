#!/usr/bin/env bash
set -euo pipefail

NETWORK="${1:?usage: verify.sh <network> <address> [constructor args...]}"
ADDRESS="${2:?usage: verify.sh <network> <address> [constructor args...]}"
shift 2

npx hardhat verify --network "$NETWORK" "$ADDRESS" "$@"
