-- CreateTable
CREATE TABLE `employees` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER UNSIGNED NOT NULL,
    `code` VARCHAR(50) NOT NULL,
    `first_names` VARCHAR(120) NOT NULL,
    `last_names` VARCHAR(120) NOT NULL,
    `dui` VARCHAR(10) NULL,
    `email` VARCHAR(191) NULL,
    `phone` VARCHAR(30) NULL,
    `job_title` VARCHAR(120) NULL,
    `branch_id` INTEGER UNSIGNED NOT NULL,
    `is_driver` BOOLEAN NOT NULL DEFAULT false,
    `driver_license_number` VARCHAR(30) NULL,
    `driver_license_expires_at` DATE NULL,
    `membership_id` INTEGER UNSIGNED NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `employees_company_active_name_idx`(`company_id`, `is_active`, `last_names`),
    INDEX `employees_company_driver_idx`(`company_id`, `is_driver`, `is_active`),
    INDEX `employees_branch_company_idx`(`branch_id`, `company_id`),
    UNIQUE INDEX `employees_company_code_key`(`company_id`, `code`),
    UNIQUE INDEX `employees_company_dui_key`(`company_id`, `dui`),
    UNIQUE INDEX `employees_membership_company_key`(`membership_id`, `company_id`),
    UNIQUE INDEX `employees_id_company_key`(`id`, `company_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `vehicles` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER UNSIGNED NOT NULL,
    `code` VARCHAR(50) NOT NULL,
    `plate` VARCHAR(15) NOT NULL,
    `brand` VARCHAR(80) NOT NULL,
    `model` VARCHAR(80) NOT NULL,
    `year` SMALLINT UNSIGNED NULL,
    `vehicle_type` ENUM('PICKUP', 'PANEL', 'TRUCK', 'MOTORCYCLE', 'OTHER') NOT NULL,
    `capacity_kg` DECIMAL(12, 2) NULL,
    `responsible_employee_id` INTEGER UNSIGNED NULL,
    `base_warehouse_id` INTEGER UNSIGNED NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `vehicles_company_active_plate_idx`(`company_id`, `is_active`, `plate`),
    INDEX `vehicles_responsible_company_idx`(`responsible_employee_id`, `company_id`),
    INDEX `vehicles_base_warehouse_company_idx`(`base_warehouse_id`, `company_id`),
    UNIQUE INDEX `vehicles_company_code_key`(`company_id`, `code`),
    UNIQUE INDEX `vehicles_company_plate_key`(`company_id`, `plate`),
    UNIQUE INDEX `vehicles_id_company_key`(`id`, `company_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `vehicle_locations` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER UNSIGNED NOT NULL,
    `vehicle_id` INTEGER UNSIGNED NOT NULL,
    `warehouse_id` INTEGER UNSIGNED NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `vehicle_locations_warehouse_company_idx`(`warehouse_id`, `company_id`),
    UNIQUE INDEX `vehicle_locations_vehicle_company_key`(`vehicle_id`, `company_id`),
    UNIQUE INDEX `vehicle_locations_id_company_key`(`id`, `company_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `inventory_locations` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER UNSIGNED NOT NULL,
    `location_type` ENUM('WAREHOUSE', 'VEHICLE') NOT NULL,
    `location_id` INTEGER UNSIGNED NULL,
    `vehicle_location_id` INTEGER UNSIGNED NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `inventory_locations_company_type_idx`(`company_id`, `location_type`, `is_active`),
    UNIQUE INDEX `inventory_locations_location_company_key`(`location_id`, `company_id`),
    UNIQUE INDEX `inventory_locations_vehicle_location_company_key`(`vehicle_location_id`, `company_id`),
    UNIQUE INDEX `inventory_locations_id_company_key`(`id`, `company_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `employees` ADD CONSTRAINT `employees_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employees` ADD CONSTRAINT `employees_branch_id_company_id_fkey` FOREIGN KEY (`branch_id`, `company_id`) REFERENCES `branches`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employees` ADD CONSTRAINT `employees_membership_id_company_id_fkey` FOREIGN KEY (`membership_id`, `company_id`) REFERENCES `company_memberships`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `vehicles` ADD CONSTRAINT `vehicles_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `vehicles` ADD CONSTRAINT `vehicles_responsible_employee_id_company_id_fkey` FOREIGN KEY (`responsible_employee_id`, `company_id`) REFERENCES `employees`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `vehicles` ADD CONSTRAINT `vehicles_base_warehouse_id_company_id_fkey` FOREIGN KEY (`base_warehouse_id`, `company_id`) REFERENCES `warehouses`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `vehicle_locations` ADD CONSTRAINT `vehicle_locations_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `vehicle_locations` ADD CONSTRAINT `vehicle_locations_vehicle_id_company_id_fkey` FOREIGN KEY (`vehicle_id`, `company_id`) REFERENCES `vehicles`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `vehicle_locations` ADD CONSTRAINT `vehicle_locations_warehouse_id_company_id_fkey` FOREIGN KEY (`warehouse_id`, `company_id`) REFERENCES `warehouses`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_locations` ADD CONSTRAINT `inventory_locations_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory_locations` ADD CONSTRAINT `inventory_locations_location_id_company_id_fkey` FOREIGN KEY (`location_id`, `company_id`) REFERENCES `locations`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `inventory_locations` ADD CONSTRAINT `inventory_locations_vehicle_location_id_company_id_fkey` FOREIGN KEY (`vehicle_location_id`, `company_id`) REFERENCES `vehicle_locations`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;


-- ERS v1.1 §6.9.9.2: exactamente una referencia según el tipo de ubicación.
-- MySQL (error 3823) no admite CHECK sobre columnas de FK con ON UPDATE CASCADE;
-- por eso esas dos FK usan ON UPDATE RESTRICT (los id nunca cambian).
ALTER TABLE `inventory_locations` ADD CONSTRAINT `inventory_locations_single_reference_chk` CHECK (
  (`location_type` = 'WAREHOUSE' AND `location_id` IS NOT NULL AND `vehicle_location_id` IS NULL)
  OR (`location_type` = 'VEHICLE' AND `vehicle_location_id` IS NOT NULL AND `location_id` IS NULL)
);

-- Permisos ERS v1.1 §6.10.4
INSERT INTO `permissions` (`code`,`resource`,`action`,`description`,`scope`,`created_at`)
VALUES
  ('employees.read','employees','read','Consultar empleados.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('employees.create','employees','create','Registrar empleados.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('employees.update','employees','update','Actualizar empleados.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('employees.change_status','employees','change_status','Activar o desactivar empleados.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('vehicles.read','vehicles','read','Consultar vehículos.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('vehicles.create','vehicles','create','Registrar vehículos.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('vehicles.update','vehicles','update','Actualizar vehículos.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('vehicles.change_status','vehicles','change_status','Activar o desactivar vehículos.','COMPANY',CURRENT_TIMESTAMP(3))
ON DUPLICATE KEY UPDATE
  `resource` = VALUES(`resource`),
  `action` = VALUES(`action`),
  `description` = VALUES(`description`),
  `scope` = VALUES(`scope`);

INSERT IGNORE INTO `company_role_permissions` (`role_id`,`permission_id`,`company_id`)
SELECT `cr`.`id`, `p`.`id`, `cr`.`company_id`
FROM `company_roles` AS `cr`
INNER JOIN `permissions` AS `p` ON `p`.`code` IN (
  'employees.read','employees.create','employees.update','employees.change_status',
  'vehicles.read','vehicles.create','vehicles.update','vehicles.change_status'
)
WHERE `cr`.`code` IN ('OWNER','ADMIN');

INSERT IGNORE INTO `company_role_permissions` (`role_id`,`permission_id`,`company_id`)
SELECT `cr`.`id`, `p`.`id`, `cr`.`company_id`
FROM `company_roles` AS `cr`
INNER JOIN `permissions` AS `p` ON `p`.`code` IN ('employees.read','vehicles.read')
WHERE `cr`.`code` IN ('OPERATOR','READ_ONLY');
