import { createApp } from './create-app.js';
import { loadEnvironment } from './config/environment.js';
import { createLogger } from './config/logger.js';
import { initializePrisma } from './database/prisma.js';
import { runInTransaction } from './database/transaction.js';
import { createRbacRepository } from './modules/rbac/rbac.repository.js';
import { createRbacService } from './modules/rbac/rbac.service.js';
import { createAccessTokenService } from './core/security/access-token.js';
import {
  generateRefreshToken,
  hashRefreshToken,
  matchesRefreshToken,
  parseRefreshCookie,
  serializeRefreshCookie,
} from './core/security/refresh-token.js';
import { verifyPassword } from './core/security/password.js';
import { createAuthRepository } from './modules/auth/auth.repository.js';
import { createAuthService } from './modules/auth/auth.service.js';
import { hashPassword } from './core/security/password.js';
import { createUsersRepository } from './modules/users/users.repository.js';
import { createUsersService } from './modules/users/users.service.js';
import { createRolesRepository } from './modules/roles/roles.repository.js';
import { createRolesService } from './modules/roles/roles.service.js';
import { createPermissionsRepository } from './modules/permissions/permissions.repository.js';
import { createSessionsRepository } from './modules/sessions/sessions.repository.js';
import { createSessionsService } from './modules/sessions/sessions.service.js';
import { createAuditRepository } from './modules/audit/audit.repository.js';
import { createAuditService } from './modules/audit/audit.service.js';
import { createEntityChangeRepository } from './modules/entity-changes/entity-change.repository.js';
import { createEntityChangeService } from './modules/entity-changes/entity-change.service.js';
import { createAddressDictionariesRepository } from './modules/address-dictionaries/address-dictionaries.repository.js';
import { createEconomicActivitiesRepository } from './modules/economic-activities/economic-activities.repository.js';
import { createMeasurementUnitsRepository } from './modules/measurement-units/measurement-units.repository.js';
import { createCompaniesRepository } from './modules/companies/companies.repository.js';
import { createCompaniesService } from './modules/companies/companies.service.js';
import { provisionCompanyRoles } from './modules/company-access/company-role-templates.js';
import { createCompanyAccessRepository } from './modules/company-access/company-access.repository.js';
import { createCompanyAccessService } from './modules/company-access/company-access.service.js';
import { createBranchesRepository } from './modules/branches/branches.repository.js';
import { createBranchesService } from './modules/branches/branches.service.js';
import { createWarehouseCategoriesRepository } from './modules/warehouse-categories/warehouse-categories.repository.js';
import { createWarehouseCategoriesService } from './modules/warehouse-categories/warehouse-categories.service.js';
import { provisionWarehouseCategories } from './modules/warehouse-categories/warehouse-category-templates.js';
import { createWarehousesRepository } from './modules/warehouses/warehouses.repository.js';
import { createWarehousesService } from './modules/warehouses/warehouses.service.js';
import { createEmployeesRepository } from './modules/employees/employees.repository.js';
import { createEmployeesService } from './modules/employees/employees.service.js';
import { createCustomersRepository } from './modules/customers/customers.repository.js';
import { createCustomersService } from './modules/customers/customers.service.js';
import { provisionFinalConsumer } from './modules/customers/final-consumer.js';
import { createPriceListsRepository } from './modules/pricing/price-lists.repository.js';
import { createPriceListsService } from './modules/pricing/price-lists.service.js';
import { createProductPricesRepository } from './modules/pricing/product-prices.repository.js';
import { createProductPricesService } from './modules/pricing/product-prices.service.js';
import { provisionDefaultPriceList } from './modules/pricing/default-price-list.js';
import { createSalesSettingsService, provisionSalesSettings } from './modules/sales-config/sales-settings.js';
import { createPointsOfSaleRepository } from './modules/sales-config/points-of-sale.repository.js';
import { createPointsOfSaleService } from './modules/sales-config/points-of-sale.service.js';
import { createSalesCatalogRepository } from './modules/sales-shared/sales-catalog.repository.js';
import { createSalesQuotationsRepository } from './modules/sales-quotations/sales-quotations.repository.js';
import { createSalesQuotationsService } from './modules/sales-quotations/sales-quotations.service.js';
import { createSalesRepository } from './modules/sales/sales.repository.js';
import { createSalesService } from './modules/sales/sales.service.js';
import { createVehiclesRepository } from './modules/vehicles/vehicles.repository.js';
import { createVehiclesService } from './modules/vehicles/vehicles.service.js';
import { createLocationsRepository } from './modules/locations/locations.repository.js';
import { createLocationsService } from './modules/locations/locations.service.js';
import { createSuppliersRepository } from './modules/suppliers/suppliers.repository.js';
import { createSuppliersService } from './modules/suppliers/suppliers.service.js';
import { createBrandsRepository } from './modules/brands/brands.repository.js';
import { createBrandsService } from './modules/brands/brands.service.js';
import { createProductCategoriesRepository } from './modules/product-categories/product-categories.repository.js';
import { createProductCategoriesService } from './modules/product-categories/product-categories.service.js';
import { createProductUnitsRepository } from './modules/product-units/product-units.repository.js';
import { createProductUnitsService } from './modules/product-units/product-units.service.js';
import { createProductsRepository } from './modules/products/products.repository.js';
import { createProductsService } from './modules/products/products.service.js';
import { createProductImagesRepository } from './modules/product-images/product-images.repository.js';
import { createProductImagesService } from './modules/product-images/product-images.service.js';
import { createPurchaseRequestsRepository } from './modules/purchase-requests/purchase-requests.repository.js';
import { createPurchaseRequestsService } from './modules/purchase-requests/purchase-requests.service.js';
import { createExpenseTypesRepository } from './modules/expense-types/expense-types.repository.js';
import { createExpenseTypesService } from './modules/expense-types/expense-types.service.js';
import { provisionExpenseTypes } from './modules/expense-types/expense-type-templates.js';
import { createPurchaseQuotationsRepository } from './modules/purchase-quotations/purchase-quotations.repository.js';
import { createPurchaseQuotationsService } from './modules/purchase-quotations/purchase-quotations.service.js';
import { createPurchaseOrdersRepository } from './modules/purchase-orders/purchase-orders.repository.js';
import { createPurchaseOrdersService } from './modules/purchase-orders/purchase-orders.service.js';
import { createPurchasesRepository } from './modules/purchases/purchases.repository.js';
import { createPurchasesService } from './modules/purchases/purchases.service.js';
import { createRetaceosRepository } from './modules/retaceos/retaceos.repository.js';
import { createRetaceosService } from './modules/retaceos/retaceos.service.js';
import { createInventoryRepository } from './modules/inventory/inventory.repository.js';
import { createInventoryService } from './modules/inventory/inventory.service.js';
import { createInventoryTransfersRepository } from './modules/inventory-transfers/inventory-transfers.repository.js';
import { createInventoryTransfersService } from './modules/inventory-transfers/inventory-transfers.service.js';
import { createInventoryAdjustmentsRepository } from './modules/inventory-adjustments/inventory-adjustments.repository.js';
import { createInventoryAdjustmentsService } from './modules/inventory-adjustments/inventory-adjustments.service.js';
import { createCompanyInvitationsRepository } from './modules/company-invitations/company-invitations.repository.js';
import { createCompanyInvitationsService } from './modules/company-invitations/company-invitations.service.js';
import { createMailer } from './core/mail/mailer.js';
import { createFileStorage } from './core/storage/s3-storage.js';
import {
  configureServerTimeouts,
  createGracefulShutdown,
  registerShutdownSignals,
} from './core/server/lifecycle.js';

