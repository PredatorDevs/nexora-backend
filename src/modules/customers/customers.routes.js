import { Router } from 'express';
import { authenticate } from '../../core/middleware/authenticate.js';
import { authorizeCompany } from '../../core/middleware/authorize.js';
import { validate } from '../../core/middleware/validate.js';
import { createCustomersController } from './customers.controller.js';
import {
  createCustomerBody, createCustomerContactBody, customerContactParams, customerContactsListQuery,
  customerIdParams, customersListQuery, setPrimaryCustomerContactBody, updateCustomerBody,
  updateCustomerContactBody, updateCustomerContactStatusBody, updateCustomerStatusBody,
} from './customers.schemas.js';

export function createCustomersRouter(service, auditService) {
  const router = Router();
  const controller = createCustomersController(service, auditService);
  router.use(authenticate);
  router.get('/', authorizeCompany('customers.read'), validate({ query: customersListQuery }), controller.list);
  router.get('/final-consumer', authorizeCompany('customers.read'), controller.finalConsumer);
  router.get('/:customerId', authorizeCompany('customers.read'), validate({ params: customerIdParams }), controller.get);
  router.post('/', authorizeCompany('customers.create'), validate({ body: createCustomerBody }), controller.create);
  router.put('/:customerId', authorizeCompany('customers.update'), validate({ params: customerIdParams, body: updateCustomerBody }), controller.update);
  router.patch('/:customerId/status', authorizeCompany('customers.change_status'), validate({ params: customerIdParams, body: updateCustomerStatusBody }), controller.changeStatus);
  router.get('/:customerId/contacts', authorizeCompany('customer_contacts.read'), validate({ params: customerIdParams, query: customerContactsListQuery }), controller.listContacts);
  router.get('/:customerId/contacts/:contactId', authorizeCompany('customer_contacts.read'), validate({ params: customerContactParams }), controller.getContact);
  router.post('/:customerId/contacts', authorizeCompany('customer_contacts.create'), validate({ params: customerIdParams, body: createCustomerContactBody }), controller.createContact);
  router.put('/:customerId/contacts/:contactId', authorizeCompany('customer_contacts.update'), validate({ params: customerContactParams, body: updateCustomerContactBody }), controller.updateContact);
  router.patch('/:customerId/contacts/:contactId/status', authorizeCompany('customer_contacts.change_status'), validate({ params: customerContactParams, body: updateCustomerContactStatusBody }), controller.changeContactStatus);
  router.patch('/:customerId/contacts/:contactId/primary', authorizeCompany('customer_contacts.update'), validate({ params: customerContactParams, body: setPrimaryCustomerContactBody }), controller.setPrimaryContact);
  return router;
}
