import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../../prisma/prisma.service';
import { AuthedRequest, me } from './session';

/** ¿El usuario es dueño de la empresa o tiene una membresía activa en ella? */
export async function hasCompanyAccess(
  prisma: PrismaService,
  userId: number,
  companyId: number | null | undefined,
): Promise<boolean> {
  if (!companyId) return false;
  const [company, member] = await Promise.all([
    prisma.company.findUnique({
      where: { id: companyId },
      select: { owner_user_id: true },
    }),
    prisma.userCompanyMembership.findFirst({
      where: { user_id: userId, company_id: companyId, is_active: true },
      select: { id: true },
    }),
  ]);
  return company?.owner_user_id === userId || !!member;
}

export async function assertCompanyAccess(
  prisma: PrismaService,
  req: AuthedRequest,
  companyId: number | null | undefined,
  message = 'No tienes acceso a esta empresa',
) {
  if (!(await hasCompanyAccess(prisma, me(req), companyId)))
    throw new ForbiddenException(message);
}

/** Empresa de una sucursal. */
export async function branchCompanyId(prisma: PrismaService, branchId: number) {
  const b = await prisma.companyBranch.findUnique({
    where: { id: branchId },
    select: { company_id: true },
  });
  return b?.company_id ?? null;
}

/**
 * Cita: pueden verla/tocarla el cliente, el profesional, el personal asignado y quien tenga acceso a la empresa
 * de ese personal. Regresa las partes para comprobaciones extra (por ejemplo, que solo el cliente califique).
 */
export async function assertReservationAccess(
  prisma: PrismaService,
  req: AuthedRequest,
  reservationId: number,
) {
  const r = await prisma.reservation.findUnique({
    where: { id: reservationId },
    select: {
      issuer_id: true,
      receiver_id: true,
      personnel: { select: { user_id: true, company_id: true } },
    },
  });
  if (!r) throw new NotFoundException('Cita no encontrada');
  const uid = me(req);
  const direct = [r.issuer_id, r.receiver_id, r.personnel?.user_id].some(
    (id) => id === uid,
  );
  if (
    !direct &&
    !(await hasCompanyAccess(prisma, uid, r.personnel?.company_id))
  )
    throw new ForbiddenException('No tienes acceso a esta cita');
  return r;
}

/** Propuesta: solo quien la envía o quien la recibe. */
export async function assertProposalAccess(
  prisma: PrismaService,
  req: AuthedRequest,
  proposalId: number,
) {
  const p = await prisma.jobProposal.findUnique({
    where: { id: proposalId },
    select: { issuer_id: true, receiver_id: true },
  });
  if (!p) throw new NotFoundException('Propuesta no encontrada');
  const uid = me(req);
  if (p.issuer_id !== uid && p.receiver_id !== uid)
    throw new ForbiddenException('No tienes acceso a esta propuesta');
  return p;
}
