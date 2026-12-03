import { Prisma } from '@prisma/client';
import { AppError } from '../../core/errors/app-error.js';
import { errorCodes } from '../../core/errors/error-codes.js';
import { businessCodeEntities, generateBusinessCode } from '../../core/code-generation/business-code.js';
import { paginationMeta } from '../../core/validation/pagination.js';
import { driverAvailabilityError } from '../employees/employees.service.js';
import { transitStatuses } from './inventory-transfers.repository.js';

const d = (value) => new Prisma.Decimal(value ?? 0);
const qty = (value) => d(value).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
const money = (value) => d(value).toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP);
const invalid = (message, statusCode = 409, details) => new AppError({ code: errorCodes.validation, message, statusCode, details });
const missing = () => new AppError({ code: errorCodes.notFound, message: 'No se encontró el traslado solicitado.', statusCode: 404 });

/** Cantidades derivadas de una línea (ERS v1.1 §6.9.9.4). */
export function lineQuantities(detail) {
  const dispatched = qty(detail.quantityDispatched);
  const received = qty(detail.quantityReceived);
  const discrepancy = qty(detail.quantityDiscrepancy);
  const writtenOff = qty(detail.quantityWrittenOff);
  return {
    dispatched, received, discrepancy, writtenOff,
    /** Aún puede recibirse en destino. */
    receivable: qty(dispatched.sub(received).sub(discrepancy)),
    /** Discrepancia reportada y aún no resuelta. */
    unresolved: qty(discrepancy.sub(writtenOff)),
    /** Físicamente en el vehículo. */
    onVehicle: qty(dispatched.sub(received).sub(writtenOff)),
  };
}

/** Estado posterior a una recepción o resolución. */
export function nextReceivingStatus(details) {
  const lines = details.map(lineQuantities);
  if (lines.some((line) => line.unresolved.greaterThan(0))) return 'WITH_DISCREPANCY';
  if (lines.some((line) => line.receivable.greaterThan(0))) return 'PARTIALLY_RECEIVED';
  return 'RECEIVED';
}

