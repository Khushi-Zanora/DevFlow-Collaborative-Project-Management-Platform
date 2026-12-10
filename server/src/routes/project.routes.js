import { Router } from 'express';
import { createProjectController, projectController } from '../controllers/project.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { projectParamsSchema, updateProjectBodySchema } from '../validators/project.validator.js';

/**
 * Build project router, supporting optional service injection for testing.
 */
export function createProjectRouter(service) {
  const router = Router({ mergeParams: true });
  const controller = service ? createProjectController(service) : projectController;

  router.patch(
    '/:projectId',
    authenticate,
    validate({ params: projectParamsSchema, body: updateProjectBodySchema }),
    controller.updateProject
  );

  return router;
}

export default createProjectRouter();
