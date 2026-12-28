ALTER TABLE "group_orders" ADD COLUMN IF NOT EXISTS "placed_order_id" text;--> statement-breakpoint
ALTER TABLE "group_orders" ADD COLUMN IF NOT EXISTS "preview_confirmation_id" text;--> statement-breakpoint
ALTER TABLE "group_orders" ADD COLUMN IF NOT EXISTS "preview_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "group_order_items" ADD COLUMN IF NOT EXISTS "participant_user_id" text;--> statement-breakpoint
ALTER TABLE "group_order_items" ADD COLUMN IF NOT EXISTS "participant_key" text;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "group_order_items_participant_idx" ON "group_order_items" USING btree ("participant_user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "group_order_items_key_idx" ON "group_order_items" USING btree ("participant_key");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "group_participants" (
	"id" text PRIMARY KEY NOT NULL,
	"group_order_id" text NOT NULL,
	"participant_key" text NOT NULL,
	"participant_user_id" text,
	"participant_name" text NOT NULL,
	"diet" text NOT NULL,
	"allergens" text[] DEFAULT '{}'::text[] NOT NULL,
	"token_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "group_participants" ADD CONSTRAINT "group_participants_group_order_id_group_orders_id_fk" FOREIGN KEY ("group_order_id") REFERENCES "public"."group_orders"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "group_participants_group_key_idx" ON "group_participants" USING btree ("group_order_id","participant_key");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "group_participants_token_idx" ON "group_participants" USING btree ("token_hash");
