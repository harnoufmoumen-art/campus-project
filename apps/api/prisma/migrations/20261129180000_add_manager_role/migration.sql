-- All-in-one operator role: report, assign and work on tickets.
-- Kept alone in its migration: a new enum value cannot be used in the transaction that adds it.
ALTER TYPE "RoleName" ADD VALUE IF NOT EXISTS 'MANAGER' AFTER 'SUPERVISOR';
