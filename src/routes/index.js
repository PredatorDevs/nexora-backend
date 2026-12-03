import { sendSuccess } from '../core/http/responses.js';
import { createAuthRouter } from '../modules/auth/auth.routes.js';
import { createUsersRouter } from '../modules/users/users.routes.js';
import { createRolesRouter } from '../modules/roles/roles.routes.js';
import { createPermissionsRouter } from '../modules/permissions/permissions.routes.js';
import { createSessionsRouter } from '../modules/sessions/sessions.routes.js';
import { createAuditRouter } from '../modules/audit/audit.routes.js';
import { createEntityChangeRouter } from '../modules/entity-changes/entity-change.routes.js';
import { createAddressDictionariesRouter } from '../modules/address-dictionaries/address-dictionaries.routes.js';
import { createEconomicActivitiesRouter } from '../modules/economic-activities/economic-activities.routes.js';
import { createMeasurementUnitsRouter } from '../modules/measurement-units/measurement-units.routes.js';
import { createCompaniesRouter } from '../modules/companies/companies.routes.js';
import { createCompanyAccessRouter } from '../modules/company-access/company-access.routes.js';
import { createBranchesRouter } from '../modules/branches/branches.routes.js';
import { createWarehouseCategoriesRouter } from '../modules/warehouse-categories/warehouse-categories.routes.js';
import { createWarehousesRouter } from '../modules/warehouses/warehouses.routes.js';
import { createEmployeesRouter } from '../modules/employees/employees.routes.js';
import { createCustomersRouter } from '../modules/customers/customers.routes.js';
import { createPriceListsRouter } from '../modules/pricing/price-lists.routes.js';
import { createProductPricesRouter } from '../modules/pricing/product-prices.routes.js';
import { createPointsOfSaleRouter, createSalesSettingsRouter } from '../modules/sales-config/sales-config.routes.js';
import { createSalesQuotationsRouter } from '../modules/sales-quotations/sales-quotations.routes.js';
import { createSalesRouter } from '../modules/sales/sales.routes.js';
import { createVehiclesRouter } from '../modules/vehicles/vehicles.routes.js';
import { createLocationsRouter } from '../modules/locations/locations.routes.js';
import { createSuppliersRouter } from '../modules/suppliers/suppliers.routes.js';
import { createBrandsRouter } from '../modules/brands/brands.routes.js';
import { createProductCategoriesRouter } from '../modules/product-categories/product-categories.routes.js';
import { createProductUnitsRouter } from '../modules/product-units/product-units.routes.js';
import { createProductsRouter } from '../modules/products/products.routes.js';
import { createProductImagesRouter } from '../modules/product-images/product-images.routes.js';
import { createPurchaseRequestsRouter } from '../modules/purchase-requests/purchase-requests.routes.js';
import { createExpenseTypesRouter } from '../modules/expense-types/expense-types.routes.js';
import { createPurchaseQuotationsRouter } from '../modules/purchase-quotations/purchase-quotations.routes.js';
import { createPurchaseOrdersRouter } from '../modules/purchase-orders/purchase-orders.routes.js';
import { createPurchasesRouter } from '../modules/purchases/purchases.routes.js';
import { createRetaceosRouter } from '../modules/retaceos/retaceos.routes.js';
import { createInventoryRouter } from '../modules/inventory/inventory.routes.js';
import { createInventoryTransfersRouter } from '../modules/inventory-transfers/inventory-transfers.routes.js';
import { createInventoryAdjustmentsRouter } from '../modules/inventory-adjustments/inventory-adjustments.routes.js';
import { createFilesRouter } from '../modules/files/files.routes.js';
import {
  createCompanyInvitationsManagementRouter,
  createCompanyInvitationsPublicRouter,
} from '../modules/company-invitations/company-invitations.routes.js';

