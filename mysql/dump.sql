-- !!!!!!!!!!!!!!!
-- EDIT ALL TABLES NAMES FOR PRODUCTION
-- !!!!!!!!!!!!!!!

--
-- Database: `notida`
--

CREATE TABLE `notes` (
  `id` CHAR(36) NOT NULL,
  `title` text NOT NULL,
  `content` longtext,
  `historic` longtext,
  `color` varchar(63) NOT NULL DEFAULT 'bg-default',
  `creationDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updateDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `hiddenNote` tinyint NOT NULL DEFAULT '0',
  `pinnedNote` tinyint NOT NULL DEFAULT '0',
  `category` varchar(63) DEFAULT NULL,
  `link` varchar(63) DEFAULT NULL,
  `sharedTitle` text DEFAULT NULL,
  `sharedContent` longtext DEFAULT NULL,
  `shareKey` text DEFAULT NULL,
  `oneTimeAccess` tinyint NOT NULL DEFAULT '0',
  `reminder` varchar(63) DEFAULT NULL,
  `userId` CHAR(36) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_as_ci;

CREATE TABLE `users` (
  `id` CHAR(36) NOT NULL,
  `name` varchar(63) NOT NULL,
  `psswd` varchar(255) NOT NULL,
  `wrappedDek` text DEFAULT NULL, 
  `creationDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `lastLogin` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `totpSecret` VARCHAR(255) NULL,
  `totpLastStep` BIGINT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_as_ci;

ALTER TABLE `notes`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `link` (`link`),
  ADD KEY (`userId`);

ALTER TABLE `users`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `name` (`name`);

ALTER TABLE `notes`
  ADD CONSTRAINT `notes_ibfk_1` FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
COMMIT;
