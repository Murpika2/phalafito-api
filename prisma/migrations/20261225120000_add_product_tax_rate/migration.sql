-- IVA por producto: 19 (con IVA) o 0 (sin IVA). Los productos existentes quedan en 19.
ALTER TABLE "Product" ADD COLUMN "taxRate" DECIMAL(5,2) NOT NULL DEFAULT 19;

-- Categorías de Phalafito
INSERT INTO "Category" ("name") VALUES ('Eléctricos'), ('Solares') ON CONFLICT ("name") DO NOTHING;