export function registerRoutes(app) {
  app.get('/api/v1/health', (_request, response) => {
    return sendSuccess(response, { status: 'ok' });
  });

  if (app.locals.services.auth) {
    app.use(
      '/api/v1/auth',
      createAuthRouter({
        authService: app.locals.services.auth,
        rbacService: app.locals.services.rbac,
        auditService: app.locals.services.audit,
        settings: app.locals.settings,
      }),
    );
    app.use(
      '/api/v1/users',
      createUsersRouter(app.locals.services.users, app.locals.services.audit),
    );
    app.use(
      '/api/v1/roles',
      createRolesRouter(app.locals.services.roles, app.locals.services.audit),
    );
    app.use(
      '/api/v1/permissions',
      createPermissionsRouter(app.locals.services.permissions),
    );
    app.use(
      '/api/v1/sessions',
      createSessionsRouter(
        app.locals.services.sessions,
        app.locals.services.audit,
      ),
    );
    if (app.locals.services.addressDictionaries) {
      app.use(
        '/api/v1/address-dictionaries',
        createAddressDictionariesRouter(
          app.locals.services.addressDictionaries,
        ),
      );
    }
    if (app.locals.services.economicActivities) {
      app.use(
        '/api/v1/economic-activities',
        createEconomicActivitiesRouter(app.locals.services.economicActivities),
      );
    }
    if (app.locals.services.measurementUnits) {
      app.use(
        '/api/v1/measurement-units',
        createMeasurementUnitsRouter(app.locals.services.measurementUnits),
      );
    }
    if (app.locals.services.companies) {
      app.use(
        '/api/v1/companies',
        createCompaniesRouter(
          app.locals.services.companies,
          app.locals.services.audit,
        ),
      );
    }
    if (app.locals.services.companyAccess) {
      app.use(
        '/api/v1/companies',
        createCompanyAccessRouter(
          app.locals.services.companyAccess,
          app.locals.services.audit,
        ),
      );
    }
    if (app.locals.services.branches) {
      app.use(
        '/api/v1/branches',
        createBranchesRouter(
          app.locals.services.branches,
          app.locals.services.audit,
        ),
      );
    }
    if (app.locals.services.warehouseCategories) {
      app.use(
        '/api/v1/warehouse-categories',
        createWarehouseCategoriesRouter(
          app.locals.services.warehouseCategories,
          app.locals.services.audit,
        ),
      );
    }
    if (app.locals.services.warehouses) {
      app.use(
        '/api/v1/warehouses',
        createWarehousesRouter(
          app.locals.services.warehouses,
          app.locals.services.audit,
        ),
      );
    }
    if (app.locals.services.employees) {
      app.use('/api/v1/employees', createEmployeesRouter(app.locals.services.employees, app.locals.services.audit));
    }
    if (app.locals.services.customers) {
      app.use('/api/v1/customers', createCustomersRouter(app.locals.services.customers, app.locals.services.audit));
    }
    if (app.locals.services.priceLists) {
      app.use('/api/v1/price-lists', createPriceListsRouter(app.locals.services.priceLists, app.locals.services.audit));
    }
    if (app.locals.services.productPrices) {
      app.use('/api/v1/product-prices', createProductPricesRouter(app.locals.services.productPrices, app.locals.services.audit));
    }
    if (app.locals.services.salesSettings) {
      app.use('/api/v1/sales-settings', createSalesSettingsRouter(app.locals.services.salesSettings, app.locals.services.audit));
    }
    if (app.locals.services.sales) {
      app.use('/api/v1/sales', createSalesRouter(app.locals.services.sales, app.locals.services.audit));
    }
    if (app.locals.services.salesQuotations) {
      app.use('/api/v1/sales-quotations', createSalesQuotationsRouter(app.locals.services.salesQuotations, app.locals.services.audit));
    }
    if (app.locals.services.pointsOfSale) {
      app.use('/api/v1/points-of-sale', createPointsOfSaleRouter(app.locals.services.pointsOfSale, app.locals.services.audit));
    }
    if (app.locals.services.vehicles) {
      app.use('/api/v1/vehicles', createVehiclesRouter(app.locals.services.vehicles, app.locals.services.audit));
    }
    if (app.locals.services.locations) {
      app.use(
        '/api/v1/locations',
        createLocationsRouter(
          app.locals.services.locations,
          app.locals.services.audit,
        ),
      );
    }
    if (app.locals.services.suppliers) {
      app.use(
        '/api/v1/suppliers',
        createSuppliersRouter(
          app.locals.services.suppliers,
          app.locals.services.audit,
        ),
      );
    }
    if (app.locals.services.brands)
      app.use(
        '/api/v1/brands',
        createBrandsRouter(
          app.locals.services.brands,
          app.locals.services.audit,
        ),
      );
    if (app.locals.services.productCategories)
      app.use(
        '/api/v1/product-categories',
        createProductCategoriesRouter(
          app.locals.services.productCategories,
          app.locals.services.audit,
        ),
      );
    if (app.locals.services.productUnits)
      app.use(
        '/api/v1/product-units',
        createProductUnitsRouter(
          app.locals.services.productUnits,
          app.locals.services.audit,
        ),
      );
    if (app.locals.services.products)
      app.use(
        '/api/v1/products',
        createProductsRouter(
          app.locals.services.products,
          app.locals.services.audit,
        ),
      );
    if (app.locals.services.productImages)
      app.use(
        '/api/v1/products/:productId/images',
        createProductImagesRouter(
          app.locals.services.productImages,
          app.locals.services.audit,
        ),
      );
    if (app.locals.services.purchaseRequests)
      app.use(
        '/api/v1/purchase-requests',
        createPurchaseRequestsRouter(
          app.locals.services.purchaseRequests,
          app.locals.services.audit,
        ),
      );
    if (app.locals.services.expenseTypes)
      app.use(
        '/api/v1/expense-types',
        createExpenseTypesRouter(
          app.locals.services.expenseTypes,
          app.locals.services.audit,
        ),
      );
    if (app.locals.services.purchaseQuotations)
      app.use(
        '/api/v1/purchase-quotations',
        createPurchaseQuotationsRouter(
          app.locals.services.purchaseQuotations,
          app.locals.services.audit,
        ),
      );
    if (app.locals.services.purchaseOrders)
      app.use(
        '/api/v1/purchase-orders',
        createPurchaseOrdersRouter(
          app.locals.services.purchaseOrders,
          app.locals.services.audit,
        ),
      );
    if (app.locals.services.purchases)
      app.use(
        '/api/v1/purchases',
        createPurchasesRouter(
          app.locals.services.purchases,
          app.locals.services.audit,
        ),
      );
    if (app.locals.services.retaceos)
      app.use(
        '/api/v1/retaceos',
        createRetaceosRouter(
          app.locals.services.retaceos,
          app.locals.services.audit,
        ),
      );
    if (app.locals.services.inventory)
      app.use(
        '/api/v1/inventory',
        createInventoryRouter(
          app.locals.services.inventory,
          app.locals.services.audit,
        ),
      );
    if (app.locals.services.inventoryTransfers)
      app.use(
        '/api/v1/inventory-transfers',
        createInventoryTransfersRouter(
          app.locals.services.inventoryTransfers,
          app.locals.services.audit,
        ),
      );
    if (app.locals.services.inventoryAdjustments)
      app.use(
        '/api/v1/inventory-adjustments',
        createInventoryAdjustmentsRouter(
          app.locals.services.inventoryAdjustments,
          app.locals.services.audit,
        ),
      );
    if (app.locals.services.files)
      app.use('/api/v1/files', createFilesRouter(app.locals.services.files));
    if (app.locals.services.companyInvitations) {
      app.use(
        '/api/v1/companies',
        createCompanyInvitationsManagementRouter(
          app.locals.services.companyInvitations,
          app.locals.services.audit,
        ),
      );
      app.use(
        '/api/v1/invitations',
        createCompanyInvitationsPublicRouter(
          app.locals.services.companyInvitations,
          app.locals.services.audit,
        ),
      );
    }
    if (app.locals.services.audit) {
      app.use('/api/v1/audit', createAuditRouter(app.locals.services.audit));
    }
    if (app.locals.services.entityChanges) {
      app.use(
        '/api/v1/entity-changes',
        createEntityChangeRouter(app.locals.services.entityChanges),
      );
    }
  }
}
