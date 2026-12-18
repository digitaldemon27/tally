# Tally reliability branch

Tally groups habits under identities. A completed habit earns a daily vote. Missing a day preserves past votes. A buddy can see one shared identity's active habits and send encouragement.

## Before release

- Use Node 24.21 or newer, MongoDB 7+ configured as a replica set, and Redis 7+. Vote writes, deletions and revocation use MongoDB transactions. A standalone MongoDB server cannot run those transactions.
- Back up data. On staging, inspect duplicate normalized email addresses and duplicate active or pending owner/identity pairs. Resolve conflicts with account owners before building indexes. Startup waits for indexes and fails on conflicting definitions. Keep existing records and review obsolete indexes separately.
- Deploy client and server together. Serve /api on the frontend origin in production and set FRONTEND_URL to that HTTPS origin without a trailing slash. Local development uses ports 5173 and 4000. Supply MONGODB_URL, REDIS_URL, distinct random JWT_ACCESS_SECRET and JWT_REFRESH_SECRET, BREVO_API_KEY, BREVO_SENDER_EMAIL, GEMINI_API_KEY and GEMINI_MODEL. Choose a model available to the provider account.
- Users must sign in again. Pending password reset links and old unclaimed invitations need reissuing. Buddy invitations expire after 24 hours. Existing users without a stored timezone default to UTC for buddy and AI views. New accounts save their signup timezone.
- Monitor mail jobs. Multiple workers use leases and retry up to five times. Delivery is at least once in the sense that a worker crash after provider acceptance can cause duplicates. Jobs expire after ten minutes and use a key derived from the refresh secret. Drain before rotation. Account changes and queue insertion are separate writes.
- Review rate limits under actual traffic. The current defaults count source IP, identifier and AI usage in Redis. Configure a trusted proxy boundary for the actual deployment before relying on client IP behind a proxy.
- List endpoints return up to 100 rows with an X-Next-Cursor header for the next after parameter. The browser joins pages. Bulk changes accept up to 100 IDs. New habits store vote totals. Older habits count history until the first vote change initializes their counter. Avoid mixed old and new writers.

## Verification

Run npm ci and npm test inside server. The regression suite uses disconnected Mongoose models, simulated Redis operations, a stubbed email provider and browser-script tests. It requires no real credentials or user records.

Before merging, exercise the complete signup, password reset, multi-tab refresh, invite cancellation, vote and undo flows on a disposable replica set and Redis. Compare stored totals against logs, including concurrent actions. Test query plans, mail failure retries, and dashboard latency under representative loads. Check actual provider credentials and run npm audit for both lockfiles with registry access.

## Remaining capacity work

Large lists still consume browser memory after pagination. Large histories can make a single cascading delete expensive even with the batch cap. Measure these workloads before introducing incremental rendering or background deletion. Existing AI snapshots and old Redis session sets need a separate retention decision. This branch does not purge them. No production data migration is included.
