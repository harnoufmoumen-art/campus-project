/* eslint-disable no-console */
import { randomBytes } from 'node:crypto';
import { PrismaClient, RoleName, Severity, NotificationEvent, Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { DEFAULT_NOTIFICATION_RULES } from '../src/modules/notifications/default-rules';

const prisma = new PrismaClient();
const TENANT_SLUG = 'demo-university';
export const DEMO_PASSWORD = 'Passw0rd!';

const qr = () => `R${randomBytes(8).toString('base64url').replace(/[-_]/g, 'x').toUpperCase()}`;
const tr = (ar: string, fr: string, en: string) => ({ ar, fr, en });

const MANAGER_EMAIL = 'manager@campus.local';

/** Adds the demo MANAGER account to an already-seeded demo tenant (hosted deploys seeded before the role existed). */
async function ensureDemoManager() {
  const tenant = await prisma.tenant.findUnique({ where: { slug: TENANT_SLUG } });
  if (!tenant || (await prisma.user.findFirst({ where: { tenantId: tenant.id, email: MANAGER_EMAIL } }))) return;
  const role =
    (await prisma.role.findFirst({ where: { tenantId: tenant.id, name: 'MANAGER' } })) ??
    (await prisma.role.create({ data: { tenantId: tenant.id, name: 'MANAGER' } }));
  await prisma.user.create({
    data: {
      tenantId: tenant.id,
      email: MANAGER_EMAIL,
      fullName: 'Rania Meziane',
      roleId: role.id,
      preferredLanguage: 'fr',
      passwordHash: await bcrypt.hash(DEMO_PASSWORD, 10),
    },
  });
  console.log(`Added demo manager ${MANAGER_EMAIL}`);
}

async function main() {
  // Hosted deploys run the seed on every start: only seed a fresh, empty database there.
  if (process.env.SEED_ONLY_IF_EMPTY === 'true' && (await prisma.tenant.count()) > 0) {
    console.log('Seed skipped: database already has data.');
    await ensureDemoManager();
    return;
  }
  // Idempotent: wipe the demo tenant (cascades to every tenant-scoped row) and rebuild it.
  await prisma.tenant.deleteMany({ where: { slug: TENANT_SLUG } });

  const tenant = await prisma.tenant.create({
    data: {
      slug: TENANT_SLUG,
      name: 'Université de Démonstration',
      defaultLanguage: 'fr',
      timezone: 'Africa/Algiers',
      settings: { autoCloseHours: 48, slaWarningPct: 75 },
    },
  });
  const tenantId = tenant.id;

  // ── Roles ──
  const roles = Object.fromEntries(
    await Promise.all(
      Object.values(RoleName).map(async (name) => [
        name,
        await prisma.role.create({ data: { tenantId, name } }),
      ]),
    ),
  ) as Record<RoleName, { id: string }>;

  // ── Locations: 1 campus, 3 buildings, 20 rooms ──
  const campus = await prisma.campus.create({
    data: {
      tenantId,
      code: 'MAIN',
      name: tr('الحرم الرئيسي', 'Campus principal', 'Main campus'),
      address: 'Route de l’Université, Alger',
    },
  });

  const buildingSpecs = [
    { code: 'A', name: tr('مبنى العلوم', 'Bâtiment des sciences', 'Science building'), rooms: 7 },
    { code: 'B', name: tr('مبنى الآداب', 'Bâtiment des lettres', 'Humanities building'), rooms: 7 },
    { code: 'C', name: tr('المكتبة المركزية', 'Bibliothèque centrale', 'Central library'), rooms: 6 },
  ];
  const roomKinds = [
    tr('قاعة محاضرات', 'Amphithéâtre', 'Lecture hall'),
    tr('مخبر', 'Laboratoire', 'Laboratory'),
    tr('قاعة دراسة', 'Salle de TD', 'Tutorial room'),
    tr('مكتب', 'Bureau', 'Office'),
    tr('دورة مياه', 'Sanitaires', 'Restrooms'),
  ];

  const buildings: { id: string; code: string }[] = [];
  const rooms: { id: string; code: string; qrCode: string; buildingId: string }[] = [];
  for (const spec of buildingSpecs) {
    const building = await prisma.building.create({
      data: { tenantId, campusId: campus.id, code: spec.code, name: spec.name },
    });
    buildings.push(building);
    const floors = await Promise.all(
      [0, 1].map((level) =>
        prisma.floor.create({
          data: {
            tenantId,
            buildingId: building.id,
            level,
            name: level === 0 ? tr('الطابق الأرضي', 'Rez-de-chaussée', 'Ground floor') : tr('الطابق الأول', '1er étage', '1st floor'),
          },
        }),
      ),
    );
    for (let i = 0; i < spec.rooms; i++) {
      const floor = floors[i < Math.ceil(spec.rooms / 2) ? 0 : 1];
      const kind = roomKinds[i % roomKinds.length];
      const code = `${spec.code}${floor.level}${String(i + 1).padStart(2, '0')}`;
      const room = await prisma.room.create({
        data: {
          tenantId,
          campusId: campus.id,
          buildingId: building.id,
          floorId: floor.id,
          code,
          name: tr(`${kind.ar} ${code}`, `${kind.fr} ${code}`, `${kind.en} ${code}`),
          qrCode: qr(),
        },
      });
      rooms.push(room);
    }
  }

  // A couple of assets so QR scans show equipment.
  await prisma.asset.createMany({
    data: [
      { tenantId, roomId: rooms[0].id, code: 'AC-A001', name: tr('مكيف هواء', 'Climatiseur', 'Air conditioner'), type: 'HVAC' },
      { tenantId, roomId: rooms[1].id, code: 'PRJ-A002', name: tr('جهاز عرض', 'Vidéoprojecteur', 'Projector'), type: 'IT' },
      { tenantId, roomId: rooms[7].id, code: 'AC-B001', name: tr('مكيف هواء', 'Climatiseur', 'Air conditioner'), type: 'HVAC' },
    ],
  });

  // ── Categories ──
  const categorySpecs: [string, ReturnType<typeof tr>, Severity, string][] = [
    ['ELECTRICAL', tr('كهرباء', 'Électricité', 'Electrical'), 'HIGH', 'bolt'],
    ['PLUMBING', tr('سباكة', 'Plomberie', 'Plumbing'), 'MEDIUM', 'droplet'],
    ['HVAC', tr('تدفئة وتكييف', 'Chauffage et climatisation', 'Heating & air conditioning'), 'MEDIUM', 'thermometer'],
    ['CARPENTRY', tr('نجارة وأثاث', 'Menuiserie et mobilier', 'Carpentry & furniture'), 'LOW', 'hammer'],
    ['IT', tr('معلوماتية وشبكات', 'Informatique et réseau', 'IT & network'), 'MEDIUM', 'wifi'],
    ['CLEANING', tr('تنظيف', 'Nettoyage', 'Cleaning'), 'LOW', 'broom'],
    ['SAFETY', tr('سلامة وأمن', 'Sécurité', 'Safety & security'), 'CRITICAL', 'shield'],
    ['OTHER', tr('أخرى', 'Autre', 'Other'), 'LOW', 'dots'],
  ];
  const categories: Record<string, { id: string }> = {};
  for (const [code, name, defaultSeverity, icon] of categorySpecs) {
    categories[code] = await prisma.category.create({ data: { tenantId, code, name, defaultSeverity, icon } });
  }

  // ── SLA policies: one fallback per severity + a stricter one for electrical ──
  const sla: [Severity, number, number][] = [
    ['LOW', 480, 4320],
    ['MEDIUM', 120, 1440],
    ['HIGH', 60, 480],
    ['CRITICAL', 15, 120],
  ];
  await prisma.sLAPolicy.createMany({
    data: [
      ...sla.map(([severity, responseMinutes, resolutionMinutes]) => ({
        tenantId,
        name: `Default ${severity}`,
        severity,
        responseMinutes,
        resolutionMinutes,
      })),
      {
        tenantId,
        name: 'Electrical HIGH',
        severity: 'HIGH' as Severity,
        categoryId: categories.ELECTRICAL.id,
        responseMinutes: 30,
        resolutionMinutes: 240,
      },
    ],
  });

  // ── Notification rules ──
  await prisma.notificationRule.createMany({
    data: Object.entries(DEFAULT_NOTIFICATION_RULES).map(([event, rule]) => ({
      tenantId,
      event: event as NotificationEvent,
      channels: rule.channels,
      recipients: rule.recipients,
    })),
  });

  // ── Users: one per role + 3 technicians ──
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const mkUser = (data: Omit<Prisma.UserUncheckedCreateInput, 'tenantId' | 'passwordHash'>) =>
    prisma.user.create({ data: { tenantId, passwordHash, ...data } });

  const team = await prisma.team.create({ data: { tenantId, name: 'Équipe technique', campusId: campus.id } });

  await mkUser({ email: 'superadmin@campus.local', fullName: 'Super Admin', roleId: roles.SUPER_ADMIN.id, preferredLanguage: 'en' });
  await mkUser({ email: 'admin@campus.local', fullName: 'Amina Benali', roleId: roles.ADMIN.id, preferredLanguage: 'fr' });
  await mkUser({ email: MANAGER_EMAIL, fullName: 'Rania Meziane', roleId: roles.MANAGER.id, preferredLanguage: 'fr' });
  const supervisor = await mkUser({
    email: 'supervisor@campus.local',
    fullName: 'Karim Haddad',
    roleId: roles.SUPERVISOR.id,
    preferredLanguage: 'ar',
    digitStyle: 'ARAB',
    campusId: campus.id,
  });
  await prisma.team.update({ where: { id: team.id }, data: { supervisorId: supervisor.id } });

  const techs = [
    { email: 'tech.electric@campus.local', fullName: 'Yacine Mansouri', skills: [['ELECTRICAL', 5], ['IT', 3]], building: 0, lang: 'ar' },
    { email: 'tech.plumbing@campus.local', fullName: 'Sofiane Kaci', skills: [['PLUMBING', 5], ['CARPENTRY', 3]], building: 1, lang: 'fr' },
    { email: 'tech.hvac@campus.local', fullName: 'Nadia Cherif', skills: [['HVAC', 4], ['ELECTRICAL', 3], ['CLEANING', 2], ['SAFETY', 3], ['OTHER', 2]], building: 2, lang: 'fr' },
  ] as const;

  const now = new Date();
  for (const t of techs) {
    const user = await mkUser({
      email: t.email,
      fullName: t.fullName,
      roleId: roles.TECHNICIAN.id,
      preferredLanguage: t.lang,
      teamId: team.id,
      campusId: campus.id,
      primaryBuildingId: buildings[t.building].id,
    });
    await prisma.technicianSkill.createMany({
      data: t.skills.map(([code, level]) => ({ tenantId, userId: user.id, categoryId: categories[code].id, level })),
    });
    // Demo shifts: 07:00–19:00 every day from 7 days ago to 30 days ahead (UTC).
    const shifts = [];
    for (let d = -7; d <= 30; d++) {
      const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + d));
      shifts.push({
        tenantId,
        userId: user.id,
        startsAt: new Date(day.getTime() + 7 * 3600_000),
        endsAt: new Date(day.getTime() + 19 * 3600_000),
      });
    }
    await prisma.shift.createMany({ data: shifts });
  }

  await mkUser({ email: 'reporter@campus.local', fullName: 'Lina Saadi', roleId: roles.REPORTER.id, preferredLanguage: 'ar' });
  await mkUser({ email: 'reporter.fr@campus.local', fullName: 'Hugo Martin', roleId: roles.REPORTER.id, preferredLanguage: 'fr' });

  console.log('\nSeed complete ✔');
  console.log(`Tenant: ${TENANT_SLUG}   Password for every demo user: ${DEMO_PASSWORD}`);
  console.log('Users: superadmin@ admin@ manager@ supervisor@ tech.electric@ tech.plumbing@ tech.hvac@ reporter@ reporter.fr@ (campus.local)');
  console.log(`Sample room QR codes: ${rooms.slice(0, 3).map((r) => `${r.code}=${r.qrCode}`).join(', ')}\n`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