const isVercel = process.env.VERCEL === '1';
const environment = loadEnvironment(
  isVercel
    ? {
        ...process.env,
        SERVE_FRONTEND: 'false',
        FRONTEND_DIST_PATH: '',
      }
    : process.env,
);
const logger = createLogger({ level: environment.logging.level });
const prisma = initializePrisma({ databaseUrl: environment.databaseUrl });
const fileStorage = createFileStorage(environment.storage);
const entityChangeService = createEntityChangeService(
  createEntityChangeRepository(prisma),
);
const rbacRepository = createRbacRepository(prisma);
const rbacService = createRbacService({
  repository: rbacRepository,
  runInTransaction,
  entityChangeService,
});
const authRepository = createAuthRepository(prisma);
const accessTokens = createAccessTokenService({
  secret: environment.auth.accessTokenSecret,
  expiresIn: environment.auth.accessTokenExpiresIn,
  issuer: environment.auth.accessTokenIssuer,
  audience: environment.auth.accessTokenAudience,
});
const authService = createAuthService({
  repository: authRepository,
  accessTokens,
  refreshTokens: {
    generate: generateRefreshToken,
    hash: hashRefreshToken,
    matches: matchesRefreshToken,
    parse: parseRefreshCookie,
    serialize: serializeRefreshCookie,
  },
  passwordVerifier: verifyPassword,
  passwordHasher: hashPassword,
  refreshTokenExpiresInDays: environment.auth.refreshTokenExpiresInDays,
});
const usersService = createUsersService({
  repository: createUsersRepository(prisma),
  rbacService,
  passwordHasher: hashPassword,
  entityChangeService,
  runInTransaction,
  provisionRoles: provisionCompanyRoles,
});
const rolesService = createRolesService({
  repository: createRolesRepository(prisma),
  rbacService,
  entityChangeService,
  runInTransaction,
});
const permissionsRepository = createPermissionsRepository(prisma);
const sessionsService = createSessionsService(createSessionsRepository(prisma));
const auditService = createAuditService(createAuditRepository(prisma));
const companiesService = createCompaniesService({
  repository: createCompaniesRepository(prisma),
  entityChangeService,
  runInTransaction,
  provisionRoles: provisionCompanyRoles,
  provisionWarehouseCategories,
  provisionExpenseTypes,
  provisionFinalConsumer: (client, companyId) => provisionFinalConsumer(client, companyId),
  provisionDefaultPriceList: (client, companyId) => provisionDefaultPriceList(client, companyId),
  provisionSalesSettings,
});
const companyAccessService = createCompanyAccessService({
  repository: createCompanyAccessRepository(prisma),
  entityChangeService,
  runInTransaction,
});
const branchesService = createBranchesService({
  repository: createBranchesRepository(prisma),
  entityChangeService,
  runInTransaction,
});
const warehouseCategoriesService = createWarehouseCategoriesService({
  repository: createWarehouseCategoriesRepository(prisma),
  entityChangeService,
  runInTransaction,
});
const warehousesService = createWarehousesService({
  repository: createWarehousesRepository(prisma),
  entityChangeService,
  runInTransaction,
});
const employeesService = createEmployeesService({
  repository: createEmployeesRepository(prisma),
  entityChangeService,
  runInTransaction,
});
const customersService = createCustomersService({
  repository: createCustomersRepository(prisma),
  entityChangeService,
  runInTransaction,
});
const priceListsService = createPriceListsService({
  repository: createPriceListsRepository(prisma),
  entityChangeService,
  runInTransaction,
});
const salesSettingsService = createSalesSettingsService({ prisma, entityChangeService, runInTransaction });
const salesCatalogRepository = createSalesCatalogRepository(prisma);
const salesQuotationsRepository = createSalesQuotationsRepository(prisma);
const salesService = createSalesService({
  repository: createSalesRepository(prisma),
  catalogRepository: salesCatalogRepository,
  quotationsRepository: salesQuotationsRepository,
  entityChangeService,
  runInTransaction,
});
const salesQuotationsService = createSalesQuotationsService({
  repository: salesQuotationsRepository,
  catalogRepository: salesCatalogRepository,
  entityChangeService,
  runInTransaction,
});
const pointsOfSaleService = createPointsOfSaleService({
  repository: createPointsOfSaleRepository(prisma),
  entityChangeService,
  runInTransaction,
});
const productPricesService = createProductPricesService({
  repository: createProductPricesRepository(prisma),
  entityChangeService,
  runInTransaction,
  minimumMarginPercent: (companyId) => salesSettingsService.minimumMarginPercent(companyId),
});
const vehiclesService = createVehiclesService({
  repository: createVehiclesRepository(prisma),
  entityChangeService,
  runInTransaction,
});
const locationsService = createLocationsService({
  repository: createLocationsRepository(prisma),
  entityChangeService,
  runInTransaction,
});
const suppliersService = createSuppliersService({
  repository: createSuppliersRepository(prisma),
  entityChangeService,
  runInTransaction,
});
const brandsService = createBrandsService({
  repository: createBrandsRepository(prisma),
  entityChangeService,
  runInTransaction,
});
const productCategoriesService = createProductCategoriesService({
  repository: createProductCategoriesRepository(prisma),
  entityChangeService,
  runInTransaction,
});
const productUnitsService = createProductUnitsService({
  repository: createProductUnitsRepository(prisma),
  entityChangeService,
  runInTransaction,
});
const productsService = createProductsService({
  repository: createProductsRepository(prisma),
  entityChangeService,
  runInTransaction,
});
const productImagesService = createProductImagesService({
  repository: createProductImagesRepository(prisma),
  storage: fileStorage,
  entityChangeService,
  runInTransaction,
});
const purchaseRequestsService = createPurchaseRequestsService({
  repository: createPurchaseRequestsRepository(prisma),
  entityChangeService,
  runInTransaction,
});
const expenseTypesService = createExpenseTypesService({
  repository: createExpenseTypesRepository(prisma),
  entityChangeService,
  runInTransaction,
});
const purchaseQuotationsService = createPurchaseQuotationsService({
  repository: createPurchaseQuotationsRepository(prisma),
  entityChangeService,
  runInTransaction,
});
const purchaseOrdersService = createPurchaseOrdersService({
  repository: createPurchaseOrdersRepository(prisma),
  storage: fileStorage,
  entityChangeService,
  runInTransaction,
});
const purchasesService = createPurchasesService({
  repository: createPurchasesRepository(prisma),
  entityChangeService,
  runInTransaction,
});
const retaceosService = createRetaceosService({
  repository: createRetaceosRepository(prisma),
  entityChangeService,
  runInTransaction,
});
const inventoryService = createInventoryService({
  repository: createInventoryRepository(prisma),
  runInTransaction,
});
const inventoryTransfersService = createInventoryTransfersService({
  repository: createInventoryTransfersRepository(prisma),
  runInTransaction,
});
const inventoryAdjustmentsService = createInventoryAdjustmentsService({
  repository: createInventoryAdjustmentsRepository(prisma),
  runInTransaction,
});
const companyInvitationsService = createCompanyInvitationsService({
  repository: createCompanyInvitationsRepository(prisma),
  runInTransaction,
  passwordHasher: hashPassword,
  mailer: createMailer({ settings: environment.mail, logger }),
  frontendBaseUrl: environment.publicAppUrl,
  exposeLinks:
    environment.isDevelopment && environment.mail.transport === 'log',
});
const app = createApp({
  trustProxy: environment.http.trustProxy,
  allowedOrigins: environment.cors.allowedOrigins,
  jsonBodyLimit: environment.http.jsonBodyLimit,
  rateLimit: environment.http.rateLimit,
  logger,
  services: {
    rbac: rbacService,
    auth: authService,
    users: usersService,
    roles: rolesService,
    permissions: permissionsRepository,
    sessions: sessionsService,
    audit: auditService,
    entityChanges: entityChangeService,
    addressDictionaries: createAddressDictionariesRepository(prisma),
    economicActivities: createEconomicActivitiesRepository(prisma),
    measurementUnits: createMeasurementUnitsRepository(prisma),
    companies: companiesService,
    companyAccess: companyAccessService,
    branches: branchesService,
    warehouseCategories: warehouseCategoriesService,
    warehouses: warehousesService,
    employees: employeesService,
    vehicles: vehiclesService,
    customers: customersService,
    priceLists: priceListsService,
    productPrices: productPricesService,
    salesSettings: salesSettingsService,
    pointsOfSale: pointsOfSaleService,
    salesQuotations: salesQuotationsService,
    sales: salesService,
    locations: locationsService,
    suppliers: suppliersService,
    brands: brandsService,
    productCategories: productCategoriesService,
    productUnits: productUnitsService,
    products: productsService,
    productImages: productImagesService,
    purchaseRequests: purchaseRequestsService,
    expenseTypes: expenseTypesService,
    purchaseQuotations: purchaseQuotationsService,
    purchaseOrders: purchaseOrdersService,
    purchases: purchasesService,
    retaceos: retaceosService,
    inventory: inventoryService,
    inventoryTransfers: inventoryTransfersService,
    inventoryAdjustments: inventoryAdjustmentsService,
    companyInvitations: companyInvitationsService,
    files: fileStorage,
  },
  settings: {
    auth: environment.auth,
    cookie: environment.cookie,
    http: { loginRateLimit: environment.http.loginRateLimit },
  },
  // Vercel serves public/** from its CDN instead of the Function filesystem.
  frontend: isVercel
    ? { enabled: false, distPath: null }
    : environment.frontend,
  rootRedirectPath: isVercel ? '/login' : null,
});

// Vercel owns the HTTP listener and reuses this exported Express application.
if (!isVercel) {
  try {
    await prisma.$connect();
    const server = app.listen(environment.port, () => {
      logger.info({ port: environment.port }, 'HTTP server started');
    });
    configureServerTimeouts(server, environment.http.serverTimeouts);
    const shutdown = createGracefulShutdown({
      server,
      disconnect: () => prisma.$disconnect(),
      logger,
      timeoutMs: environment.http.serverTimeouts.shutdownTimeoutMs,
    });
    registerShutdownSignals(shutdown);
    server.on('error', (error) => {
      logger.fatal({ errorName: error?.name }, 'HTTP server failed');
      void shutdown('SERVER_ERROR');
    });
  } catch (error) {
    logger.fatal(
      { errorName: error?.name },
      'Database connection failed during startup',
    );
    process.exitCode = 1;
  }
}

export default app;
