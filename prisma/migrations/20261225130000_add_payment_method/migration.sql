-- Método de pago de cada venta
CREATE TYPE "PaymentMethod" AS ENUM ('EFECTIVO', 'TARJETA', 'NEQUI', 'DAVIPLATA', 'ADDI', 'SISTECREDITO');
ALTER TABLE "Sale" ADD COLUMN "paymentMethod" "PaymentMethod" NOT NULL DEFAULT 'EFECTIVO';
