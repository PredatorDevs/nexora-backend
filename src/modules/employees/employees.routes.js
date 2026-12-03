import { Router } from 'express';
import { authenticate } from '../../core/middleware/authenticate.js';
import { authorizeCompany } from '../../core/middleware/authorize.js';
import { validate } from '../../core/middleware/validate.js';
import { createEmployeesController } from './employees.controller.js';
import { createEmployeeBody, employeeIdParams, employeesListQuery, updateEmployeeBody, updateEmployeeStatusBody } from './employees.schemas.js';

export function createEmployeesRouter(service, auditService) {
  const router = Router();
  const controller = createEmployeesController(service, auditService);
  router.use(authenticate);
  router.get('/', authorizeCompany('employees.read'), validate({ query: employeesListQuery }), controller.list);
  router.get('/:id', authorizeCompany('employees.read'), validate({ params: employeeIdParams }), controller.get);
  router.post('/', authorizeCompany('employees.create'), validate({ body: createEmployeeBody }), controller.create);
  router.put('/:id', authorizeCompany('employees.update'), validate({ params: employeeIdParams, body: updateEmployeeBody }), controller.update);
  router.patch('/:id/status', authorizeCompany('employees.change_status'), validate({ params: employeeIdParams, body: updateEmployeeStatusBody }), controller.changeStatus);
  return router;
}
