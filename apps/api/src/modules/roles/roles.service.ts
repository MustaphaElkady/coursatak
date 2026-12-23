import { Injectable } from '@nestjs/common';
import { RoleName } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class RolesService {
  constructor(private readonly prisma: PrismaService) {}

  async listAll() {
    return this.prisma.role.findMany({ orderBy: { name: 'asc' } });
  }

  async findByNameOrThrow(name: RoleName) {
    return this.prisma.role.findUniqueOrThrow({ where: { name } });
  }
}
