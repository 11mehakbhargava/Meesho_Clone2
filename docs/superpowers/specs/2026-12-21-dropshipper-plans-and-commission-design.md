# Dropshipper Plans, Hosted Shops, Product Quota Top-Ups & Withdrawal Commission — Design Specification

**Date:** 2026-12-21  
**Status:** Draft for User Review  
**Scope:** Backend (Prisma + Express API), Admin Panel, Dropshipper Panel, Public Shop Storefront (`/shop/:slug`)

---

## 1. Purpose & Core Decisions

This feature enables the platform to monetize both **External Store Dropshippers** (Shopify / WooCommerce / Custom Webhook) and **Hosted Shop Dropshippers** (who create a branded storefront directly on this platform).

### Locked Design Decisions
1. **Commission Model:** **Withdrawal-time percentage commission only.** Commission is deducted automatically when a dropshipper withdraws funds from their `Wallet` to their bank/UPI account.
2. **Billing Cycle:** **Monthly / Yearly subscription plans + add-on product slot top-ups.** Expired plans pause adding new products and hide the public storefront until renewed; top-ups add extra product slots to the currently active subscription.
3. **Hosted Shop Product Source:** **Wholesale catalog only.** Dropshippers pick existing approved Supplier `Product` listings and set their own custom selling price/margin. Suppliers continue to handle packing, fulfillment, and shipping. Every active or drafted product listed in the hosted shop counts toward the quota (`maxProducts + topUpSlots`).
4. **Commission Rate Hierarchy:** **Global default %** (for Shopify/WooCommerce and any dropshipper without a plan-specific override) + **optional per-plan % override** (for Hosted Shop plans).

---

## 2. Database Schema Changes (`backend/prisma/schema.prisma`)

All changes are strictly **additive** (expand-only; no destructive alterations to existing tables).

### 2.1 Extend Existing Model: `PlatformSettingsConfig`
Add one field:
- `dropshipperWithdrawalCommissionPct Float @default(5) @map("dropshipper_withdrawal_commission_pct")`

### 2.2 New Models

#### `DropshipperPlan` (`dropshipper_plans`)
| Field | Type | Notes |
|---|---|---|
| `id` | `String @id @default(uuid())` | Primary key |
| `name` | `String` | e.g., `Starter`, `Growth`, `Pro` |
| `description` | `String?` | Short plan summary |
| `price` | `Float` | INR price (must be `>= 0`) |
| `billingCycle` | `String` | `MONTHLY` \| `YEARLY` |
| `durationDays` | `Int` | `30` for MONTHLY, `365` for YEARLY |
| `maxProducts` | `Int` | Base product quota allowed |
| `withdrawalCommissionPct` | `Float?` | Optional override `%` (`0`–`50`); `null` uses global default |
| `isActive` | `Boolean @default(true)` | Soft toggle for catalog visibility |
| `displayOrder` | `Int @default(1)` | Sort order in UI |
| `createdAt` / `updatedAt` | `DateTime` | Timestamps |

#### `DropshipperTopUpPack` (`dropshipper_top_up_packs`)
| Field | Type | Notes |
|---|---|---|
| `id` | `String @id @default(uuid())` | Primary key |
| `name` | `String` | e.g., `+25 Product Slots` |
| `extraProducts` | `Int` | Number of slots added (`> 0`) |
| `price` | `Float` | INR price (`>= 0`) |
| `isActive` | `Boolean @default(true)` | Visibility toggle |
| `displayOrder` | `Int @default(1)` | Sort order |
| `createdAt` / `updatedAt` | `DateTime` | Timestamps |

#### `DropshipperShop` (`dropshipper_shops`)
| Field | Type | Notes |
|---|---|---|
| `id` | `String @id @default(uuid())` | Primary key |
| `userId` | `String @unique` | FK → `Profile.id` |
| `shopName` | `String` | Display name of the hosted shop |
| `slug` | `String @unique` | URL slug for `/shop/:slug` (lowercase kebab-case) |
| `description` | `String?` | Optional storefront bio |
| `logoUrl` | `String?` | Optional logo image URL |
| `bannerUrl` | `String?` | Optional hero banner URL |
| `status` | `String @default("ACTIVE")` | `ACTIVE` \| `PAUSED` \| `SUSPENDED` |
| `createdAt` / `updatedAt` | `DateTime` | Timestamps |

