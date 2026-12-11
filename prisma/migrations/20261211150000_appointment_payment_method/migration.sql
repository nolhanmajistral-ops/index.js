-- Moyen de paiement d'un rendez-vous réalisé (choisi à la confirmation « Venu »).
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'TWINT', 'CARD', 'OTHER');
ALTER TABLE "Appointment" ADD COLUMN "paymentMethod" "PaymentMethod";
