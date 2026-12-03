-- ERS v1.1 §6.12: listas de precios y precios de productos con aprobación.
-- AlterTable
ALTER TABLE `customers` ADD COLUMN `price_list_id` INTEGER UNSIGNED NULL;

-- CreateTable
CREATE TABLE `price_lists` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER UNSIGNED NOT NULL,
    `code` VARCHAR(50) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `description` VARCHAR(500) NULL,
    `is_default` BOOLEAN NOT NULL DEFAULT false,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `price_lists_company_active_default_idx`(`company_id`, `is_active`, `is_default`),
    UNIQUE INDEX `price_lists_company_code_key`(`company_id`, `code`),
    UNIQUE INDEX `price_lists_company_name_key`(`company_id`, `name`),
    UNIQUE INDEX `price_lists_id_company_key`(`id`, `company_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_prices` (
    `id` INTEGER UNSIGNED NOT NULL AUTO_INCREMENT,
    `company_id` INTEGER UNSIGNED NOT NULL,
    `price_list_id` INTEGER UNSIGNED NOT NULL,
    `product_id` INTEGER UNSIGNED NOT NULL,
    `unit_price` DECIMAL(18, 6) NOT NULL,
    `min_unit_price` DECIMAL(18, 6) NOT NULL,
    `reference_cost` DECIMAL(18, 6) NOT NULL,
    `margin_percent` DECIMAL(9, 4) NULL,
    `below_cost_confirmed` BOOLEAN NOT NULL DEFAULT false,
    `status` ENUM('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUPERSEDED') NOT NULL DEFAULT 'PENDING_APPROVAL',
    `notes` TEXT NULL,
    `valid_from` DATETIME(3) NULL,
    `valid_to` DATETIME(3) NULL,
    `requested_by_user_id` INTEGER UNSIGNED NOT NULL,
    `approved_by_user_id` INTEGER UNSIGNED NULL,
    `rejected_by_user_id` INTEGER UNSIGNED NULL,
    `rejection_reason` TEXT NULL,
    `approved_at` DATETIME(3) NULL,
    `rejected_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `product_prices_list_product_status_idx`(`company_id`, `price_list_id`, `product_id`, `status`),
    INDEX `product_prices_price_list_company_idx`(`price_list_id`, `company_id`),
    INDEX `product_prices_product_company_idx`(`product_id`, `company_id`),
    INDEX `product_prices_company_status_created_idx`(`company_id`, `status`, `created_at`),
    INDEX `product_prices_requested_by_idx`(`requested_by_user_id`),
    INDEX `product_prices_approved_by_idx`(`approved_by_user_id`),
    INDEX `product_prices_rejected_by_idx`(`rejected_by_user_id`),
    UNIQUE INDEX `product_prices_id_company_key`(`id`, `company_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `customers_price_list_company_idx` ON `customers`(`price_list_id`, `company_id`);

-- AddForeignKey
ALTER TABLE `customers` ADD CONSTRAINT `customers_price_list_id_company_id_fkey` FOREIGN KEY (`price_list_id`, `company_id`) REFERENCES `price_lists`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `price_lists` ADD CONSTRAINT `price_lists_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_prices` ADD CONSTRAINT `product_prices_company_id_fkey` FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_prices` ADD CONSTRAINT `product_prices_price_list_id_company_id_fkey` FOREIGN KEY (`price_list_id`, `company_id`) REFERENCES `price_lists`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_prices` ADD CONSTRAINT `product_prices_product_id_company_id_fkey` FOREIGN KEY (`product_id`, `company_id`) REFERENCES `products`(`id`, `company_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_prices` ADD CONSTRAINT `product_prices_requested_by_user_id_fkey` FOREIGN KEY (`requested_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_prices` ADD CONSTRAINT `product_prices_approved_by_user_id_fkey` FOREIGN KEY (`approved_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_prices` ADD CONSTRAINT `product_prices_rejected_by_user_id_fkey` FOREIGN KEY (`rejected_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;


-- Lista predeterminada «General» por empresa (código LP-000001).
INSERT INTO `price_lists` (`company_id`, `code`, `name`, `description`, `is_default`, `is_active`, `created_at`, `updated_at`)
SELECT `c`.`id`, 'LP-000001', 'General', 'Lista predeterminada de la empresa.', true, true, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
FROM `companies` AS `c`;

INSERT INTO `code_sequences` (`namespace`, `next_value`, `created_at`, `updated_at`)
SELECT CONCAT('price_list:', `c`.`id`), 2, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)
FROM `companies` AS `c`
ON DUPLICATE KEY UPDATE `next_value` = GREATEST(`next_value`, 2);

-- Permisos ERS v1.1 §6.12.5
INSERT INTO `permissions` (`code`,`resource`,`action`,`description`,`scope`,`created_at`)
VALUES
  ('price_lists.read','price_lists','read','Consultar listas de precios.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('price_lists.create','price_lists','create','Registrar listas de precios.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('price_lists.update','price_lists','update','Actualizar listas de precios y la predeterminada.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('price_lists.change_status','price_lists','change_status','Activar o desactivar listas de precios.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('product_prices.read','product_prices','read','Consultar precios, propuestas e historial.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('product_prices.propose','product_prices','propose','Proponer precios individuales o masivos.','COMPANY',CURRENT_TIMESTAMP(3)),
  ('product_prices.approve','product_prices','approve','Aprobar o rechazar propuestas de precio.','COMPANY',CURRENT_TIMESTAMP(3))
ON DUPLICATE KEY UPDATE
  `resource` = VALUES(`resource`),
  `action` = VALUES(`action`),
  `description` = VALUES(`description`),
  `scope` = VALUES(`scope`);

INSERT IGNORE INTO `company_role_permissions` (`role_id`,`permission_id`,`company_id`)
SELECT `cr`.`id`, `p`.`id`, `cr`.`company_id`
FROM `company_roles` AS `cr`
INNER JOIN `permissions` AS `p` ON `p`.`code` IN (
  'price_lists.read','price_lists.create','price_lists.update','price_lists.change_status',
  'product_prices.read','product_prices.propose','product_prices.approve'
)
WHERE `cr`.`code` IN ('OWNER','ADMIN');

INSERT IGNORE INTO `company_role_permissions` (`role_id`,`permission_id`,`company_id`)
SELECT `cr`.`id`, `p`.`id`, `cr`.`company_id`
FROM `company_roles` AS `cr`
INNER JOIN `permissions` AS `p` ON `p`.`code` IN ('price_lists.read','product_prices.read','product_prices.propose')
WHERE `cr`.`code` = 'OPERATOR';

INSERT IGNORE INTO `company_role_permissions` (`role_id`,`permission_id`,`company_id`)
SELECT `cr`.`id`, `p`.`id`, `cr`.`company_id`
FROM `company_roles` AS `cr`
INNER JOIN `permissions` AS `p` ON `p`.`code` IN ('price_lists.read','product_prices.read')
WHERE `cr`.`code` = 'READ_ONLY';
