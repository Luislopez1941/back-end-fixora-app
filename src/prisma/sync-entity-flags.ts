import { Prisma, PrismaClient } from '@prisma/client';

type DbClient = PrismaClient | Prisma.TransactionClient;

/**
 * Número de empresas donde el usuario es dueño: >1 => has_multiple_companies.
 */
export async function syncUserHasMultipleCompanies(
  db: DbClient,
  userId: number,
): Promise<void> {
  const count = await db.company.count({ where: { owner_user_id: userId } });
  await db.user.update({
    where: { id: userId },
    data: { has_multiple_companies: count > 1 },
  });
}

/**
 * Número de sucursales de la empresa: >1 => has_multiple_branches.
 */
export async function syncCompanyHasMultipleBranches(
  db: DbClient,
  companyId: number,
): Promise<void> {
  const count = await db.companyBranch.count({
    where: { company_id: companyId },
  });
  await db.company.update({
    where: { id: companyId },
    data: { has_multiple_branches: count > 1 },
  });
}
