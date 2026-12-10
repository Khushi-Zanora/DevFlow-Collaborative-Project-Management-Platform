import { projectService } from '../services/project.service.js';

/**
 * Create project HTTP handlers bound to a project service.
 */
export function createProjectController(service = projectService) {
  return {
    async updateProject(req, res, next) {
      try {
        const { projectId, organizationId } = req.params;
        const { name, description, status } = req.body;

        const updatedProject = await service.updateProjectDetails({
          projectId,
          organizationId,
          actorUserId: req.user.id,
          actorOrganizationId: req.user.organizationId,
          updates: { name, description, status }
        });

        res.status(200).json({
          success: true,
          message: 'Project updated successfully',
          data: updatedProject
        });
      } catch (err) {
        next(err);
      }
    }
  };
}

export const projectController = createProjectController();
