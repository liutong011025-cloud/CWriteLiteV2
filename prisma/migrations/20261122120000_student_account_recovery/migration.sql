CREATE TABLE "RecoveryEmail" (
    "userId" TEXT NOT NULL PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "email" TEXT NOT NULL,
    "verifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "AccountRecoveryToken" (
    "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "purpose" TEXT NOT NULL CHECK ("purpose" IN ('verify', 'reset')),
    "digest" TEXT NOT NULL UNIQUE,
    "email" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    PRIMARY KEY ("userId", "purpose")
);

CREATE TABLE "AccountRecoveryLimit" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "count" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "AccountRecoveryLimit_expiresAt_idx" ON "AccountRecoveryLimit"("expiresAt");
