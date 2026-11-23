#!/usr/bin/env python3
"""
Prueba del cableado del paradero smart, sin internet ni panel.

    sudo systemctl stop gowayki-pi          # solo si el agente ya está instalado (usa los mismos pines)
    python3 probar_cableado.py

1. Prende los 3 LED uno por uno (LED 1 → LED 2 → LED 3): así sabes cuál es cuál y si alguno está al revés.
2. Sube y baja el brillo de los 3 a la vez (comprueba el PWM del modo ahorro).
3. Durante 2 minutos muestra lo que ven los dos PIR y prende los LED cuando detectan movimiento.

Ctrl+C para salir. Al terminar, vuelve a iniciar el agente con:  sudo systemctl start gowayki-pi
"""
import sys
import time

PIR = {'PIR 1': 17, 'PIR 2': 27}                   # GPIO (BCM) → pines físicos 11 y 13
LEDS = {'LED 1': 22, 'LED 2': 23, 'LED 3': 24}     # GPIO (BCM) → pines físicos 15, 16 y 18

try:
    from gpiozero import DigitalInputDevice, PWMLED
except ImportError:
    sys.exit('Falta gpiozero. Instálalo con:  sudo apt install -y python3-gpiozero python3-lgpio')

try:
    leds = {n: PWMLED(g) for n, g in LEDS.items()}
    pirs = {n: DigitalInputDevice(g, pull_up=False) for n, g in PIR.items()}
except Exception as e:  # noqa: BLE001
    sys.exit(f'No pude usar los GPIO ({e}).\n'
             'Si el agente GoWayki está corriendo, detenlo primero:  sudo systemctl stop gowayki-pi')

try:
    print('1) LED uno por uno (2 s cada uno). Si uno no prende, dale vuelta: pata larga hacia la resistencia.')
    for nombre, led in leds.items():
        print(f'   {nombre} (GPIO{LEDS[nombre]}) encendido')
        led.on()
        time.sleep(2)
        led.off()

    print('2) Brillo de los 3: sube y baja dos veces')
    for _ in range(2):
        for paso in list(range(0, 101, 5)) + list(range(100, -1, -5)):
            for led in leds.values():
                led.value = paso / 100
            time.sleep(0.03)

    print('3) Sensores PIR durante 2 minutos. Muévete frente a cada uno.')
    print('   (Recién encendidos tardan hasta 1 minuto en estabilizarse: al inicio pueden marcar movimiento solos.)')
    antes = None
    fin = time.time() + 120
    while time.time() < fin:
        ahora = {n: p.is_active for n, p in pirs.items()}
        alguien = any(ahora.values())
        for led in leds.values():
            led.value = 1 if alguien else 0.15   # con gente al 100 %, sin gente en ahorro (15 %)
        if ahora != antes:
            estado = '  ·  '.join(f'{n}: {"MOVIMIENTO" if v else "quieto"}' for n, v in ahora.items())
            print(f'   {time.strftime("%H:%M:%S")}  {estado}  →  LED {"100 %" if alguien else "15 % (ahorro)"}')
            antes = ahora
        time.sleep(0.2)
    print('Listo: si viste los 3 LED y los dos PIR cambiar, el cableado está bien.')
except KeyboardInterrupt:
    print('\nPrueba interrumpida.')
finally:
    for led in leds.values():
        led.off()
        led.close()
    for p in pirs.values():
        p.close()
