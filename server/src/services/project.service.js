import { prisma } from '../config/database.js';
import {
  ORG_PROJECT_MANAGER_ROLES,
  PROJECT_ROLES
} from '../constants/project.constants.js';
import { AppError } from '../utils/app-error.js';

const PROJECT_PUBLIC_SELECT = {
  id: true,
  organizationId: true,
  name: true,
  description: true,
  status: true,
  createdAt: true,
  updatedAt: true
};

/**
 * Create a project service bound to a Prisma client instance.
 */
export function createProjectService(db = prisma) {
  return {
    /**
     * Authorize the actor within organization/project tenant isolation and update project details atomically.
     */
    async updateProjectDetails({
      projectId,
      organizationId,
      actorUserId,
      actorOrganizationId,
      updates
    }) {
      if (organizationId && actorOrganizationId && organizationId !== actorOrganizationId) {
        throw AppError.forbidden('Token organization scope does not match the requested organization');
      }

      const scopedOrganizationId = organizationId ?? actorOrganizationId ?? null;

      return db.$transaction(async (tx) => {
        let scopedMembership = null;
        if (scopedOrganizationId) {
          scopedMembership = await tx.membership.findUnique({
            where: {
              userId_organizationId: {
                userId: actorUserId,
                organizationId: scopedOrganizationId
              }
            },
            select: { id: true, role: true }
          });

          if (!scopedMembership) {
            throw AppError.forbidden('You do not belong to this organization');
          }
        }

        const project = await tx.project.findUnique({
          where: { id: projectId },
          select: PROJECT_PUBLIC_SELECT
        });

        if (!project) {
          throw AppError.notFound('Project not found');
        }

        if (scopedOrganizationId && project.organizationId !== scopedOrganizationId) {
          throw AppError.notFound('Project not found in the specified organization');
        }

        const orgMembership = scopedMembership ?? (await tx.membership.findUnique({
          where: {
            userId_organizationId: {
              userId: actorUserId,
              organizationId: project.organizationId
            }
          },
          select: { id: true, role: true }
        }));

        if (!orgMembership) {
          throw AppError.forbidden('You do not have permission to access this project');
        }

        if (!ORG_PROJECT_MANAGER_ROLES.has(orgMembership.role)) {
          const projectMembership = await tx.projectMember.findUnique({
            where: {
              projectId_userId: {
                projectId: project.id,
                userId: actorUserId
              }
            },
            select: { id: true, role: true }
          });

          if (!projectMembership || projectMembership.role !== PROJECT_ROLES.MANAGER) {
            throw AppError.forbidden(
              'Only organization OWNER/ADMIN or project manager can update project details'
            );
          }
        }

        const data = {};
        if (updates.name !== undefined) data.name = updates.name;
        if (updates.description !== undefined) data.description = updates.description;
        if (updates.status !== undefined) data.status = updates.status;

        return tx.project.update({
          where: {
            id: project.id,
            organizationId: project.organizationId
          },
          data,
          select: PROJECT_PUBLIC_SELECT
        });
      });
    }
  };
}

export const projectService = createProjectService();
