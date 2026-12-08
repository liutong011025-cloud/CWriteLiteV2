CREATE TABLE "StudentRecoveryRequest" (
    "userId" TEXT NOT NULL PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "email" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending','issued','used','dismissed')),
    "codeDigest" TEXT UNIQUE,
    "codeExpiresAt" TIMESTAMP(3),
    "handledBy" TEXT
);
CREATE INDEX "StudentRecoveryRequest_status_requestedAt_idx" ON "StudentRecoveryRequest"("status","requestedAt");
