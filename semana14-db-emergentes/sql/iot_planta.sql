-- Semana 14 — Base de datos iot_planta_<nombre> en MySQL 8 (Retos 1, 2 y 3)
-- La carga deploy/crear-espacio-integrante.sh, cambiando iot_planta por iot_planta_<nombre>.
-- Se puede volver a ejecutar: no borra los datos que ya existan.

SET NAMES utf8mb4;

CREATE DATABASE IF NOT EXISTS iot_planta
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE iot_planta;

-- Reto 2: incidencias que registra la botonera del ESP32 (CRUD)
CREATE TABLE IF NOT EXISTS registros (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  dispositivo VARCHAR(40)  NOT NULL DEFAULT 'esp32',
  operador    VARCHAR(40)  NOT NULL,
  area        VARCHAR(40)  NOT NULL DEFAULT 'Planta',
  incidencia  VARCHAR(120) NOT NULL,
  estado      ENUM('ABIERTA','EN PROCESO','RESUELTA') NOT NULL DEFAULT 'ABIERTA',
  valor       INT          NOT NULL DEFAULT 0,
  creado      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado TIMESTAMP    NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB;

-- Reto 3: trabajadores autorizados. La clave se guarda como hash SHA-256, nunca en texto plano.
CREATE TABLE IF NOT EXISTS usuarios (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  usuario    VARCHAR(40)  NOT NULL,
  clave_hash CHAR(64)     NOT NULL,
  nombre     VARCHAR(80)  NOT NULL,
  activo     TINYINT(1)   NOT NULL DEFAULT 1,
  creado     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_usuario (usuario)
) ENGINE=InnoDB;

-- Reto 3: historial de cada intento en la barrera (evidencia de la consulta en tiempo real)
CREATE TABLE IF NOT EXISTS accesos (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  dispositivo VARCHAR(40)  NOT NULL,
  usuario     VARCHAR(40)  NOT NULL,
  resultado   ENUM('PERMITIDO','DENEGADO') NOT NULL,
  motivo      VARCHAR(80)  NOT NULL DEFAULT '',
  fecha       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_fecha (fecha)
) ENGINE=InnoDB;

-- Credenciales de prueba (usuario / clave):
--   admin / Admin2026        sebastian, nicolas, leonardo, avril, sharon / Planta2026
--   visitante / Planta2026   (activo = 0: debe ser DENEGADO aunque la clave sea correcta)
INSERT IGNORE INTO usuarios (usuario, clave_hash, nombre, activo) VALUES
  ('admin',     SHA2('Admin2026', 256),  'Administrador',   1),
  ('sebastian', SHA2('Planta2026', 256), 'Sebastian',       1),
  ('nicolas',   SHA2('Planta2026', 256), 'Nicolás',         1),
  ('leonardo',  SHA2('Planta2026', 256), 'Leonardo',        1),
  ('avril',     SHA2('Planta2026', 256), 'Avril',           1),
  ('sharon',    SHA2('Planta2026', 256), 'Sharon',          1),
  ('visitante', SHA2('Planta2026', 256), 'Visitante',       0);

-- Un par de incidencias de ejemplo para que la tabla no arranque vacía
INSERT INTO registros (dispositivo, operador, area, incidencia, estado, valor)
SELECT 'servidor', 'admin', 'Línea 1', 'Registro de prueba del Reto 1', 'RESUELTA', 0
WHERE NOT EXISTS (SELECT 1 FROM registros);