#### `DropshipperSubscription` (`dropshipper_subscriptions`)
| Field | Type | Notes |
|---|---|---|
| `id` | `String @id @default(uuid())` | Primary key |
| `shopId` | `String?` | FK → `DropshipperShop.id` (nullable until shop profile is created immediately after purchase) |
| `planId` | `String` | FK → `DropshipperPlan.id` |
| `userId` | `String` | FK → `Profile.id` |
| `status` | `String @default("ACTIVE")` | `ACTIVE` \| `EXPIRED` \| `CANCELLED` |
| `planNameSnapshot` | `String` | Snapshot at purchase time |
| `amountPaid` | `Float` | Actual INR paid |
| `maxProductsSnapshot` | `Int` | Snapshot so later plan edits do not break active buyers |
| `commissionPctSnapshot` | `Float?` | Snapshot of override `%` (`null` = use global default) |
| `startAt` | `DateTime` | Subscription start timestamp |
| `endAt` | `DateTime` | Subscription expiry timestamp |
| `paymentRef` | `String @unique` | Verified Razorpay `paymentId` (replay protection) |
| `razorpayOrderId` | `String? @unique` | Verified Razorpay `orderId` |
| `createdAt` / `updatedAt` | `DateTime` | Timestamps |

#### `DropshipperTopUpPurchase` (`dropshipper_top_up_purchases`)
| Field | Type | Notes |
|---|---|---|
| `id` | `String @id @default(uuid())` | Primary key |
| `subscriptionId` | `String` | FK → `DropshipperSubscription.id` |
| `topUpPackId` | `String` | FK → `DropshipperTopUpPack.id` |
| `userId` | `String` | FK → `Profile.id` |
| `extraProductsSnapshot` | `Int` | Slots added at purchase time |
| `amountPaid` | `Float` | Actual INR paid |
| `paymentRef` | `String @unique` | Verified Razorpay `paymentId` (replay protection) |
| `razorpayOrderId` | `String? @unique` | Verified Razorpay `orderId` |
| `createdAt` | `DateTime` | Purchase timestamp |

#### `DropshipperShopProduct` (`dropshipper_shop_products`)
| Field | Type | Notes |
|---|---|---|
| `id` | `String @id @default(uuid())` | Primary key |
| `shopId` | `String` | FK → `DropshipperShop.id` (`onDelete: Cascade`) |
| `productId` | `String` | FK → `Product.id` (existing Supplier wholesale product) |
| `sellingPrice` | `Float` | Must be `>= product.price` (wholesale base price) |
| `isActive` | `Boolean @default(true)` | Toggle visibility without deleting slot |
| `createdAt` / `updatedAt` | `DateTime` | Timestamps |
| Unique constraint | `@@unique([shopId, productId])` | Prevent duplicate listing of the same product |

#### `PlatformCommissionLedger` (`platform_commission_ledger`)
| Field | Type | Notes |
|---|---|---|
| `id` | `String @id @default(uuid())` | Primary key |
| `userId` | `String` | FK → `Profile.id` |
| `walletTransactionId` | `String @unique` | FK → `WalletTransaction.id` |
| `grossWithdrawalAmount` | `Float` | Total deducted from `Wallet.balance` |
| `commissionPct` | `Float` | Applied `%` |
| `commissionAmount` | `Float` | `round2(grossWithdrawalAmount * commissionPct / 100)` |
| `netPayoutAmount` | `Float` | `round2(grossWithdrawalAmount - commissionAmount)` |
| `source` | `String` | `PLAN_OVERRIDE` \| `GLOBAL_DEFAULT` |
| `planName` | `String?` | Active plan name if `PLAN_OVERRIDE` |
| `createdAt` | `DateTime` | Recorded atomically during withdrawal |

---

## 3. Core Business Rules & Security

