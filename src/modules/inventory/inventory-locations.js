import { AppError } from '../../core/errors/app-error.js';
import { errorCodes } from '../../core/errors/error-codes.js';

/**
 * ERS v1.1 §6.9.9.2: saldos (`inventory_location_details`) y Kardex
 * (`inventory_movements`) apuntan a `inventory_locations`. Los servicios siguen
 * trabajando con la ubicación física de almacén (`locationId`); los repositorios
 * la traducen con estas funciones.
 */
export async function warehouseInventoryLocationId(client, companyId, locationId) {
  const found = await client.inventoryLocation.findFirst({
    where: { companyId, locationId, locationType: 'WAREHOUSE' },
    select: { id: true },
  });
  if (!found) {
    throw new AppError({
      code: errorCodes.notFound,
      message: 'La ubicación no tiene una ubicación de inventario asociada.',
      statusCode: 404,
    });
  }
  return found.id;
}

/** Convierte `locationId` (físico) en `inventoryLocationId`; nulo = zona de recepción. */
export async function withInventoryLocation(client, data) {
  if (!('locationId' in data)) return data;
  const { locationId, ...rest } = data;
  return {
    ...rest,
    inventoryLocationId: locationId == null
      ? null
      : await warehouseInventoryLocationId(client, data.companyId, locationId),
  };
}

/**
 * Mantiene la forma de respuesta previa (`location`, `locationId`) a partir de
 * la relación `inventoryLocation`, para no cambiar el contrato de la API.
 */
export function flattenLocation(item) {
  if (!item || !('inventoryLocation' in item)) return item;
  const { inventoryLocation, ...rest } = item;
  return {
    ...rest,
    inventoryLocationId: inventoryLocation?.id ?? null,
    locationType: inventoryLocation?.locationType ?? null,
    locationId: inventoryLocation?.location?.id ?? null,
    location: inventoryLocation?.location ?? null,
    /** Vehículo cuando la ubicación es de tránsito (VEHICLE). */
    vehicle: inventoryLocation?.vehicleLocation?.vehicle ?? null,
  };
}

/** `select` de la relación con la ubicación física anidada. */
export const inventoryLocationSelect = (locationSelect) => ({
  select: {
    id: true, locationType: true, location: { select: locationSelect },
    vehicleLocation: { select: { vehicle: { select: { id: true, code: true, plate: true } } } },
  },
});
