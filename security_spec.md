# Security Specification — Beauty Agenda

## 1. Data Invariants
1. Public clients never need an account to book, yet cannot `list` or read any other client's PII (`appointments`, `clients`, `payments`, `waitlist`, `notifications` have `allow list: if isAdmin()`).
2. Every appointment created by a client or admin must reference a valid existing `services/{serviceId}` document (`exists(...)`).
3. Every `appointments/{appointmentId}` created by a client must start in `solicitud_recibida` or `pendiente_anticipo` (never `confirmada` or `realizada`), with `paidAmount == 0`, `paymentStatus` in `['no_requiere_anticipo', 'anticipo_opcional', 'anticipo_pendiente']`, and `createdAt == request.time`.
4. Atomic double-booking prevention: every 15-minute cell in `slot_claims/{date}_{minute}` cannot be overwritten while `status in ['confirmed', 'blocked']` or while `status == 'hold'` and `expiresAtMs >= request.time.toMillis()`.
5. Client receipt upload NEVER auto-confirms payment: `public_bookings` client action `submit_receipt` can only set `paymentStatus` to `'comprobante_enviado'` and `payments` creation by client can only set `verificationStatus == 'en_verificacion'`.
6. Client private tracking (`public_bookings/{trackingCode}`) forbids `list` by non-admins (`allow list: if isAdmin()`) and enforces high-entropy `trackingCode` IDs (`size() >= 12`).
7. Admin identity (`isAdmin()`) requires `request.auth != null && request.auth.token.email_verified == true` and either verified bootstrap email or existence in `/admins/$(request.auth.uid)`.
8. Zero-PII phone deduplication: `client_phone_index/{phoneKey}` holds only `phoneKey`, `clientId`, and non-reversible SHA-256 `nameHash`, forbids public `list`/`update`/`delete`, and blocks creating duplicate `clients` profiles when a `phoneKey` already exists.
9. Temporary WhatsApp verification (`whatsapp_verifications/{token}`) forbids public `list`, starts empty in `pendiente` state, only unlocks client history when approved by `isAdmin()`, and only permits updating `pendingProfileName` while `status == 'verificado'` and unexpired.

## 2. Dirty Dozen Adversarial Payloads
1. **Unverified Admin Email Spoof**: `{ email: "paolarojaslash@gmail.com", email_verified: false }` trying to read `/appointments` -> `PERMISSION_DENIED`.
2. **Public Client Listing Appointments**: Unauthenticated `list` on `/appointments` -> `PERMISSION_DENIED`.
3. **Public Client Reading Client CRM**: Unauthenticated `get` or `list` on `/clients` -> `PERMISSION_DENIED`.
4. **Public Client Listing Private Tracking Docs**: Unauthenticated `list` on `/public_bookings` -> `PERMISSION_DENIED`.
5. **Client Self-Confirming Booking**: Public `create` on `/appointments` with `appointmentStatus: "confirmada"` -> `PERMISSION_DENIED`.
6. **Client Self-Confirming Payment**: Public `create` on `/payments` with `verificationStatus: "confirmado"` -> `PERMISSION_DENIED`.
7. **Shadow Ghost Field Injection**: Public `create` on `/appointments` including `isAdminApproved: true` -> `PERMISSION_DENIED`.
8. **Slot Claim Hijack (Double Booking)**: Public `update` on active `slot_claims/2026-12-05_540` where `status == "confirmed"` -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: Public `create` on `/appointments` with backdated `createdAt` (`!= request.time`) -> `PERMISSION_DENIED`.
10. **Oversized ID Poisoning**: `create` on `/appointments/AAAA...200chars` -> `PERMISSION_DENIED`.
11. **Oversized Receipt / Description Denial-of-Wallet**: `update` on `/public_bookings/{code}` with `receiptImageUrl.size() > 350000` -> `PERMISSION_DENIED`.
12. **Self-Promotion to Admin**: Authenticated non-admin user trying `create` on `/admins/{uid}` -> `PERMISSION_DENIED`.
13. **Phone Index Enumeration / Hijack**: Unauthenticated `list` on `/client_phone_index` or `update` overwriting `clientId` -> `PERMISSION_DENIED`.
14. **Self-Approving WhatsApp Verification**: Public `create` on `/whatsapp_verifications/{token}` with `status: "verificado"` -> `PERMISSION_DENIED`.