### 3.1 Effective Withdrawal Commission Calculation
Inside `requestDropshipperWithdrawal` (`backend/src/controllers/dropshipper/dropshipperSettlement.controller.js`) within the existing Prisma `$transaction`:
1. Look up the user's active subscription (`status = 'ACTIVE' AND endAt > now`).
2. If found and `commissionPctSnapshot !== null`, use `commissionPctSnapshot` with `source = 'PLAN_OVERRIDE'`.
3. Otherwise read `PlatformSettingsConfig.dropshipperWithdrawalCommissionPct` (default `5`) with `source = 'GLOBAL_DEFAULT'`.
4. Compute:
   - `commissionAmount = Math.round(grossAmount * pct) / 100`
   - `netPayoutAmount = Math.round((grossAmount - commissionAmount) * 100) / 100`
5. Clamp safety check: reject if `pct < 0 || pct > 50`.
6. Deduct `grossAmount` from `Wallet.balance`, store `WalletTransaction` referencing gross, fee, and net payout, and insert one `PlatformCommissionLedger` row atomically.
7. Expose a read-only preview endpoint (`GET /api/v1/dropshipper/settlements/commission-preview?amount=...`) so the UI shows the exact breakdown before submission.

### 3.2 Product Quota Enforcement (Atomic)
When adding a product (`POST /api/v1/dropshipper/shop/products`):
1. Run inside `prisma.$transaction`.
2. Verify the user owns the `DropshipperShop` and has an active, non-expired `DropshipperSubscription`.
3. Verify the referenced `Product` exists, is active/approved, and `sellingPrice >= product.price`.
4. Compute `totalQuota = sub.maxProductsSnapshot + SUM(topUps.extraProductsSnapshot)`.
5. Count all `DropshipperShopProduct` rows for `shopId`.
6. If `used >= totalQuota`, return HTTP **`403`** with `{ success: false, code: 'QUOTA_EXCEEDED', used, quota: totalQuota }` (UI triggers the Top-Up / Upgrade modal).
7. Removing a product from the shop frees that slot immediately.

### 3.3 Razorpay Payment Verification & Replay Protection
- Plan and Top-Up purchases follow the existing HMAC-SHA256 verification pattern from `dropshipperOrder.controller.js`:
  - Server creates the Razorpay order using the **database price** (never trust client-supplied price or slots).
  - On verification, validate HMAC-SHA256 signature with `crypto.timingSafeEqual`.
  - Store `paymentRef` (`@unique`) and `razorpayOrderId` (`@unique`); duplicate replays return HTTP `409 Conflict`.
  - For **zero-price free plans** (`plan.price === 0`), allow direct activation with a unique server-generated reference (`FREE_<userId>_<timestamp>`) without requiring Razorpay.

### 3.4 Subscription Expiry Behavior
- When `endAt <= now`:
  - Adding new products to the hosted shop returns `403` (`code: 'PLAN_EXPIRED'`).
  - Public storefront `/shop/:slug` displays a clean "Store Temporarily Unavailable" state instead of live listings.
  - Existing placed orders continue through supplier fulfillment and 7-day settlement normally; withdrawals continue using the global default commission `%`.

---

## 4. API Surface

### 4.1 Admin APIs (`/api/v1/admin-dropshipper-plans`, guarded by `verifyAuth` + `authorizeRole('ADMIN')`)
- `GET /plans` — List all plans (active & inactive) with subscriber counts.
- `POST /plans` — Create a new plan (validated with Zod).
- `PUT /plans/:id` — Update plan (does not mutate snapshots on existing active subscriptions).
- `PATCH /plans/:id/toggle` — Toggle `isActive`.
- `DELETE /plans/:id` — Delete plan (block if active subscriptions reference it; suggest deactivating instead).
- `GET /top-ups` / `POST /top-ups` / `PUT /top-ups/:id` / `PATCH /top-ups/:id/toggle` — Manage top-up packs.
- `GET /commission-settings` / `PUT /commission-settings` — Read/update `PlatformSettingsConfig.dropshipperWithdrawalCommissionPct`.
- `GET /revenue` — KPI summary (`planRevenue`, `topUpRevenue`, `withdrawalCommissionRevenue`, `activeShops`, `activeSubscriptions`) + active subscriptions list + `PlatformCommissionLedger` list.

