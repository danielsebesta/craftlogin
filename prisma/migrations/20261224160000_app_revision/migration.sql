-- An approval names the revision the administrator saw, so a later edit cannot inherit it.
ALTER TABLE "App" ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 0;
