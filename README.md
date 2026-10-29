# GoWayki Cloud IoT Enterprise — Azure Platform

Plataforma IoT profesional desplegada en Azure (Ubuntu 24.04). Incluye supervisión analógica y control de actuadores en tiempo real mediante MQTT y una interfaz Apple macOS Liquid Glass.

## Arquitectura del Sistema
- **Servidor:** Azure VM Ubuntu 24.04 (`GoWaykiTEC`)
- **Dominio SSL:** https://172-214-154-175.sslip.io
- **Broker MQTT:** Mosquitto en puerto 1883 (Usuario: `sebastian_r` / Clave: `101301`)
- **Autenticación Web:** Usuario `sebastian_admin` con clave `Sheepstiller10`

## Ficha Tecnológica ESP32
- **Tópico Potenciómetro (ADC):** `casa/potenciometro` (GPIO 34)
- **Tópico Relé / Actuador:** `casa/led` (GPIO 2)
- **Tópico Keep-Alive / LWT:** `casa/status` (ONLINE / OFFLINE)

Developed by Fabricio Sebastian Rojas Agüero — Tecsup