### 4.2 Dropshipper APIs (`/api/v1/dropshipper`, guarded by `verifyAuth` + `authorizeRole('DROPSHIPPER', 'RESELLER', 'ADMIN')`)
- `GET /plans` — List active plans & active top-up packs.
- `POST /plans/create-order` — Create Razorpay order for a selected plan (or direct free activation).
- `POST /plans/verify-and-activate` — Verify Razorpay proof and create/renew `DropshipperSubscription`.
- `POST /top-ups/create-order` — Create Razorpay order for a top-up pack (requires active subscription).
- `POST /top-ups/verify-and-activate` — Verify Razorpay proof and create `DropshipperTopUpPurchase`.
- `GET /shop` — Fetch current dropshipper's shop, active subscription, `used`, `totalQuota`, and `commissionPct`.
- `POST /shop` — Create shop (requires active subscription; validates unique kebab-case `slug`).
- `PUT /shop` — Update shop branding (`shopName`, `description`, `logoUrl`, `bannerUrl`, `status`).
- `GET /shop/products` — List shop products with wholesale cost & margin info.
- `POST /shop/products` — Add wholesale catalog product with quota enforcement.
- `PUT /shop/products/:id` — Update `sellingPrice` or `isActive`.
- `DELETE /shop/products/:id` — Remove product from shop (frees slot).
- `GET /settlements/commission-preview` — Preview gross, commission `%`, fee `₹`, and net payout `₹`.

### 4.3 Public Storefront APIs (unauthenticated)
- `GET /api/v1/public/shops/:slug` — Return active shop details + active listed products (if shop is `ACTIVE` and subscription is not expired). Return `403`/`404` status payload otherwise.

---

## 5. Frontend UI Modules

### 5.1 Admin Panel
New sidebar item: **Dropshipper Plans & Revenue** (`frontend/src/components/admin/dropshipperPlans/`):
- **Plans Tab:** CRUD table + Create/Edit modal (`name`, `price`, `billingCycle`, `maxProducts`, optional `withdrawalCommissionPct`, `isActive`) + SweetAlert2 delete confirmation.
- **Top-Up Packs Tab:** CRUD table + Create/Edit modal (`name`, `extraProducts`, `price`, `isActive`).
- **Global Commission Card:** Input (`0`–`50%`) for `dropshipperWithdrawalCommissionPct` used for Shopify/WooCommerce and plans without an override.
- **Revenue & Subscriptions Tab:** KPI cards (Plan Revenue, Top-Up Revenue, Withdrawal Commission Revenue, Active Shops), active subscriptions table, and commission ledger table.

### 5.2 Dropshipper Panel & Public Storefront
- **My Shop & Plans (`/dropshipper-shop`):**
  - If no active plan: plan comparison cards → Razorpay checkout → shop setup form (`shopName`, `slug`, `logoUrl`, `bannerUrl`).
  - If active plan: quota progress bar (`used / totalQuota Products`), **"Buy Top-Up"** & **"Upgrade / Renew Plan"** modals, shop branding editor, and product management table (`Add from Wholesale Catalog`, edit selling price/margin, remove).
- **Wholesale Catalog integration:** Add **"Add to My Shop"** button on `/dropshipper-wholesale-catalog`; on `QUOTA_EXCEEDED`, open the Top-Up modal automatically.
- **Withdrawal Form Preview (`/dropshipper-settlements`):** Live breakdown showing `Requested`, `Platform Commission (X%)`, and `Net Payout`.
- **Public Storefront (`/shop/:slug`):** Branded storefront showing the dropshipper's logo/banner/name and their listed products with their custom selling prices; checkout routes through the existing order pipeline so Suppliers fulfill orders normally.

---

## 6. Out of Scope (YAGNI)
- Custom non-catalog products uploaded directly by dropshippers (locked to Wholesale Catalog only).
- Per-order/per-product commission deduction (locked to withdrawal-time `%` only).
- Automatic recurring Razorpay Subscriptions/mandates (manual renewal at expiry keeps implementation reliable and simple).
- Custom domain mapping (`shop.mybrand.com`) for hosted shops (uses `/shop/:slug`).

---

## 7. Spec Self-Review Notes
- No placeholders, TBDs, or contradictory rules.
- All new Prisma models use additive expand-only migrations.
- Existing `StoreIntegration`, `DropshipperMarginConfig`, `Wallet`, and `Order` flows remain backward compatible.
- `paymentRef` and `razorpayOrderId` uniqueness prevents replay attacks; quota enforcement runs inside Prisma `$transaction`.
