-- Every existing tenant gets a MANAGER role row (new tenants get it from the RoleName list).
INSERT INTO "Role" ("id", "tenantId", "name")
SELECT gen_random_uuid(), t."id", 'MANAGER'
FROM "Tenant" t
ON CONFLICT ("tenantId", "name") DO NOTHING;
