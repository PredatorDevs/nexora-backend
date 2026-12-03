/**
 * Datos de demostración de la v1.1 (Etapas 1–8): empleados, vehículo, clientes, precios
 * aprobados y puntos de venta con correlativos. No crea existencias: el inventario nace
 * de una compra recibida (lote ligado al detalle de compra), igual que en producción.
 */
import { defaultSequenceTypes } from '../../src/modules/sales-config/sales-documents.js';

const addYears = (years) => new Date(Date.UTC(new Date().getUTCFullYear() + years, 11, 31));

async function upsertEmployee(client, companyId, branchId, data) {
  return client.employee.upsert({
    where: { companyId_code: { companyId, code: data.code } },
    create: { companyId, branchId, ...data },
    update: { branchId, firstNames: data.firstNames, lastNames: data.lastNames, isActive: true, isDriver: data.isDriver ?? false, driverLicenseExpiresAt: data.driverLicenseExpiresAt ?? null },
  });
}

export async function seedDemoSales(client, { company, address, ownerUserId }) {
  const companyId = company.id;
  const branches = await client.branch.findMany({ where: { companyId, code: { in: ['M001', 'S002'] } }, orderBy: { code: 'asc' } });
  const warehouses = await client.warehouse.findMany({ where: { companyId, code: { in: ['WH-DEMO-1', 'WH-DEMO-2'] } }, orderBy: { code: 'asc' } });
  if (branches.length < 2 || warehouses.length < 2) throw new Error('Demo branches and warehouses must exist before the sales demo data.');
  const [main, east] = branches;

  // Empleados: vendedor y conductor con licencia vigente.
  const seller = await upsertEmployee(client, companyId, main.id, { code: 'EMP-DEMO-1', firstNames: 'Andrea', lastNames: 'Rivas', jobTitle: 'Ejecutiva de ventas', email: `ventas@${company.code.toLowerCase()}.demo` });
  const driver = await upsertEmployee(client, companyId, main.id, {
    code: 'EMP-DEMO-2', firstNames: 'José', lastNames: 'Martínez', jobTitle: 'Conductor', isDriver: true,
    driverLicenseNumber: `LIC-${companyId}-0001`, driverLicenseExpiresAt: addYears(2),
  });

  // Vehículo con su ubicación de tránsito (VEHICLE).
  const plate = `P${String(100000 + companyId).slice(-6)}`;
  const existingVehicle = await client.vehicle.findFirst({ where: { companyId, code: 'VEH-DEMO-1' }, select: { id: true } });
  if (!existingVehicle) {
    const vehicle = await client.vehicle.create({
      data: { companyId, code: 'VEH-DEMO-1', plate, brand: 'Isuzu', model: 'NPR', year: 2022, vehicleType: 'TRUCK', capacityKg: 3500, responsibleEmployeeId: driver.id, baseWarehouseId: warehouses[0].id },
      select: { id: true },
    });
    const vehicleLocation = await client.vehicleLocation.create({ data: { companyId, vehicleId: vehicle.id, warehouseId: warehouses[0].id }, select: { id: true } });
    await client.inventoryLocation.create({ data: { companyId, locationType: 'VEHICLE', vehicleLocationId: vehicleLocation.id } });
  }

  // Clientes: contribuyente agente de retención (CCF) y cliente del exterior (FEX).
  const economicActivity = await client.economicActivity.findFirst({ where: { isActive: true }, orderBy: { id: 'asc' } });
  const foreignCountry = await client.country.findFirst({ where: { isActive: true, NOT: { id: address.countryId } }, orderBy: { id: 'asc' } });
  const priceList = await client.priceList.findFirst({ where: { companyId, isDefault: true } });
  await client.customer.upsert({
    where: { companyId_code: { companyId, code: 'CLI-DEMO-1' } },
    create: {
      companyId, code: 'CLI-DEMO-1', legalName: 'Distribuidora El Pacífico, S.A. de C.V.', commercialName: 'El Pacífico',
      documentType: 'NIT', documentNumber: `0614-0101${String(companyId).padStart(2, '0')}-101-${companyId % 10}`, nrc: `${100000 + companyId}-${companyId % 10}`,
      taxpayerType: 'LARGE', isWithholdingAgent: true, economicActivityId: economicActivity?.id ?? null,
      ...address, addressLine: 'Boulevard del Ejército, km 5', email: `compras@pacifico${companyId}.demo`, phone: '+503 2250-1000',
      defaultPaymentCondition: 'CREDIT', creditDays: 30, creditLimit: 10000, priceListId: priceList?.id ?? null,
    },
    update: { isActive: true },
  });
  if (foreignCountry) await client.customer.upsert({
    where: { companyId_code: { companyId, code: 'CLI-DEMO-2' } },
    create: {
      companyId, code: 'CLI-DEMO-2', legalName: 'Comercializadora Maya, S.A.', documentType: 'OTHER', documentNumber: `EXT-${companyId}-001`,
      countryId: foreignCountry.id, addressLine: 'Zona 10, 5a avenida, Ciudad de Guatemala', email: `import@maya${companyId}.demo`, defaultPaymentCondition: 'CASH',
    },
    update: { isActive: true },
  });

  // Precios aprobados en la lista predeterminada (sin IVA): costo de referencia + 35 %.
  if (priceList) {
    const products = await client.product.findMany({ where: { companyId, internalCode: { startsWith: 'PRD-DEMO' } }, select: { id: true } });
    for (const [index, product] of products.entries()) {
      const current = await client.productPrice.findFirst({ where: { companyId, priceListId: priceList.id, productId: product.id, status: 'APPROVED', validTo: null } });
      if (current) continue;
      const cost = 10 + index * 5;
      await client.productPrice.create({
        data: {
          companyId, priceListId: priceList.id, productId: product.id, unitPrice: cost * 1.35, minUnitPrice: cost * 1.2, referenceCost: cost,
          marginPercent: 35, status: 'APPROVED', validFrom: new Date(), requestedByUserId: ownerUserId, approvedByUserId: ownerUserId, approvedAt: new Date(),
          notes: 'Precio de demostración.',
        },
      });
    }
  }

  // Un punto de venta por sucursal con correlativos FCF/CCF/FEX/NR.
  for (const [index, branch] of [main, east].entries()) {
    const exists = await client.pointOfSale.findFirst({ where: { companyId, code: `PV-DEMO-${index + 1}` }, select: { id: true } });
    if (exists) continue;
    await client.pointOfSale.create({
      data: {
        companyId, branchId: branch.id, code: `PV-DEMO-${index + 1}`, name: `Caja ${index + 1}`,
        mhEstablishmentCode: index === 0 ? 'M001' : 'S002', mhPointOfSaleCode: 'P001', defaultWarehouseId: warehouses[index].id,
        documentSequences: { create: defaultSequenceTypes.map((documentType) => ({ companyId, documentType })) },
      },
    });
  }
  return { sellerId: seller.id, driverId: driver.id };
}
