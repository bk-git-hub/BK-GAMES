ALTER TABLE "racing_races" ADD COLUMN "start_command_id" text;--> statement-breakpoint
ALTER TABLE "racing_tables" ADD COLUMN "owner_user_id" text;--> statement-breakpoint
ALTER TABLE "racing_tables" ADD CONSTRAINT "racing_tables_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "racing_races_table_start_command_unique" ON "racing_races" USING btree ("table_id","start_command_id") WHERE "racing_races"."start_command_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "racing_tables_owner_user_unique" ON "racing_tables" USING btree ("owner_user_id") WHERE "racing_tables"."owner_user_id" is not null;