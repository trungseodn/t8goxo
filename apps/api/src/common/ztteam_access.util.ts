import { PrismaService } from '../prisma/prisma.service';

/**
 * ZTTeam: Phân quyền truy cập tài sản (BM, Fanpage, Website).
 * - ADMIN: thấy và quản lý TOÀN BỘ tài sản của mọi Admin khác.
 * - Các role còn lại: chỉ thấy tài sản do chính mình sở hữu.
 */
export async function ztteam_isAdmin(prisma: PrismaService, userId?: string | null): Promise<boolean> {
  if (!userId) return false;
  const user = await prisma.ztteam_users.findUnique({ where: { id: userId }, select: { role: true } });
  return user?.role === 'ADMIN';
}

/** Điều kiện lọc theo chủ sở hữu: {} cho ADMIN, { owner_user_id } cho user thường */
export async function ztteam_ownerScope(prisma: PrismaService, userId: string): Promise<{ owner_user_id?: string }> {
  return (await ztteam_isAdmin(prisma, userId)) ? {} : { owner_user_id: userId };
}

/** Kiểm tra user có quyền trên tài sản thuộc ownerUserId hay không */
export async function ztteam_canAccessOwner(prisma: PrismaService, userId: string, ownerUserId?: string | null): Promise<boolean> {
  if (ownerUserId && ownerUserId === userId) return true;
  return ztteam_isAdmin(prisma, userId);
}
