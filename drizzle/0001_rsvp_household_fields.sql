ALTER TABLE `guests` ADD `added_by_household` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `household_responses` ADD `allergy_consent_at` text;