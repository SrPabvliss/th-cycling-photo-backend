-- CreateTable
CREATE TABLE "whatsapp_sends" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "campaign" VARCHAR(40) NOT NULL,
    "phone" VARCHAR(20) NOT NULL,
    "status" VARCHAR(20) NOT NULL,
    "message_id" VARCHAR(255),
    "error_code" INTEGER,
    "error_detail" VARCHAR(300),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "whatsapp_sends_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "whatsapp_opt_outs" (
    "phone" VARCHAR(20) NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "whatsapp_opt_outs_pkey" PRIMARY KEY ("phone")
);

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_sends_message_id_key" ON "whatsapp_sends"("message_id");

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_sends_user_id_campaign_key" ON "whatsapp_sends"("user_id", "campaign");

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_sends_campaign_phone_key" ON "whatsapp_sends"("campaign", "phone");

-- AddForeignKey
ALTER TABLE "whatsapp_sends" ADD CONSTRAINT "whatsapp_sends_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
