import { Router } from 'express';
import { authenticate } from '../../core/middleware/authenticate.js';
import { authorizeCompany } from '../../core/middleware/authorize.js';
import { validate } from '../../core/middleware/validate.js';
import { createVehiclesController } from './vehicles.controller.js';
import { createVehicleBody, vehicleIdParams, vehiclesListQuery, updateVehicleBody, updateVehicleStatusBody } from './vehicles.schemas.js';

export function createVehiclesRouter(service, auditService) {
  const router = Router();
  const controller = createVehiclesController(service, auditService);
  router.use(authenticate);
  router.get('/', authorizeCompany('vehicles.read'), validate({ query: vehiclesListQuery }), controller.list);
  router.get('/:id', authorizeCompany('vehicles.read'), validate({ params: vehicleIdParams }), controller.get);
  router.post('/', authorizeCompany('vehicles.create'), validate({ body: createVehicleBody }), controller.create);
  router.put('/:id', authorizeCompany('vehicles.update'), validate({ params: vehicleIdParams, body: updateVehicleBody }), controller.update);
  router.patch('/:id/status', authorizeCompany('vehicles.change_status'), validate({ params: vehicleIdParams, body: updateVehicleStatusBody }), controller.changeStatus);
  return router;
}
