"""
Ejercicio 3 — Cliente MQTTS en Python (suscriptor + publicador).

- Se conecta al bróker por TLS (puerto 8883) verificando el certificado.
- Se suscribe a casa/potenciometro y casa/led/estado e imprime las lecturas en vivo.
- Cada 10 s publica un mensaje en casa/mensaje (llega al ESP32 y a su UART2).
- Escribiendo ON u OFF y Enter, enciende o apaga el LED/relé.

Uso:
    python -m pip install "paho-mqtt>=2"
    python ejercicio3.py
"""
import getpass
import os
import threading
import time
from datetime import datetime

import paho.mqtt.client as mqtt

HOST = os.environ.get("MQTT_HOST", "172-214-154-175.sslip.io")
PORT = int(os.environ.get("MQTT_PORT", "8883"))
TOPICOS = [("casa/potenciometro", 0), ("casa/led/estado", 0), ("casa/status", 0)]


def hora():
    return datetime.now().strftime("%H:%M:%S")


def on_connect(client, userdata, flags, reason_code, properties):
    if reason_code.is_failure:
        print(f"[{hora()}] Conexión rechazada por el bróker: {reason_code}. Revisa usuario y clave (Ctrl+C para salir).")
        client.disconnect()
        return
    cifrado = "TLS" if userdata["tls"] else "sin TLS"
    print(f"[{hora()}] Conectado a {HOST}:{PORT} ({cifrado}) como {userdata['user']}")
    client.subscribe(TOPICOS)


def on_message(client, userdata, msg):
    valor = msg.payload.decode(errors="replace")
    if msg.topic == "casa/potenciometro":
        barra = "#" * (int(valor) // 5) if valor.isdigit() else ""
        print(f"[{hora()}] Potenciómetro: {valor:>3} % {barra}")
    else:
        print(f"[{hora()}] {msg.topic}: {valor}")


def publicador(client, user):
    n = 0
    while True:
        time.sleep(10)
        n += 1
        texto = f"Mensaje #{n} desde Python ({user})"
        client.publish("casa/mensaje", texto, qos=1)
        print(f"[{hora()}] -> casa/mensaje: {texto}")


def main():
    user = os.environ.get("MQTT_USER") or input("Usuario MQTT: ").strip()
    password = os.environ.get("MQTT_PASS") or getpass.getpass("Clave MQTT: ")

    tls = os.environ.get("MQTT_TLS", "1") != "0"
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, userdata={"user": user, "tls": tls})
    client.username_pw_set(user, password)
    if tls:
        client.tls_set()  # usa los certificados raíz del sistema (Let's Encrypt incluido)
    client.on_connect = on_connect
    client.on_message = on_message

    client.connect(HOST, PORT, keepalive=30)
    client.loop_start()
    threading.Thread(target=publicador, args=(client, user), daemon=True).start()

    print("Escribe ON u OFF para controlar el LED (Ctrl+C para salir).")
    try:
        while True:
            orden = input().strip().upper()
            if orden in ("ON", "OFF"):
                client.publish("casa/led", orden, qos=1, retain=True)
                print(f"[{hora()}] -> casa/led: {orden}")
    except (KeyboardInterrupt, EOFError):
        pass
    finally:
        client.loop_stop()
        client.disconnect()


if __name__ == "__main__":
    main()
