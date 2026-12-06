-- Elder display settings, stored on the server so every device shows the same thing.
ALTER TABLE "Patient" ADD COLUMN "textSize" TEXT NOT NULL DEFAULT 'large';
ALTER TABLE "Patient" ADD COLUMN "voiceOn" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Patient" ADD COLUMN "voiceRate" TEXT NOT NULL DEFAULT 'slow';
