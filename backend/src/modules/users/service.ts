import {
  paginated,
  paginationArgs,
  type Pagination,
} from "../../lib/pagination.js";
import { prisma } from "../../lib/prisma.js";

export class UserService {
  async list(pagination?: Pagination) {
    if (!pagination) return prisma.user.findMany();

    const [items, total] = await Promise.all([
      prisma.user.findMany(paginationArgs(pagination)),
      prisma.user.count(),
    ]);
    return paginated(items, total, pagination);
  }

  create(data: { status?: string }) {
    return prisma.user.create({ data });
  }

  findById(id: string) {
    return prisma.user.findUnique({ where: { id } });
  }

  update(id: string, status: string) {
    return prisma.user.update({ where: { id }, data: { status } });
  }
}
