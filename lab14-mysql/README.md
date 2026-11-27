# Laboratorio 14: Bases de datos (MariaDB/MySQL, phpMyAdmin y Node-RED)

El código del laboratorio está en `../semana14-db-emergentes/`: el SQL, los flujos de Node-RED, el firmware del ESP32 y los scripts de la VM. Esta carpeta tiene lo que se agregó para el informe.

| Archivo | Para qué |
|---|---|
| `wokwi/reto2_crud/`, `wokwi/reto3_acceso/` | Proyectos de Wokwi: botonera CRUD y barrera de acceso (LED verde, LED rojo y servo) |
| `wokwi/generar-sketches.py` | Genera los `sketch.ino` de Wokwi a partir del firmware real. Pone los datos del simulador, sin TLS, con tópicos `planta/sebastian/...` |
| `informe/generar-informe.py` | Llena `plantilla-lab14.docx` con el desarrollo, las capturas, el código, las observaciones y las conclusiones |
| `informe/capturas/` | Capturas del informe |
| `informe/LAB14_Bases_de_Datos_Rojas.docx` / `.pdf` | Informe |

## Cómo se tomaron las capturas

- **Ejercicio 1:**
  - MariaDB 10.11, `mariadb-secure-installation`, phpMyAdmin 5.2.2 con NGINX y PHP-FPM: en una réplica de Ubuntu 24.04.
  - Subdominio: el phpMyAdmin real de la VM en `https://db-sebastian.172-214-154-175.sslip.io/`.
  - La captura del certificado (candado del navegador) se toma desde el navegador.
- **Ejercicio 2:**
  - CRUD con el flujo `flows-integrantes/flows-sebastian.json` y el nodo `node-red-node-mysql`, sobre la base `iot_planta_sebastian`.
  - El debug **SQL enviado a MySQL** muestra cada sentencia.
- **Ejercicio 3:**
  - ESP32 en Wokwi (`wokwi/reto3_acceso`) contra el mismo flujo, por un bróker MQTT público de pruebas.
  - La validación se hace en MariaDB, y cada intento queda en la tabla `accesos`.

## Regenerar

```bash
python3 lab14-mysql/wokwi/generar-sketches.py
```

```bash
python3 lab14-mysql/informe/generar-informe.py
```

Si falta una captura en `informe/capturas/`, el informe deja un recuadro **PENDIENTE**. Guarda la imagen con ese nombre y vuelve a generar el informe.