export function createInventoryTransfersService({ repository, runInTransaction, generateCode = generateBusinessCode }) {
  const get = async (companyId, id, client) => {
    const value = await repository.find(companyId, id, client);
    if (!value) throw missing();
    return value;
  };
  const lock = async (companyId, id, client) => {
    const value = await repository.lock(companyId, id, client);
    if (!value) throw missing();
    return value;
  };
  const change = async (companyId, id, input, from, data, client) => {
    const result = await repository.transition(companyId, id, new Date(input.expectedUpdatedAt), from, data, client);
    if (result.count !== 1) throw invalid('El traslado cambió mientras se procesaba. Actualiza la pantalla e inténtalo nuevamente.');
    return get(companyId, id, client);
  };
  const requireTransfer = (transfer) => {
    if (transfer.transferType !== 'TRANSFER') throw invalid('Las reubicaciones se completan al registrarse y no tienen flujo de traslado.');
  };
  const linesById = (transfer, lines, label) => {
    const byId = new Map(transfer.details.map((detail) => [detail.id, detail]));
    return lines.map((line) => {
      const detail = byId.get(line.detailId);
      if (!detail) throw invalid(`La línea ${line.detailId} no pertenece al traslado (${label}).`, 400);
      return { detail, line };
    });
  };

  /** Vehículo activo con ubicación de tránsito y conductor disponible (RN-EMP-002, §6.9.20). */
  async function validateAssignment(companyId, transferId, vehicleId, driverEmployeeId, operationDate, client) {
    const [vehicle, driver] = await Promise.all([
      repository.findVehicle(companyId, vehicleId, client),
      repository.findDriver(companyId, driverEmployeeId, client),
    ]);
    if (!vehicle) throw invalid('El vehículo seleccionado no existe en esta empresa.', 404);
    if (!vehicle.isActive) throw invalid(`El vehículo ${vehicle.plate} está inactivo.`);
    const transitLocation = vehicle.vehicleLocation?.inventoryLocation;
    if (!transitLocation?.isActive) throw invalid(`El vehículo ${vehicle.plate} no tiene una ubicación de tránsito activa.`);
    const driverError = driverAvailabilityError(driver, operationDate);
    if (driverError) throw invalid(driverError);
    const overlapping = await repository.findOverlapping(companyId, { vehicleId, driverEmployeeId }, transferId, client);
    const vehicleBusy = overlapping.find((item) => item.vehicleId === vehicleId);
    if (vehicleBusy) throw invalid(`El vehículo ${vehicle.plate} ya está asignado al traslado activo ${vehicleBusy.code}.`);
    const driverBusy = overlapping.find((item) => item.driverEmployeeId === driverEmployeeId);
    if (driverBusy) throw invalid(`El conductor ${driver.code} ya está asignado al traslado activo ${driverBusy.code}.`);
    return { vehicle, driver, transitInventoryLocationId: transitLocation.id, baseWarehouseId: vehicle.vehicleLocation.warehouseId };
  }

  /** Existencia suficiente por lote y ubicación origen (acumulada entre líneas). */
  async function validateSourceStock(companyId, transfer, quantityOf, client) {
    const required = new Map();
    for (const detail of transfer.details) {
      const amount = quantityOf(detail);
      if (amount.lessThanOrEqualTo(0)) continue;
      const key = `${detail.inventoryLotId}:${detail.sourceLocationId}`;
      const entry = required.get(key) ?? { detail, amount: d(0) };
      entry.amount = qty(entry.amount.add(amount));
      required.set(key, entry);
    }
    for (const { detail, amount } of required.values()) {
      const balance = await repository.findLocationBalance(companyId, detail.inventoryLotId, detail.sourceLocationId, client);
      if (!balance || d(balance.quantity).lessThan(amount))
        throw invalid(`No hay existencia suficiente del lote ${detail.inventoryLot.code} en ${detail.sourceLocation.code}.`);
    }
  }

  const updateCostOut = async (companyId, productId, amount, unitCost, client) => {
    const current = await repository.lockCostAverage(companyId, productId, client);
    const deltaValue = money(amount.mul(unitCost));
    const nextQuantity = qty(d(current.quantityOnHand).sub(amount));
    const nextValue = money(d(current.inventoryValue).sub(deltaValue));
    if (nextQuantity.lessThan(0) || nextValue.lessThan(0))
      throw invalid('La regularización produciría una existencia o valoración global negativa.');
    await repository.updateCostAverage(companyId, productId, {
      quantityOnHand: nextQuantity, inventoryValue: nextValue,
      averageUnitCost: nextQuantity.isZero() ? d(0) : money(nextValue.div(nextQuantity)),
    }, client);
  };

  const movementBase = (companyId, transfer, detail, amount, context, date) => ({
    companyId, productId: detail.inventoryLot.productId, inventoryLotId: detail.inventoryLotId,
    movementDate: date, unitCost: detail.unitCost, totalCost: money(amount.mul(detail.unitCost)),
    referenceType: 'TRANSFER', referenceId: transfer.id, confirmedByUserId: context.actorUserId,
  });

  async function buildDetails(companyId, input, sourceWarehouseId, destinationWarehouseId, client, { sameWarehouse }) {
    const details = [];
    const requestedBySource = new Map();
    for (const [index, item] of input.details.entries()) {
      const source = await repository.findLocationBalance(companyId, item.inventoryLotId, item.sourceLocationId, client);
      const destination = await repository.findLocation(companyId, item.destinationLocationId, client);
      if (!source || !destination) throw invalid(`Las ubicaciones de la línea ${index + 1} no son válidas.`, 404);
      if (!source.location.isActive || source.location.warehouseId !== sourceWarehouseId)
        throw invalid(sameWarehouse
          ? `Ambas ubicaciones de la línea ${index + 1} deben pertenecer al almacén seleccionado.`
          : `La ubicación origen de la línea ${index + 1} no pertenece al almacén origen.`);
      if (destination.warehouseId !== destinationWarehouseId)
        throw invalid(sameWarehouse
          ? `Ambas ubicaciones de la línea ${index + 1} deben pertenecer al almacén seleccionado.`
          : `La ubicación destino de la línea ${index + 1} no pertenece al almacén destino.`);
      if (sameWarehouse && item.sourceLocationId === item.destinationLocationId)
        throw invalid(`La ubicación destino de la línea ${index + 1} debe ser diferente al origen.`);
      if (source.inventoryLot.status !== 'AVAILABLE') throw invalid(`El lote de la línea ${index + 1} no está disponible.`);
      const amount = qty(item.quantity);
      const key = `${item.inventoryLotId}:${item.sourceLocationId}`;
      const accumulated = qty(d(requestedBySource.get(key)).add(amount));
      if (accumulated.greaterThan(source.quantity))
        throw invalid('Las líneas del lote seleccionado exceden la existencia disponible en la ubicación origen.');
      requestedBySource.set(key, accumulated);
      details.push({
        companyId, lineNumber: index + 1, inventoryLotId: item.inventoryLotId,
        sourceLocationId: item.sourceLocationId, destinationLocationId: item.destinationLocationId,
        quantityRequested: amount, unitCost: source.inventoryLot.unitCost,
        totalCost: money(amount.mul(source.inventoryLot.unitCost)), notes: item.notes ?? null,
      });
    }
    return details;
  }

  return {
    async list(companyId, query) {
      const result = await repository.list(companyId, query);
      return { transfers: result.items, pagination: paginationMeta({ ...query, total: result.total }) };
    },
    get,

    /** Crea el borrador. Vehículo y conductor pueden asignarse aquí o al autorizar. */
    async create(companyId, input, context) {
      return runInTransaction(async (client) => {
        if (!await repository.findWarehouse(companyId, input.sourceWarehouseId, client) ||
            !await repository.findWarehouse(companyId, input.destinationWarehouseId, client))
          throw invalid('Los almacenes de origen y destino deben existir y estar activos.', 404);
        const transferDate = input.transferDate ? new Date(input.transferDate) : new Date();
        if (input.vehicleId) {
          const vehicle = await repository.findVehicle(companyId, input.vehicleId, client);
          if (!vehicle?.isActive) throw invalid('El vehículo seleccionado no existe o está inactivo.', 404);
        }
        if (input.driverEmployeeId) {
          const driverError = driverAvailabilityError(await repository.findDriver(companyId, input.driverEmployeeId, client), transferDate);
          if (driverError) throw invalid(driverError);
        }
        const details = await buildDetails(companyId, input, input.sourceWarehouseId, input.destinationWarehouseId, client, { sameWarehouse: false });
        return repository.create({
          companyId, code: await generateCode(client, businessCodeEntities.inventoryTransfer, { companyId }),
          transferType: 'TRANSFER', status: 'DRAFT',
          sourceWarehouseId: input.sourceWarehouseId, destinationWarehouseId: input.destinationWarehouseId,
          vehicleId: input.vehicleId ?? null, driverEmployeeId: input.driverEmployeeId ?? null, transferDate,
          notes: input.notes ?? null, createdByUserId: context.actorUserId, details,
        }, client);
      });
    },

    /** Reubicación dentro de un almacén: inmediata, sin vehículo (2 movimientos por línea). */
    async relocate(companyId, input, context) {
      return runInTransaction(async (client) => {
        if (!await repository.findWarehouse(companyId, input.warehouseId, client))
          throw invalid('El almacén seleccionado no existe o está inactivo.', 404);
        const details = await buildDetails(companyId, input, input.warehouseId, input.warehouseId, client, { sameWarehouse: true });
        const transfer = await repository.create({
          companyId, code: await generateCode(client, businessCodeEntities.inventoryTransfer, { companyId }),
          transferType: 'RELOCATION', status: 'DRAFT',
          sourceWarehouseId: input.warehouseId, destinationWarehouseId: input.warehouseId,
          notes: input.notes ?? input.reason, createdByUserId: context.actorUserId,
          details: details.map((item) => ({ ...item, quantityDispatched: item.quantityRequested, quantityReceived: item.quantityRequested })),
        }, client);
        const now = new Date();
        for (const detail of transfer.details) {
          const amount = qty(detail.quantityRequested);
          const changed = await repository.decrementBalance(companyId, detail.inventoryLotId, detail.sourceLocationId, amount, client);
          if (changed.count !== 1) throw invalid(`No hay existencia suficiente para reubicar la línea ${detail.lineNumber}.`);
          await repository.incrementBalance(companyId, detail.inventoryLotId, detail.destinationLocationId, amount, client);
          const movement = { ...movementBase(companyId, transfer, detail, amount, context, now), warehouseId: input.warehouseId, reason: input.reason };
          await repository.createMovement({ ...movement, locationId: detail.sourceLocationId, movementType: 'TRANSFER_OUT', quantityIn: d(0), quantityOut: amount }, client);
          await repository.createMovement({ ...movement, locationId: detail.destinationLocationId, movementType: 'TRANSFER_IN', quantityIn: amount, quantityOut: d(0) }, client);
        }
        await repository.transition(companyId, transfer.id, transfer.updatedAt, ['DRAFT'], {
          status: 'RECEIVED', dispatchedAt: now, receivedAt: now,
          dispatchedByUserId: context.actorUserId, receivedByUserId: context.actorUserId,
        }, client);
        return get(companyId, transfer.id, client);
      });
    },

    /** DRAFT → AUTHORIZED: exige vehículo, conductor disponible y existencias (§6.9.20). */
    async authorize(companyId, id, input, context) {
      return runInTransaction(async (client) => {
        const transfer = await lock(companyId, id, client);
        requireTransfer(transfer);
        if (transfer.status !== 'DRAFT') throw invalid('Solo un traslado en borrador puede autorizarse.');
        const vehicleId = input.vehicleId ?? transfer.vehicleId;
        const driverEmployeeId = input.driverEmployeeId ?? transfer.driverEmployeeId;
        if (!vehicleId || !driverEmployeeId) throw invalid('Asigna vehículo y conductor antes de autorizar el traslado.', 400);
        await validateAssignment(companyId, id, vehicleId, driverEmployeeId, transfer.transferDate, client);
        await validateSourceStock(companyId, transfer, (detail) => qty(detail.quantityRequested), client);
        return change(companyId, id, input, ['DRAFT'], {
          status: 'AUTHORIZED', vehicleId, driverEmployeeId,
          authorizedAt: new Date(), authorizedByUserId: context.actorUserId,
        }, client);
      });
    },

    /** AUTHORIZED → IN_TRANSIT: origen OUT + vehículo IN por línea. */
    async dispatch(companyId, id, input, context) {
      return runInTransaction(async (client) => {
        const transfer = await lock(companyId, id, client);
        requireTransfer(transfer);
        if (transfer.status !== 'AUTHORIZED') throw invalid('Solo un traslado autorizado puede despacharse.');
        const now = new Date();
        const assignment = await validateAssignment(companyId, id, transfer.vehicleId, transfer.driverEmployeeId, now, client);
        const requested = new Map((input.lines ?? []).map((line) => [line.detailId, qty(line.quantity)]));
        if (input.lines) linesById(transfer, input.lines, 'despacho');
        const quantityOf = (detail) => (requested.has(detail.id) ? requested.get(detail.id) : qty(detail.quantityRequested));
        let total = d(0);
        for (const detail of transfer.details) {
          const amount = quantityOf(detail);
          if (amount.greaterThan(detail.quantityRequested))
            throw invalid(`La línea ${detail.lineNumber} no puede despachar más de lo solicitado (${qty(detail.quantityRequested)}).`);
          total = total.add(amount);
        }
        if (total.lessThanOrEqualTo(0)) throw invalid('Debes despachar al menos una cantidad.', 400);
        await validateSourceStock(companyId, transfer, quantityOf, client);
        for (const detail of transfer.details) {
          const amount = quantityOf(detail);
          if (amount.lessThanOrEqualTo(0)) continue;
          const changed = await repository.decrementBalance(companyId, detail.inventoryLotId, detail.sourceLocationId, amount, client);
          if (changed.count !== 1) throw invalid(`No hay existencia suficiente para despachar la línea ${detail.lineNumber}.`);
          await repository.incrementAt(companyId, detail.inventoryLotId, assignment.transitInventoryLocationId, amount, client);
          const base = movementBase(companyId, transfer, detail, amount, context, now);
          await repository.createMovement({
            ...base, warehouseId: transfer.sourceWarehouseId, locationId: detail.sourceLocationId,
            movementType: 'TRANSFER_OUT', quantityIn: d(0), quantityOut: amount,
            reason: `Despacho de traslado ${transfer.code} al vehículo ${assignment.vehicle.plate}`,
          }, client);
          await repository.createMovement({
            ...base, warehouseId: assignment.baseWarehouseId, inventoryLocationId: assignment.transitInventoryLocationId,
            movementType: 'TRANSFER_IN', quantityIn: amount, quantityOut: d(0),
            reason: `Carga en vehículo ${assignment.vehicle.plate} (traslado ${transfer.code})`,
          }, client);
          await repository.updateDetail(companyId, detail.id, { quantityDispatched: amount }, client);
        }
        return change(companyId, id, input, ['AUTHORIZED'], {
          status: 'IN_TRANSIT', dispatchedAt: now, dispatchedByUserId: context.actorUserId,
        }, client);
      });
    },

    /** Recepción total o parcial: vehículo OUT + destino IN por la cantidad recibida. */
    async receive(companyId, id, input, context) {
      return runInTransaction(async (client) => {
        const transfer = await lock(companyId, id, client);
        requireTransfer(transfer);
        if (!transitStatuses.includes(transfer.status))
          throw invalid('Solo un traslado en tránsito, parcialmente recibido o con discrepancia puede recibirse.');
        const now = new Date();
        const transitInventoryLocationId = transfer.vehicle?.vehicleLocation?.inventoryLocation?.id ?? null;
        const entries = linesById(transfer, input.lines, 'recepción');
        let total = d(0);
        for (const { detail, line } of entries) {
          const amount = qty(line.quantity);
          const { receivable } = lineQuantities(detail);
          if (amount.greaterThan(receivable))
            throw invalid(`La línea ${detail.lineNumber} solo tiene ${receivable} unidades pendientes de recibir.`);
          total = total.add(amount);
        }
        if (total.lessThanOrEqualTo(0)) throw invalid('Debes recibir al menos una cantidad.', 400);
        const updated = new Map(transfer.details.map((detail) => [detail.id, { ...detail }]));
        for (const { detail, line } of entries) {
          const amount = qty(line.quantity);
          if (amount.lessThanOrEqualTo(0)) continue;
          const base = movementBase(companyId, transfer, detail, amount, context, now);
          // Traslados v1.0 en tránsito no tienen vehículo: solo se acredita el destino.
          if (transitInventoryLocationId) {
            const changed = await repository.decrementAt(companyId, detail.inventoryLotId, transitInventoryLocationId, amount, client);
            if (changed.count !== 1) throw invalid(`El vehículo no tiene existencia suficiente de la línea ${detail.lineNumber}.`);
            await repository.createMovement({
              ...base, warehouseId: transfer.vehicle.vehicleLocation.warehouseId, inventoryLocationId: transitInventoryLocationId,
              movementType: 'TRANSFER_OUT', quantityIn: d(0), quantityOut: amount,
              reason: `Descarga del vehículo ${transfer.vehicle.plate} (traslado ${transfer.code})`,
            }, client);
          }
          await repository.incrementBalance(companyId, detail.inventoryLotId, detail.destinationLocationId, amount, client);
          await repository.createMovement({
            ...base, warehouseId: transfer.destinationWarehouseId, locationId: detail.destinationLocationId,
            movementType: 'TRANSFER_IN', quantityIn: amount, quantityOut: d(0),
            reason: line.notes ? `Recepción de traslado ${transfer.code}: ${line.notes}` : `Recepción de traslado ${transfer.code}`,
          }, client);
          const quantityReceived = qty(d(detail.quantityReceived).add(amount));
          await repository.updateDetail(companyId, detail.id, { quantityReceived }, client);
          updated.set(detail.id, { ...detail, quantityReceived });
        }
        const status = nextReceivingStatus([...updated.values()]);
        return change(companyId, id, input, [...transitStatuses], {
          status,
          ...(status === 'RECEIVED' ? { receivedAt: now, receivedByUserId: context.actorUserId } : {}),
        }, client);
      });
    },

    /** Faltantes o daños: no se consideran recibidos; quedan pendientes de resolución. */
    async reportDiscrepancy(companyId, id, input, context) {
      return runInTransaction(async (client) => {
        const transfer = await lock(companyId, id, client);
        requireTransfer(transfer);
        if (!transitStatuses.includes(transfer.status))
          throw invalid('Solo pueden reportarse discrepancias de un traslado despachado y no cerrado.');
        const entries = linesById(transfer, input.lines, 'discrepancia');
        let total = d(0);
        for (const { detail, line } of entries) {
          const amount = qty(line.quantity);
          const { receivable } = lineQuantities(detail);
          if (amount.greaterThan(receivable))
            throw invalid(`La discrepancia de la línea ${detail.lineNumber} supera las ${receivable} unidades pendientes.`);
          total = total.add(amount);
        }
        if (total.lessThanOrEqualTo(0)) throw invalid('Indica al menos una cantidad con discrepancia.', 400);
        for (const { detail, line } of entries) {
          const amount = qty(line.quantity);
          if (amount.lessThanOrEqualTo(0)) continue;
          await repository.updateDetail(companyId, detail.id, {
            quantityDiscrepancy: qty(d(detail.quantityDiscrepancy).add(amount)),
            discrepancyType: line.type, discrepancyNotes: line.notes ?? null,
          }, client);
        }
        return change(companyId, id, input, [...transitStatuses], {
          status: 'WITH_DISCREPANCY', discrepancyNotes: input.reason,
          discrepancyAt: new Date(), discrepancyByUserId: context.actorUserId,
        }, client);
      });
    },

    /**
     * Regularización autorizada: da de baja del vehículo la discrepancia no resuelta
     * (ADJUSTMENT_OUT) y descuenta cantidad y valor del costo promedio global.
     */
    async resolveDiscrepancy(companyId, id, input, context) {
      return runInTransaction(async (client) => {
        const transfer = await lock(companyId, id, client);
        requireTransfer(transfer);
        if (transfer.status !== 'WITH_DISCREPANCY') throw invalid('El traslado no tiene discrepancias pendientes.');
        const now = new Date();
        const transitInventoryLocationId = transfer.vehicle?.vehicleLocation?.inventoryLocation?.id ?? null;
        const updated = [];
        for (const detail of transfer.details) {
          const { unresolved } = lineQuantities(detail);
          if (unresolved.greaterThan(0)) {
            if (transitInventoryLocationId) {
              const changed = await repository.decrementAt(companyId, detail.inventoryLotId, transitInventoryLocationId, unresolved, client);
              if (changed.count !== 1) throw invalid(`El vehículo no tiene existencia suficiente de la línea ${detail.lineNumber}.`);
            }
            await updateCostOut(companyId, detail.inventoryLot.productId, unresolved, d(detail.unitCost), client);
            await repository.createMovement({
              ...movementBase(companyId, transfer, detail, unresolved, context, now),
              warehouseId: transfer.vehicle?.vehicleLocation?.warehouseId ?? transfer.sourceWarehouseId,
              inventoryLocationId: transitInventoryLocationId,
              movementType: 'ADJUSTMENT_OUT', quantityIn: d(0), quantityOut: unresolved,
              reason: `Regularización de ${detail.discrepancyType === 'DAMAGE' ? 'daño' : 'faltante'} en traslado ${transfer.code}: ${input.notes}`,
            }, client);
            const quantityWrittenOff = qty(d(detail.quantityWrittenOff).add(unresolved));
            await repository.updateDetail(companyId, detail.id, { quantityWrittenOff }, client);
            updated.push({ ...detail, quantityWrittenOff });
          } else updated.push(detail);
        }
        const status = nextReceivingStatus(updated);
        return change(companyId, id, input, ['WITH_DISCREPANCY'], {
          status, resolutionNotes: input.notes, resolvedAt: now, resolvedByUserId: context.actorUserId,
          ...(status === 'RECEIVED' ? { receivedAt: now, receivedByUserId: context.actorUserId } : {}),
        }, client);
      });
    },

    /** Solo antes del despacho (§6.9.20). */
    cancel(companyId, id, input, context) {
      return runInTransaction(async (client) => {
        const transfer = await lock(companyId, id, client);
        requireTransfer(transfer);
        if (!['DRAFT', 'AUTHORIZED'].includes(transfer.status))
          throw invalid('Solo un traslado en borrador o autorizado puede cancelarse; después del despacho se regulariza.');
        return change(companyId, id, input, ['DRAFT', 'AUTHORIZED'], {
          status: 'CANCELLED', cancelledAt: new Date(), cancelledByUserId: context.actorUserId,
          cancellationReason: input.reason,
        }, client);
      });
    },

    /** Mercancía en tránsito por vehículo, lote y traslado (§6.9.22). */
    async transit(companyId, query) {
      const rows = await repository.listTransit(companyId, query);
      return rows
        .map((detail) => ({ ...detail, ...lineQuantities(detail) }))
        .filter((row) => row.onVehicle.greaterThan(0))
        .map(({ inventoryTransfer, inventoryLot, onVehicle, receivable, unresolved, ...detail }) => ({
          transferDetailId: detail.id,
          transfer: { id: inventoryTransfer.id, code: inventoryTransfer.code, status: inventoryTransfer.status, dispatchedAt: inventoryTransfer.dispatchedAt, sourceWarehouse: inventoryTransfer.sourceWarehouse, destinationWarehouse: inventoryTransfer.destinationWarehouse },
          vehicle: inventoryTransfer.vehicle,
          driver: inventoryTransfer.driver,
          lot: inventoryLot,
          quantityOnVehicle: onVehicle,
          quantityReceivable: receivable,
          quantityUnresolvedDiscrepancy: unresolved,
        }));
    },
  };
}
