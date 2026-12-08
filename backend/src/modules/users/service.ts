import { prisma } from "../../lib/prisma.js";

export class UserService {
  list() {
    return prisma.user.findMany();
  }

  create(data: { status?: string }) {
    return prisma.user.create({ data });
  }

  findById(id: string) {
    return prisma.user.findUnique({ where: { id } });
  }
}
