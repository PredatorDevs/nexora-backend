-- ERS v1.1 §6.9.6–6.9.9.2: saldos y Kardex apuntan a inventory_locations.
-- Migración de datos escrita a mano: no se pierde ningún saldo ni movimiento.

-- 1. Una ubicación de inventario WAREHOUSE por cada ubicación física existente.
INSERT INTO `inventory_locations` (`company_id`, `location_type`, `location_id`, `is_active`, `created_at`, `updated_at`)
SELECT `l`.`company_id`, 'WAREHOUSE', `l`.`id`, `l`.`is_active`, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
FROM `locations` AS `l`
LEFT JOIN `inventory_locations` AS `il` ON `il`.`location_id` = `l`.`id` AND `il`.`company_id` = `l`.`company_id`
WHERE `il`.`id` IS NULL;

-- 2. Columnas nuevas, aún nulas, y relleno desde location_id.
ALTER TABLE `inventory_location_details` ADD COLUMN `inventory_location_id` INTEGER UNSIGNED NULL;
ALTER TABLE `inventory_movements` ADD COLUMN `inventory_location_id` INTEGER UNSIGNED NULL;

UPDATE `inventory_location_details` AS `d`
INNER JOIN `inventory_locations` AS `il` ON `il`.`location_id` = `d`.`location_id` AND `il`.`company_id` = `d`.`company_id`
SET `d`.`inventory_location_id` = `il`.`id`;

-- location_id nulo = zona de recepción: queda nulo también en la columna nueva.
UPDATE `inventory_movements` AS `m`
INNER JOIN `inventory_locations` AS `il` ON `il`.`location_id` = `m`.`location_id` AND `il`.`company_id` = `m`.`company_id`
SET `m`.`inventory_location_id` = `il`.`id`
WHERE `m`.`location_id` IS NOT NULL;

-- 3. Verificación: aborta si quedó algún saldo o movimiento sin repuntar
--    antes de cualquier cambio destructivo: insertar NULL en una columna NOT NULL
--    falla en modo estricto (STRICT_TRANS_TABLES, activo por defecto en RDS).
CREATE TEMPORARY TABLE `stage2_check` (`pending` INT NOT NULL);
INSERT INTO `stage2_check` (`pending`)
SELECT CASE WHEN COUNT(*) = 0 THEN 0 ELSE NULL END
FROM (
  SELECT `id` FROM `inventory_location_details` WHERE `inventory_location_id` IS NULL
  UNION ALL
  SELECT `id` FROM `inventory_movements` WHERE `location_id` IS NOT NULL AND `inventory_location_id` IS NULL
) AS `pending_rows`;
DROP TEMPORARY TABLE `stage2_check`;

-- 4. Retirar llaves e índices de location_id.
ALTER TABLE `inventory_location_details` DROP FOREIGN KEY `inventory_location_details_company_id_fkey`;
ALTER TABLE `inventory_location_details` DROP FOREIGN KEY `inventory_location_details_location_id_company_id_fkey`;
ALTER TABLE `inventory_movements` DROP FOREIGN KEY `inventory_movements_company_id_fkey`;
ALTER TABLE `inventory_movements` DROP FOREIGN KEY `inventory_movements_location_id_company_id_fkey`;

DROP INDEX `inventory_location_details_location_idx` ON `inventory_location_details`;
DROP INDEX `inventory_location_details_lot_location_key` ON `inventory_location_details`;
DROP INDEX `inventory_movements_location_date_idx` ON `inventory_movements`;

-- MySQL crea un índice implícito con el nombre de la FK cuando no hay uno utilizable;
-- se elimina solo si existe.
SET @sql = (SELECT IF(COUNT(*) > 0,
  'DROP INDEX `inventory_location_details_location_id_company_id_fkey` ON `inventory_location_details`', 'DO 0')
  FROM information_schema.statistics
  WHERE table_schema = DATABASE() AND table_name = 'inventory_location_details'
    AND index_name = 'inventory_location_details_location_id_company_id_fkey');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(COUNT(*) > 0,
  'DROP INDEX `inventory_movements_location_id_company_id_fkey` ON `inventory_movements`', 'DO 0')
  FROM information_schema.statistics
  WHERE table_schema = DATABASE() AND table_name = 'inventory_movements'
    AND index_name = 'inventory_movements_location_id_company_id_fkey');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 5. Columnas definitivas.
ALTER TABLE `inventory_location_details` DROP COLUMN `location_id`,
    MODIFY `inventory_location_id` INTEGER UNSIGNED NOT NULL;
ALTER TABLE `inventory_movements` DROP COLUMN `location_id`;

-- 6. Índices y llaves nuevos.
CREATE INDEX `inventory_location_details_inventory_location_idx` ON `inventory_location_details`(`company_id`, `inventory_location_id`);
CREATE INDEX `inventory_location_details_inventory_location_company_idx` ON `inventory_location_details`(`inventory_location_id`, `company_id`);
CREATE UNIQUE INDEX `inventory_location_details_lot_inventory_location_key` ON `inventory_location_details`(`company_id`, `inventory_lot_id`, `inventory_location_id`);
CREATE INDEX `inventory_movements_inventory_location_date_idx` ON `inventory_movements`(`company_id`, `warehouse_id`, `inventory_location_id`, `movement_date`);
CREATE INDEX `inventory_movements_inventory_location_company_idx` ON `inventory_movements`(`inventory_location_id`, `company_id`);

ALTER TABLE `inventory_location_details` ADD CONSTRAINT `inventory_location_details_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `inventory_location_details` ADD CONSTRAINT `inventory_location_details_inventory_location_id_company_id_fkey` FOREIGN KEY (`inventory_location_id`, `company_id`) REFERENCES `inventory_locations`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `inventory_movements` ADD CONSTRAINT `inventory_movements_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `inventory_movements` ADD CONSTRAINT `inventory_movements_inventory_location_id_company_id_fkey` FOREIGN KEY (`inventory_location_id`, `company_id`) REFERENCES `inventory_locations`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;
