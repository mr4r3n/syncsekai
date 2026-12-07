-- A tracker that rejects the token marks the connection: the user is told to link the account again.
ALTER TABLE "AnimeConnection" ADD COLUMN "reauthRequiredAt" TIMESTAMP(3);
