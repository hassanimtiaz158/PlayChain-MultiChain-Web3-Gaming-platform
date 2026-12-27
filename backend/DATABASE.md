# PlayChain Database

## Provision local development database

Docker is required.

```powershell
cd backend
docker compose -f docker-compose.db.yml up -d
```

This starts `playchain-postgres` on `127.0.0.1:5433` with:

- database: `playchain_dev`
- user: `playchain`
- password: `playchain_dev`

The data volume `playchain_postgres_data` persists between container restarts.

## Configure credentials

Copy `.env.development.example` to `.env` in `backend/`. The `.env` file is git-ignored.

For staging, copy `.env.staging.example` to `.env` on the staging host with real secrets. Development and staging must use **different databases** and **different JWT secrets**.

## Prisma

Schema: `prisma/schema.prisma`
Migrations:

- `20261214000000_init` — 20 PRD entities
- `20261214020000_relations` — foreign keys, indexes and unique constraints
- `20261214030000_bridge_relations` — bridge source/destination chain links
- `20261214040000_network_data` — chain IDs on game events and indexes
- `20261218000000_bridge_state` — bridge status timestamps and retry metadata
- `20261218010000_bridge_failure` — delayed transfer tracking field
- `20261218020000_session_wallet` — wallet association on game sessions
- `20261218030000_game_events` — dedupe keys, validation and suspicious flags
- `20261219000000_token_payments` — configurable prices and deduped payment records
- `20261225000000_reward_processing` — reward rules and session-linked reward status
- `20261225010000_upgrades_boosts` — configurable upgrade catalogs and boost rules
- `20261225020000_contract_event_source` — contract address and block number on indexed events
- `20261225030000_event_reliability` — verification status, checkpoints, retry queue and reconciliation
- `20261225040000_transaction_history` — chain-specific indexed transaction history with user and game operation links
- `20261225050000_admin_game_management` — suspicious event review fields and approved game configuration state
- `20261225060000_admin_security` — admin authentication challenges/sessions, last login and multisignature approval requests/votes
- `20261227000000_pending_auth_session` — allow pending wallet challenges until the signature binds a user

Relationship reference: `RELATIONSHIPS.md`

Data integrity:

- Foreign keys, unique constraints and indexes are defined in `prisma/schema.prisma`.
- Critical flows (wallet login, reward claim) use `prisma.$transaction`.
- List endpoints support `page` and `limit` query parameters.
- No historical user or game records are imported by any migration.

```powershell
npm run prisma:generate     # generate Prisma Client
npm run db:migrate          # dev: create/apply migrations
npm run db:migrate:deploy   # staging/production: apply checked-in migrations
npm run db:status           # show migration status
```

## Database testing

`npm test` excludes tests that require PostgreSQL so CI can still run without a database. To run the Phase 12.3 database suite, start the development database and execute the integration tests:

```powershell
docker compose -f docker-compose.db.yml up -d
npm run test:db
```

The suite uses the credentials and host in `DATABASE_URL`, creates a temporary `playchain_test_*` database, applies every checked-in migration, validates relationships and constraints, checks index usage with `EXPLAIN ANALYZE`, exercises the backup/restore scripts, and drops the temporary database afterwards. Set `POSTGRES_CONTAINER` if the PostgreSQL container has a different name.

## Backup and restore

PowerShell (Windows):

```powershell
npm run db:backup
npm run db:restore -- .\backups\playchain_20261214_120000.dump
```

Bash (Linux/macOS):

```bash
npm run db:backup
npm run db:restore -- backups/playchain_20261214_120000.dump
```

Backups are written to `backend/backups/` (git-ignored). Schedule `db:backup` daily in staging/production and copy dumps to external storage.

## Notes

- The schema has 20 tables matching the PRD, with unique constraints and indexes.
- No user data from the original MattleFun deployment is imported.
- Auth challenges may exist with a null `Session.userId` until wallet-signature verification binds the authenticated user; application code uses Prisma's typed/parameterized API and no raw SQL.
- Security review and production database hardening requirements are recorded in `SECURITY_REVIEW.md`.
