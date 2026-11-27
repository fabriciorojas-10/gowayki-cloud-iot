#!/usr/bin/env python3
"""Genera los sketches de Wokwi del Lab 14 a partir del firmware real de semana14-db-emergentes/firmware.

Solo cambia lo que el simulador necesita: los datos de secrets.h van dentro del sketch, se usa MQTT sin TLS
(bróker público de pruebas) y los tópicos usan MQTT_ID ("sebastian") en vez del usuario de login.
Uso:  python3 lab14-mysql/wokwi/generar-sketches.py
"""
from pathlib import Path

AQUI = Path(__file__).resolve().parent
FW = AQUI.parents[1] / "semana14-db-emergentes" / "firmware"
SECRETS = '''// ---- secrets.h del simulador Wokwi (en el ESP32 real va en secrets.h, con el bróker MQTTS del curso) ----
#define WIFI_SSID   "Wokwi-GUEST"
#define WIFI_PASS   ""
#define MQTT_HOST   "public.cloud.shiftr.io"   // bróker público de pruebas: usuario y clave "public"
#define MQTT_PORT   1883
#define MQTT_USER   "public"
#define MQTT_PASS   "public"
#define MQTT_ID     "sebastian"                // tópicos planta/sebastian/... (los mismos que en la VM)
// ----------------------------------------------------------------------------------------------------------
'''

for carpeta, salida in [("reto2_crud_esp32", "reto2_crud"), ("reto3_acceso_esp32", "reto3_acceso")]:
    s = (FW / carpeta / f"{carpeta}.ino").read_text(encoding="utf-8")
    s = s.replace('#include "secrets.h"\n', SECRETS).replace('#include "root_ca.h"\n', "")
    s = s.replace("#include <WiFiClientSecure.h>\n", "")
    s = s.replace("WiFiClientSecure net;", "WiFiClient net;  // sin TLS en el simulador")
    s = s.replace("  net.setCACert(ROOT_CA);\n", "")
    s = s.replace('String("planta/") + MQTT_USER', 'String("planta/") + MQTT_ID')
    s = s.replace('"\\",\\"operador\\":\\"" + MQTT_USER', '"\\",\\"operador\\":\\"" + MQTT_ID')
    s = s.replace('Serial.println("OK (TLS)")', 'Serial.println("OK")')
    assert "ROOT_CA" not in s and "planta/\") + MQTT_USER" not in s, carpeta
    (AQUI / salida / "sketch.ino").write_text(s, encoding="utf-8")
    print(salida, "OK")
