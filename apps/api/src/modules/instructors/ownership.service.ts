import { HttpStatus, Injectable } from '@nestjs/common';
import { Course, RoleName } from '@prisma/client';
import { ApiErrorCode } from '@coursatak/api-contracts';
import { AssistantPermission } from '@coursatak/shared-types';
import { DomainException } from '../../common/exceptions/domain.exception';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { PrismaService } from '../../database/prisma.service';

/**
 * Central resource-ownership and delegated-assistant permission authority.
 * Enforces that instructors and assistants can never cross tenant/instructor boundaries.
 */
@Injectable()
export class OwnershipService {
  constructor(private readonly prisma: PrismaService) {}

  isAdmin(actor: AuthenticatedUser): boolean {
    return actor.roles.includes(RoleName.SUPER_ADMIN) || actor.roles.includes(RoleName.ADMIN);
  }

  async assertCanManageInstructorResources(
    actor: AuthenticatedUser,
    instructorId: string,
    requiredAssistantPermission?: AssistantPermission,
  ): Promise<void> {
    if (this.isAdmin(actor)) {
      return;
    }

    if (actor.roles.includes(RoleName.INSTRUCTOR) && actor.instructorId === instructorId) {
      return;
    }

    if (actor.roles.includes(RoleName.ASSISTANT) && requiredAssistantPermission) {
      const delegation = await this.prisma.instructorAssistant.findUnique({
        where: {
          instructorId_assistantUserId: {
            instructorId,
            assistantUserId: actor.id,
          },
        },
      });
      if (delegation && delegation.isActive) {
        const perms = Array.isArray(delegation.permissions) ? (delegation.permissions as string[]) : [];
        if (perms.includes(requiredAssistantPermission)) {
          return;
        }
      }
    }

    throw new DomainException(ApiErrorCode.AUTH_FORBIDDEN_OWNERSHIP, HttpStatus.FORBIDDEN);
  }

  async assertCanManageCourse(
    actor: AuthenticatedUser,
    courseId: string,
    requiredAssistantPermission?: AssistantPermission,
  ): Promise<Course> {
    const course = await this.prisma.course.findFirst({
      where: { id: courseId, deletedAt: null },
    });
    if (!course) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    await this.assertCanManageInstructorResources(
      actor,
      course.instructorId,
      requiredAssistantPermission,
    );
    return course;
  }

  async resolveAllowedInstructorIdsForRead(
    actor: AuthenticatedUser,
    requiredAssistantPermission?: AssistantPermission,
  ): Promise<string[] | 'ALL'> {
    if (this.isAdmin(actor)) {
      return 'ALL';
    }

    const allowed = new Set<string>();
    if (actor.roles.includes(RoleName.INSTRUCTOR) && actor.instructorId) {
      allowed.add(actor.instructorId);
    }

    if (actor.roles.includes(RoleName.ASSISTANT)) {
      const delegations = await this.prisma.instructorAssistant.findMany({
        where: { assistantUserId: actor.id, isActive: true },
      });
      for (const d of delegations) {
        const perms = Array.isArray(d.permissions) ? (d.permissions as string[]) : [];
        if (!requiredAssistantPermission || perms.includes(requiredAssistantPermission)) {
          allowed.add(d.instructorId);
        }
      }
    }

    return Array.from(allowed);
  }
}
