ALTER TABLE "sales" ADD COLUMN "external_ref" text;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_workspace_id_external_ref_unique" UNIQUE("workspace_id","external_ref");