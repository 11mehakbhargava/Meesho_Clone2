-- Additive expand-only migration for Dropshipper Plans, Hosted Shops, Top-Ups & Withdrawal Commission

ALTER TABLE "platform_settings_configs"
  ADD COLUMN IF NOT EXISTS "dropshipper_withdrawal_commission_pct" DOUBLE PRECISION NOT NULL DEFAULT 5;

CREATE TABLE IF NOT EXISTS "dropshipper_plans" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "price" DOUBLE PRECISION NOT NULL,
  "billing_cycle" TEXT NOT NULL DEFAULT 'MONTHLY',
  "duration_days" INTEGER NOT NULL DEFAULT 30,
  "max_products" INTEGER NOT NULL,
  "withdrawal_commission_pct" DOUBLE PRECISION,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "display_order" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "dropshipper_plans_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "dropshipper_plans_is_active_display_order_idx" ON "dropshipper_plans"("is_active", "display_order");

CREATE TABLE IF NOT EXISTS "dropshipper_top_up_packs" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "extra_products" INTEGER NOT NULL,
  "price" DOUBLE PRECISION NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "display_order" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "dropshipper_top_up_packs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "dropshipper_top_up_packs_is_active_display_order_idx" ON "dropshipper_top_up_packs"("is_active", "display_order");

CREATE TABLE IF NOT EXISTS "dropshipper_shops" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "shop_name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "description" TEXT,
  "logo_url" TEXT,
  "banner_url" TEXT,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "dropshipper_shops_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "dropshipper_shops_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "dropshipper_shops_user_id_key" ON "dropshipper_shops"("user_id");
CREATE UNIQUE INDEX IF NOT EXISTS "dropshipper_shops_slug_key" ON "dropshipper_shops"("slug");
CREATE INDEX IF NOT EXISTS "dropshipper_shops_status_idx" ON "dropshipper_shops"("status");

CREATE TABLE IF NOT EXISTS "dropshipper_subscriptions" (
  "id" TEXT NOT NULL,
  "shop_id" TEXT,
  "plan_id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "plan_name_snapshot" TEXT NOT NULL,
  "amount_paid" DOUBLE PRECISION NOT NULL,
  "max_products_snapshot" INTEGER NOT NULL,
  "commission_pct_snapshot" DOUBLE PRECISION,
  "start_at" TIMESTAMP(3) NOT NULL,
  "end_at" TIMESTAMP(3) NOT NULL,
  "payment_ref" TEXT NOT NULL,
  "razorpay_order_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "dropshipper_subscriptions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "dropshipper_subscriptions_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "dropshipper_shops"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "dropshipper_subscriptions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "dropshipper_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "dropshipper_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "dropshipper_subscriptions_payment_ref_key" ON "dropshipper_subscriptions"("payment_ref");
CREATE UNIQUE INDEX IF NOT EXISTS "dropshipper_subscriptions_razorpay_order_id_key" ON "dropshipper_subscriptions"("razorpay_order_id");
CREATE INDEX IF NOT EXISTS "dropshipper_subscriptions_user_id_status_idx" ON "dropshipper_subscriptions"("user_id", "status");
CREATE INDEX IF NOT EXISTS "dropshipper_subscriptions_end_at_idx" ON "dropshipper_subscriptions"("end_at");

CREATE TABLE IF NOT EXISTS "dropshipper_top_up_purchases" (
  "id" TEXT NOT NULL,
  "subscription_id" TEXT NOT NULL,
  "top_up_pack_id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "extra_products_snapshot" INTEGER NOT NULL,
  "amount_paid" DOUBLE PRECISION NOT NULL,
  "payment_ref" TEXT NOT NULL,
  "razorpay_order_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "dropshipper_top_up_purchases_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "dropshipper_top_up_purchases_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "dropshipper_subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "dropshipper_top_up_purchases_top_up_pack_id_fkey" FOREIGN KEY ("top_up_pack_id") REFERENCES "dropshipper_top_up_packs"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "dropshipper_top_up_purchases_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "dropshipper_top_up_purchases_payment_ref_key" ON "dropshipper_top_up_purchases"("payment_ref");
CREATE UNIQUE INDEX IF NOT EXISTS "dropshipper_top_up_purchases_razorpay_order_id_key" ON "dropshipper_top_up_purchases"("razorpay_order_id");
CREATE INDEX IF NOT EXISTS "dropshipper_top_up_purchases_subscription_id_idx" ON "dropshipper_top_up_purchases"("subscription_id");
CREATE INDEX IF NOT EXISTS "dropshipper_top_up_purchases_user_id_idx" ON "dropshipper_top_up_purchases"("user_id");

CREATE TABLE IF NOT EXISTS "dropshipper_shop_products" (
  "id" TEXT NOT NULL,
  "shop_id" TEXT NOT NULL,
  "product_id" TEXT NOT NULL,
  "selling_price" DOUBLE PRECISION NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "dropshipper_shop_products_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "dropshipper_shop_products_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "dropshipper_shops"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "dropshipper_shop_products_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "dropshipper_shop_products_shop_id_product_id_key" ON "dropshipper_shop_products"("shop_id", "product_id");
CREATE INDEX IF NOT EXISTS "dropshipper_shop_products_shop_id_is_active_idx" ON "dropshipper_shop_products"("shop_id", "is_active");

CREATE TABLE IF NOT EXISTS "platform_commission_ledger" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "wallet_transaction_id" TEXT NOT NULL,
  "gross_withdrawal_amount" DOUBLE PRECISION NOT NULL,
  "commission_pct" DOUBLE PRECISION NOT NULL,
  "commission_amount" DOUBLE PRECISION NOT NULL,
  "net_payout_amount" DOUBLE PRECISION NOT NULL,
  "source" TEXT NOT NULL,
  "plan_name" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "platform_commission_ledger_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "platform_commission_ledger_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "platform_commission_ledger_wallet_transaction_id_fkey" FOREIGN KEY ("wallet_transaction_id") REFERENCES "wallet_transactions"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "platform_commission_ledger_wallet_transaction_id_key" ON "platform_commission_ledger"("wallet_transaction_id");
CREATE INDEX IF NOT EXISTS "platform_commission_ledger_user_id_idx" ON "platform_commission_ledger"("user_id");
CREATE INDEX IF NOT EXISTS "platform_commission_ledger_created_at_idx" ON "platform_commission_ledger"("created_at" DESC);
