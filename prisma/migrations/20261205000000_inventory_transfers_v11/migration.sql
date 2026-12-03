-- ERS v1.1 §6.9.13, §6.9.20–22: traslados con vehículo y conductor, autorización,
-- recepción parcial y discrepancias. Migración escrita a mano para conservar datos.

-- 1. Estados: ampliar el enum con los valores nuevos, convertir y retirar los viejos.
ALTER TABLE `inventory_transfers` MODIFY `status`
  ENUM('PREPARATION', 'INCIDENT', 'DRAFT', 'AUTHORIZED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED', 'RECEIVED', 'WITH_DISCREPANCY', 'CANCELLED')
  NOT NULL DEFAULT 'DRAFT';
UPDATE `inventory_transfers` SET `status` = 'DRAFT' WHERE `status` = 'PREPARATION';
UPDATE `inventory_transfers` SET `status` = 'WITH_DISCREPANCY' WHERE `status` = 'INCIDENT';
ALTER TABLE `inventory_transfers` MODIFY `status`
  ENUM('DRAFT', 'AUTHORIZED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED', 'RECEIVED', 'WITH_DISCREPANCY', 'CANCELLED')
  NOT NULL DEFAULT 'DRAFT';

-- 2. Cabecera: tipo, vehículo, conductor, fecha y trazabilidad de autorización/discrepancias.
ALTER TABLE `inventory_transfers`
    ADD COLUMN `transfer_type` ENUM('TRANSFER', 'RELOCATION') NOT NULL DEFAULT 'TRANSFER',
    ADD COLUMN `vehicle_id` INTEGER UNSIGNED NULL,
    ADD COLUMN `driver_employee_id` INTEGER UNSIGNED NULL,
    ADD COLUMN `transfer_date` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD COLUMN `resolution_notes` TEXT NULL,
    ADD COLUMN `authorized_by_user_id` INTEGER UNSIGNED NULL,
    ADD COLUMN `discrepancy_by_user_id` INTEGER UNSIGNED NULL,
    ADD COLUMN `resolved_by_user_id` INTEGER UNSIGNED NULL,
    ADD COLUMN `authorized_at` DATETIME(3) NULL,
    ADD COLUMN `discrepancy_at` DATETIME(3) NULL,
    ADD COLUMN `resolved_at` DATETIME(3) NULL;

-- Las reubicaciones v1.0 se guardaban como traslados con origen = destino.
UPDATE `inventory_transfers` SET `transfer_type` = 'RELOCATION'
WHERE `source_warehouse_id` = `destination_warehouse_id`;
UPDATE `inventory_transfers` SET `transfer_date` = `created_at`;

-- 3. Detalle: quantity -> quantity_requested (renombrado, sin perder datos) y cantidades nuevas.
-- MySQL no permite renombrar una columna usada por un CHECK (error 3959): se recrea.
ALTER TABLE `inventory_transfer_details` DROP CHECK `inventory_transfer_details_quantity_check`;
ALTER TABLE `inventory_transfer_details`
    RENAME COLUMN `quantity` TO `quantity_requested`;
ALTER TABLE `inventory_transfer_details`
    ADD CONSTRAINT `inventory_transfer_details_quantity_requested_check` CHECK (`quantity_requested` > 0);
ALTER TABLE `inventory_transfer_details`
    ADD COLUMN `quantity_dispatched` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    ADD COLUMN `quantity_received` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    ADD COLUMN `quantity_discrepancy` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    ADD COLUMN `quantity_written_off` DECIMAL(18, 4) NOT NULL DEFAULT 0,
    ADD COLUMN `discrepancy_type` ENUM('SHORTAGE', 'DAMAGE') NULL,
    ADD COLUMN `discrepancy_notes` TEXT NULL;

