import { Prisma } from '@prisma/client';
import { AppError } from '../../core/errors/app-error.js';
import { errorCodes } from '../../core/errors/error-codes.js';

const d = (value) => new Prisma.Decimal(value ?? 0);
const qty = (value) => d(value).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
const money = (value) => d(value).toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP);
const stockError = (message, details) => new AppError({ code: errorCodes.conflict, message, details: { reason: 'INSUFFICIENT_STOCK', ...details }, statusCode: 409 });
const invalid = (message) => new AppError({ code: errorCodes.validation, message, statusCode: 400 });

/**
 * Reparte una cantidad entre saldos (FIFO). Con `manual`, usa los lotes y ubicaciones
 * indicados; cada uno debe existir entre los saldos bloqueados del almacén.
 */
export function allocate(balances, amount, manual, label) {
  const pending = qty(amount);
  if (manual?.length) {
    const total = manual.reduce((sum, item) => sum.plus(qty(item.quantity)), d(0));
    if (!total.equals(pending)) throw invalid(`${label}: the selected lots must add up to the quantity delivered.`);
    return manual.map((item) => {
      const balance = balances.find((row) => Number(row.inventoryLotId) === item.inventoryLotId && Number(row.locationId) === item.locationId);
      if (!balance || d(balance.quantity).lessThan(qty(item.quantity)))
        throw stockError(`${label}: the selected lot has no stock in that location.`, { inventoryLotId: item.inventoryLotId, locationId: item.locationId });
      return { balance, quantity: qty(item.quantity) };
    });
  }
  let remaining = pending;
  const picks = [];
  for (const balance of balances) {
    if (remaining.lessThanOrEqualTo(0)) break;
    const take = Prisma.Decimal.min(remaining, d(balance.quantity));
    picks.push({ balance, quantity: qty(take) });
    remaining = remaining.minus(take);
  }
  if (remaining.greaterThan(0)) {
    const available = balances.reduce((sum, row) => sum.plus(d(row.quantity)), d(0));
    throw stockError(`${label}: insufficient stock in the warehouse (available ${available.toString()}, required ${pending.toString()}).`, { available: available.toString(), required: pending.toString() });
  }
  return picks;
}

