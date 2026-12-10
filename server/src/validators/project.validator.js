import { z } from 'zod';
import { PROJECT_STATUSES } from '../constants/project.constants.js';

export const projectParamsSchema = z.object({
  organizationId: z.string().uuid('organizationId must be a valid UUID').optional(),
  projectId: z.string().uuid('projectId must be a valid UUID')
});

export const updateProjectBodySchema = z
  .object({
    name: z
      .string({ invalid_type_error: 'Project name must be a string' })
      .trim()
      .min(1, 'Project name cannot be empty')
      .max(120, 'Project name must be at most 120 characters')
      .optional(),
    description: z
      .union([
        z
          .string({ invalid_type_error: 'Project description must be a string or null' })
          .trim()
          .max(2000, 'Project description must be at most 2000 characters'),
        z.null()
      ])
      .optional(),
    status: z
      .enum(PROJECT_STATUSES, {
        errorMap: () => ({
          message: `Project status must be one of: ${PROJECT_STATUSES.join(', ')}`
        })
      })
      .optional()
  })
  .strict()
  .refine(
    (data) =>
      data.name !== undefined ||
      data.description !== undefined ||
      data.status !== undefined,
    {
      message: 'At least one updatable field (name, description, status) must be provided'
    }
  );
