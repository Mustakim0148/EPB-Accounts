# Firestore Security Specification (EPB Accounts)

## 1. Data Invariants
1. **Master Ledger Pointer (`/ledgers/{ledgerId}`)**:
   - Only valid document IDs (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars), specifically `current`, may exist.
   - Read access (`get` only; `list` denied) is public so EPB subscribers can view official GPF statements across all devices without needing to log in, while preventing collection scraping and excluding all PII (`email`, `phone`, `address`).
   - Writes (`create`, `update`, `delete`) require a verified administrator (`isAdmin()`), strict schema conformance (`hasAll` + `hasOnly`), `updatedByUid == request.auth.uid`, and server-enforced `updatedAt == request.time`.
2. **Size-Bounded Chunks (`/ledgers/{ledgerId}/chunks/{chunkId}`)**:
   - Every chunk must link to a valid parent `/ledgers/{ledgerId}` (`exists` or `existsAfter`).
   - `headers` is strictly bounded (`1..60`, first item is string) and `profiles` is strictly bounded (`1..150`, first item is map) so documents stay well below Firestore's 1 MiB cap and prevent unbounded array attacks.
   - Public `list` queries are strictly constrained by `resource.data.revisionId == get(/databases/$(database)/documents/ledgers/$(ledgerId)).data.revisionId`, preventing unauthorized listing of historical/unreferenced chunks without querying the active `revisionId`.
3. **Admin Registry (`/admins/{adminId}`) — PII Isolation**:
   - Contains admin email (`PII`), so `get` is strictly restricted to `isOwner(adminId) || isAdmin()`, and `list`/writes are strictly restricted to `isAdmin()`.
   - Self-assignment of admin privileges by non-admins is impossible (`email_verified == true` required; custom claims never trusted).

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: `PERMISSION_DENIED`)
1. **Unauthenticated Write to `ledgers/current`**: Anonymous client attempts `setDoc(doc(db, 'ledgers', 'current'), validMeta)`.
2. **Non-Admin Signed-In Write**: Signed-in non-admin Google user attempts `setDoc(doc(db, 'ledgers', 'current'), validMeta)`.
3. **Unverified Admin Email Spoof**: Signed-in user whose token has `email == 'umushfiq89@gmail.com'` but `email_verified == false` attempts write.
4. **UID Spoofing on `updatedByUid`**: Admin submits `updatedByUid: 'someone-else'` instead of `request.auth.uid`.
5. **Client-Forged Timestamp (`updatedAt`)**: Admin submits a hardcoded `Date` or integer instead of `serverTimestamp()` (`request.time`).
6. **Shadow / Ghost Field Injection**: Admin adds unexpected key `isVerified: true` to `ledgers/current` or a chunk.
7. **ID Poisoning**: Admin attempts write to `/ledgers/bad$id/chunks/chunk1` or ID > 128 chars.
8. **Unbounded Array Exhaustion**: Admin attempts to write a chunk with `profiles.size() > 150` or empty `profiles: []`.
9. **Wrong Element Type in `profiles` / `headers`**: Admin passes `profiles: ["not-a-map"]` or `headers: [123]`.
10. **Orphaned Chunk Write**: Admin attempts to write `/ledgers/missing_parent/chunks/c1` where parent `/ledgers/missing_parent` neither exists nor is created atomically (`existsAfter`).
11. **Public Scraping of Chunks / `ledgers` Collection**: Public user calls `getDocs(collection(db, 'ledgers'))` (`list` on `/ledgers` is denied) or queries `/ledgers/current/chunks` without matching active `revisionId`.
12. **Self-Privilege Escalation & PII Read on `/admins/{uid}`**: Signed-in non-admin user attempts to `setDoc(doc(db, 'admins', myUid), { uid: myUid, email: 'attacker@example.com', role: 'admin', createdAt: serverTimestamp() })` or `getDoc` another admin's record.