export function createSaleInventory(repository) {
  async function moveCost(companyId, productId, direction, amount, unitCost, client) {
    const current = await repository.lockCostAverage(companyId, productId, client);
    const value = money(amount.times(unitCost));
    const quantityOnHand = qty(direction === 'IN' ? d(current.quantityOnHand).plus(amount) : d(current.quantityOnHand).minus(amount));
    let inventoryValue = money(direction === 'IN' ? d(current.inventoryValue).plus(value) : d(current.inventoryValue).minus(value));
    if (quantityOnHand.lessThan(0)) throw stockError('The sale would leave a negative global stock.', { productId });
    // Sin existencia no queda valor; el redondeo nunca deja un valor negativo.
    if (quantityOnHand.isZero() || inventoryValue.lessThan(0)) inventoryValue = d(0);
    await repository.updateCostAverage(companyId, productId, {
      quantityOnHand, inventoryValue,
      averageUnitCost: quantityOnHand.isZero() ? d(current.averageUnitCost) : money(inventoryValue.dividedBy(quantityOnHand)),
    }, client);
    return current;
  }

  return {
    /**
     * RN-VEN-008: registra una entrega. `lines`: [{ detail, quantity, allocations? }].
     * Por cada lote/ubicación: SALE_ISSUE al costo promedio vigente, saldo y promedio actualizados.
     */
    async deliver(companyId, sale, { warehouseId, deliveryType, vehicleId, driverEmployeeId, receivedByName, receivedByDocument, notes, code }, lines, context, client) {
      const now = new Date();
      const rows = [];
      const perDetail = new Map();
      for (const { detail, quantity, allocations } of lines) {
        const amount = qty(quantity);
        const label = `Line ${detail.lineNumber} (${detail.product?.internalCode ?? detail.productId})`;
        const balances = await repository.lockAvailableBalances(companyId, warehouseId, detail.productId, client);
        const picks = allocate(balances, amount, allocations, label);
        const average = await repository.lockCostAverage(companyId, detail.productId, client);
        let lineCost = d(0);
        for (const { balance, quantity: take } of picks) {
          const changed = await repository.decrementBalance(companyId, Number(balance.balanceId), take, client);
          if (changed.count !== 1) throw stockError(`${label}: the stock changed while delivering. Try again.`);
          const unitCost = money(d(average.averageUnitCost).greaterThan(0) ? average.averageUnitCost : balance.lotUnitCost);
          const totalCost = money(take.times(unitCost));
          await moveCost(companyId, detail.productId, 'OUT', take, unitCost, client);
          const movement = await repository.createMovement({
            companyId, productId: detail.productId, inventoryLotId: Number(balance.inventoryLotId), warehouseId,
            inventoryLocationId: Number(balance.inventoryLocationId), movementType: 'SALE_ISSUE', movementDate: now,
            quantityIn: d(0), quantityOut: take, unitCost, totalCost, referenceType: 'SALE', referenceId: sale.id,
            reason: `Venta ${sale.code}`, confirmedByUserId: context.actorUserId,
          }, client);
          rows.push({
            saleDetailId: detail.id, inventoryLotId: Number(balance.inventoryLotId), inventoryLocationId: Number(balance.inventoryLocationId),
            quantity: take, baseQuantity: qty(take.times(detail.conversionFactor ?? 1)), unitCost, totalCost, inventoryMovementId: movement.id,
          });
          lineCost = lineCost.plus(totalCost);
        }
        perDetail.set(detail.id, { detail, amount, lineCost });
      }
      const costTotal = rows.reduce((sum, row) => sum.plus(row.totalCost), d(0));
      await repository.createDelivery({
        companyId, code, saleId: sale.id, warehouseId, deliveryType, vehicleId: vehicleId ?? null,
        driverEmployeeId: driverEmployeeId ?? null, deliveredAt: now, receivedByName: receivedByName ?? null,
        receivedByDocument: receivedByDocument ?? null, notes: notes ?? null, costTotal, createdByUserId: context.actorUserId,
      }, rows, client);
      let complete = true;
      for (const detail of sale.details) {
        const change = perDetail.get(detail.id);
        const delivered = qty(d(detail.quantityDelivered).plus(change?.amount ?? 0));
        if (delivered.lessThan(qty(detail.quantity))) complete = false;
        if (!change) continue;
        const cost = money(d(detail.costTotal).plus(change.lineCost));
        await repository.updateDetail(companyId, detail.id, {
          quantityDelivered: delivered, costTotal: cost, unitCost: delivered.isZero() ? d(0) : money(cost.dividedBy(delivered)),
        }, client);
      }
      await repository.updateSale(companyId, sale.id, {
        status: complete ? 'DELIVERED' : 'PARTIALLY_DELIVERED',
        costTotal: money(d(sale.costTotal).plus(costTotal)),
        ...(complete ? { deliveredAt: now } : {}),
      }, client);
      return { costTotal, complete };
    },

    /** RN-VEN-011: reingresa lo entregado con REVERSAL al mismo costo, sin borrar los originales. */
    async reverseDeliveries(companyId, sale, reason, context, client) {
      const deliveries = await repository.activeDeliveries(companyId, sale.id, client);
      const now = new Date();
      for (const delivery of deliveries) {
        for (const row of delivery.details) {
          const amount = qty(row.quantity);
          const productId = row.inventoryLot.productId;
          await repository.incrementBalance(companyId, row.inventoryLotId, row.inventoryLocationId, amount, client);
          await moveCost(companyId, productId, 'IN', amount, money(row.unitCost), client);
          await repository.createMovement({
            companyId, productId, inventoryLotId: row.inventoryLotId, warehouseId: delivery.warehouseId,
            inventoryLocationId: row.inventoryLocationId, movementType: 'REVERSAL', movementDate: now,
            quantityIn: amount, quantityOut: d(0), unitCost: row.unitCost, totalCost: row.totalCost,
            referenceType: 'SALE', referenceId: sale.id, reversalOfMovementId: row.inventoryMovementId,
            reason, confirmedByUserId: context.actorUserId,
          }, client);
        }
        await repository.markDeliveryReversed(companyId, delivery.id, client);
      }
      return deliveries.length;
    },
  };
}
