-- Statut choisi par l'utilisateur : prioritaire sur les statuts importés de Planity.
ALTER TABLE "Appointment" ADD COLUMN "statusSetManuallyAt" TIMESTAMP(3);