-- v1.0 despachaba y recibía siempre la cantidad completa.
UPDATE `inventory_transfer_details` AS `d`
INNER JOIN `inventory_transfers` AS `t` ON `t`.`id` = `d`.`inventory_transfer_id`
SET `d`.`quantity_dispatched` = `d`.`quantity_requested`
WHERE `t`.`status` IN ('IN_TRANSIT', 'WITH_DISCREPANCY', 'RECEIVED');
UPDATE `inventory_transfer_details` AS `d`
INNER JOIN `inventory_transfers` AS `t` ON `t`.`id` = `d`.`inventory_transfer_id`
SET `d`.`quantity_received` = `d`.`quantity_requested`
WHERE `t`.`status` = 'RECEIVED';

-- 4. Índices y llaves.
CREATE INDEX `inventory_transfers_authorized_by_idx` ON `inventory_transfers`(`authorized_by_user_id`);
CREATE INDEX `inventory_transfers_discrepancy_by_idx` ON `inventory_transfers`(`discrepancy_by_user_id`);
CREATE INDEX `inventory_transfers_resolved_by_idx` ON `inventory_transfers`(`resolved_by_user_id`);
CREATE INDEX `inventory_transfers_vehicle_status_idx` ON `inventory_transfers`(`vehicle_id`, `company_id`, `status`);
CREATE INDEX `inventory_transfers_driver_status_idx` ON `inventory_transfers`(`driver_employee_id`, `company_id`, `status`);

ALTER TABLE `inventory_transfers` ADD CONSTRAINT `inventory_transfers_authorized_by_user_id_fkey` FOREIGN KEY (`authorized_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `inventory_transfers` ADD CONSTRAINT `inventory_transfers_discrepancy_by_user_id_fkey` FOREIGN KEY (`discrepancy_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `inventory_transfers` ADD CONSTRAINT `inventory_transfers_resolved_by_user_id_fkey` FOREIGN KEY (`resolved_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `inventory_transfers` ADD CONSTRAINT `inventory_transfers_vehicle_id_company_id_fkey` FOREIGN KEY (`vehicle_id`, `company_id`) REFERENCES `vehicles`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `inventory_transfers` ADD CONSTRAINT `inventory_transfers_driver_employee_id_company_id_fkey` FOREIGN KEY (`driver_employee_id`, `company_id`) REFERENCES `employees`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- 5. Permisos ERS v1.1 §6.9.17 (vocabulario normalizado).
INSERT INTO `permissions` (`code`,`resource`,`action`,`description`,`scope`,`created_at`)
VALUES
  ('inventory.transfers_authorize','inventory','transfers_authorize','Autorizar traslados de inventario.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('inventory.transfers_resolve','inventory','transfers_resolve','Registrar y resolver discrepancias de traslados.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('inventory.transit_read','inventory','transit_read','Consultar mercancía en tránsito.','COMPANY',CURRENT_TIMESTAMP(3))
ON DUPLICATE KEY UPDATE
  `resource` = VALUES(`resource`),
  `action` = VALUES(`action`),
  `description` = VALUES(`description`),
  `scope` = VALUES(`scope`);

INSERT IGNORE INTO `company_role_permissions` (`role_id`,`permission_id`,`company_id`)
SELECT `cr`.`id`, `p`.`id`, `cr`.`company_id`
FROM `company_roles` AS `cr`
INNER JOIN `permissions` AS `p` ON `p`.`code` IN ('inventory.transfers_authorize','inventory.transfers_resolve','inventory.transit_read')
WHERE `cr`.`code` IN ('OWNER','ADMIN');

INSERT IGNORE INTO `company_role_permissions` (`role_id`,`permission_id`,`company_id`)
SELECT `cr`.`id`, `p`.`id`, `cr`.`company_id`
FROM `company_roles` AS `cr`
INNER JOIN `permissions` AS `p` ON `p`.`code` = 'inventory.transit_read'
WHERE `cr`.`code` IN ('OPERATOR','READ_ONLY');
