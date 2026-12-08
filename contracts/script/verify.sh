#!/usr/bin/env bash
# Verifies the Tickets contracts on the Elysium explorer (Blockscout).
#
#   OWNER=0x… ./script/verify.sh <vault> <tickets>
# The other constructor values default to what the deploy script used.
set -euo pipefail
cd "$(dirname "$0")/.."
VAULT=${1:?Usage: OWNER=0x… ./script/verify.sh <vault> <tickets>}
TICKETS=${2:?}
OWNER=${OWNER:?Set OWNER to the owner (the deployer by default)}
TREASURY=${TREASURY:-$OWNER}
V=(--chain 99901 --verifier blockscout --verifier-url https://elysium.kinetiq.xyz/api/ --watch)
forge verify-contract "$VAULT" src/TicketsFeeVault.sol:TicketsFeeVault "${V[@]}" --constructor-args "$(cast abi-encode 'constructor(address,address)' "$OWNER" "$TREASURY")"
forge verify-contract "$TICKETS" src/Tickets.sol:Tickets "${V[@]}" --constructor-args "$(cast abi-encode 'constructor(address,address,uint16)' "$OWNER" "$VAULT" "${FEE_BPS:-50}")"
