-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "brand" TEXT,
ADD COLUMN     "shortDescription" TEXT,
ADD COLUMN     "specs" JSONB,
ADD COLUMN     "warranty" TEXT;
