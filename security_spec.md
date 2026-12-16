# Security Specification for Ludo Mahal Online Multiplayer & Admin Remote Control

## 1. Data Invariants
1. **Strict PII & User Profile Isolation**: `/users/{userId}` `get` is restricted strictly to `isOwner(userId) || isAdmin()`, and `list` is restricted strictly to `isAdmin()`.
2. **RBAC Hierarchy & Anti-Self-Elevation**:
   - **Primary Admin**: `request.auth.token.email == 'shahabuddinma2@gmail.com'` (protected by password-only auth; mobile-registered accounts use `@phone.ludomahal.app`).
   - **Admin**: Primary Admin OR a user whose `/users/{uid}` document has `role == 'admin'` and `isBlocked != true`.
   - **Sub-Admin (Control Access)**: A user whose `/users/{uid}` document has `subAdminUntil > request.time.toMillis()` and `isBlocked != true`.
   - Non-admins CANNOT set or mutate `role`, `isBlocked`, `subAdminUntil`, or `diceRule` on `/users/{userId}`. New profiles strictly enforce `role == 'player'`, `isBlocked == false`, `subAdminUntil == 0`, `coins == 0`, `activeStake == 0`, and no `diceRule`.
   - Only `isAdmin()` may block/unblock users, change roles, grant/revoke Sub-Admin access, set/clear `diceRule` (forced next dice, boost/block 6s, makeWinner), credit coins directly, or delete non-self user profiles.
   - Profile owners may only monotonically advance `consumedDiceSeq` (`>= existing.consumedDiceSeq`) when consuming an Admin-assigned forced dice roll, and update their own `isOnline` / `lastLoginAt` presence state.
3. **Blocked Account Enforcement**:
   - Blocked users (`isBlocked == true`) are rejected on profile updates, room creation/joining, live CPU session syncs, coin deposit requests, and withdrawal requests.
4. **Coin Wallet Anti-Minting & Approval Locking**:
   - Non-admin profile updates enforce `safeCoins(incoming) + safeStake(incoming) <= safeCoins(existing) + safeStake(existing) * 4` and `safeStake(incoming) <= safeCoins(existing) + safeStake(existing)`.
   - `/coinRequests/{requestId}` and `/withdrawRequests/{requestId}` strictly lock terminal transitions (`pending` -> `approved` | `rejected`) to `isAdmin()` only.
5. **Live Game Screen & Remote Control Scope**:
   - `/rooms/{roomId}`: `isAdmin()` can list/read all rooms and update `adminControl` (`forcedDice`, `favoredColor`, `winProbabilityBias`, `blockedSixColors`, `boostedSixColors`). Regular players cannot modify `adminControl`.
   - `/liveSessions/{userId}`: `isOwner(userId)` (when not blocked) can create/update/delete their own live CPU session for real-time Admin monitoring; `isAdmin()` can `get`, `list`, and `delete` any live session; non-admins cannot read or list other users' live sessions.

## 2. Adversarial ("Dirty Dozen") Test Payloads
1. Unauthenticated read/write to `/users/{uid}`, `/coinRequests/{id}`, `/withdrawRequests/{id}`, `/shopConfig/default`, `/rooms/{roomId}`, or `/liveSessions/{uid}` -> `PERMISSION_DENIED`.
2. Non-admin self-elevating `role: 'admin'`, `subAdminUntil: 9999999999999`, or `diceRule: { makeWinner: true }` on `users/{uid}` -> `PERMISSION_DENIED`.
3. Blocked user (`isBlocked: true`) attempting to create/join a room, sync `/liveSessions/{uid}`, or submit a deposit/withdrawal request -> `PERMISSION_DENIED`.
4. Non-admin trying to self-mint `coins: 10000` when `coins == 0 && activeStake == 0` -> `PERMISSION_DENIED`.
5. Non-admin trying to approve their own `/coinRequests/{id}` or `/withdrawRequests/{id}` -> `PERMISSION_DENIED`.
6. Admin email spoof where `email == 'shahabuddinma2@gmail.com'` but `email_verified == false` -> `PERMISSION_DENIED`.
7. Re-approving or re-rejecting an already `'approved'`/`'rejected'` deposit or withdrawal request -> `PERMISSION_DENIED`.
8. Non-admin trying to list `/users` or `/liveSessions` -> `PERMISSION_DENIED`.
9. Regular player attempting to inject `adminControl.forcedDice` or `adminControl.favoredColor` on `/rooms/{roomId}` -> `PERMISSION_DENIED`.
10. Player A attempting to write or delete Player B's `/liveSessions/{playerB}` -> `PERMISSION_DENIED`.
11. Shadow field injection (`{ ..., extraAdminFlag: true }`) on any collection -> `PERMISSION_DENIED`.
12. Client-forged timestamps (`updatedAt != request.time`) or decrementing `consumedDiceSeq` -> `PERMISSION_DENIED`.
