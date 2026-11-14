# Laboratorio S13 — Integración Continua con Jenkins (en la VM de Azure)

La guía está escrita para una EC2 de AWS. Aquí se hace lo mismo sobre nuestra VM, sin tocar el panel, Mosquitto ni Node-RED.

## Diferencias con la guía (y por qué)

| Guía | Aquí | Motivo |
|---|---|---|
| Crear EC2 y conectarse con `.pem` (pasos 1–2) | Se usa la VM de Azure por SSH | Ya existe |
| Solo JDK 17 | JDK 17 **y** JDK 21; Jenkins y el build usan el 21 | El `pom.xml` de petclinic declara `java.version` 21: con el 17 `mvn compile` falla |
| `http://IP:8080` con el puerto 8080 abierto | `https://jenkins.172-214-154-175.sslip.io` por NGINX | Jenkins escucha solo en `127.0.0.1`; no se abre ningún puerto nuevo en Azure y la clave viaja cifrada |
| Usuario `test` / clave `test` | Usuario propio con clave fuerte | Jenkins queda en internet y puede ejecutar comandos en la VM |
| Root de MySQL con clave `Tecsup2023$`, `admin` con `A$dmin123` | Root sigue entrando solo con `sudo mysql`; `admin` con clave aleatoria | Las claves de la guía son públicas. La clave queda en `/root/lab-jenkins-credenciales.txt` |
| Webhook a `http://IP:8080/github-webhook/` | `https://jenkins.172-214-154-175.sslip.io/github-webhook/` | Mismo motivo que la URL |

Los tests de petclinic corren con el perfil `h2` (base en memoria), así que el pipeline no depende de MySQL; se instala igual porque la guía lo pide.

## 1. Fork de petclinic (en GitHub)

Entrar a <https://github.com/jgomezz/petclinic_integration_test> → **Fork** → dejarlo **público** en la cuenta propia. El fork ya trae el `Jenkinsfile` del paso 13 en la raíz (Checkout → Build → Test → Package).

## 2. Instalación (pasos 3 a 10 de la guía)

En la VM:

```bash
cd ~/iot-dashboard && git fetch origin claude/blissful-pascal-cfhkwp
```

```bash
git show origin/claude/blissful-pascal-cfhkwp:deploy/jenkins/instalar-jenkins.sh > ~/instalar-jenkins.sh
```

```bash
sudo bash ~/instalar-jenkins.sh
```

Así se toma el script de la rama sin cambiar de rama la carpeta del panel.

Al terminar imprime la URL, la clave inicial de Jenkins y las rutas de `JAVA_HOME` y `MAVEN_HOME`. Si el 8080 está ocupado, el script avisa y se relanza con `sudo JENKINS_PORT=8081 bash ~/instalar-jenkins.sh`.

Comandos de verificación que la guía pide capturar:

```bash
java --version
mvn --version
sudo systemctl status jenkins
sudo systemctl is-enabled jenkins
sudo ss -tunelp | grep 8080
```

Para las capturas de MySQL (pasos 7–8):

```bash
sudo grep MYSQL_ADMIN_PASSWORD /root/lab-jenkins-credenciales.txt
mysql -u admin -p
```

Dentro de `mysql`: `USE PETCLINIC_DB; SHOW TABLES; SELECT * FROM owners; exit;`

## 3. Asistente inicial de Jenkins (paso 11)

1. Abrir <https://jenkins.172-214-154-175.sslip.io>.
2. Pegar la clave inicial (`sudo cat /var/lib/jenkins/secrets/initialAdminPassword`).
3. **Install suggested plugins** y esperar. Con la RAM de la VM puede tardar varios minutos.
4. **Create First Admin User**: un usuario propio (no `test`) con una clave de 16+ caracteres.
5. **Jenkins URL**: dejar `https://jenkins.172-214-154-175.sslip.io/`.

## 4. Tools (paso 12)

**Manage Jenkins → Tools**:

- **JDK installations → Add JDK**: Name `Java`, desmarcar *Install automatically*, `JAVA_HOME` = `/usr/lib/jvm/java-21-openjdk-amd64`
- **Maven installations → Add Maven**: Name `Maven`, desmarcar *Install automatically*, `MAVEN_HOME` = `/usr/share/maven`

Los nombres `Java` y `Maven` deben ser exactos: son los que usa el `Jenkinsfile`. **Save**.

## 5. Pipeline (paso 14)

**New Item** → nombre `petclinic` → **Pipeline** → OK:

- **Triggers**: marcar **GitHub hook trigger for GITScm polling**
- **Pipeline → Definition**: *Pipeline script from SCM*
- **SCM**: Git · **Repository URL**: `https://github.com/<tu-usuario>/petclinic_integration_test.git` · sin credenciales (el fork es público)
- **Branch Specifier**: `*/main` · **Script Path**: `Jenkinsfile`

**Save** → **Build Now**. La primera ejecución descarga las dependencias de Maven y tarda bastante más que las siguientes.

## 6. Webhook (paso 15)

En el fork: **Settings → Webhooks → Add webhook**:

- **Payload URL**: `https://jenkins.172-214-154-175.sslip.io/github-webhook/` (con la barra final)
- **Content type**: `application/json`
- **Just the push event** → **Add webhook**

GitHub debe mostrar el check verde en *Recent Deliveries*. Luego hacer un cambio en el fork (por ejemplo editar el `README.md`), `git push`, y el pipeline arranca solo en Jenkins.

## 7. Conclusiones

1. Jenkins automatiza la compilación, las pruebas y el empaquetado en cada cambio; un error de integración aparece minutos después del `push` y no al final del proyecto.
2. Definir el pipeline en un `Jenkinsfile` versionado junto al código hace que el proceso de build sea reproducible y revisable como cualquier otro cambio.
3. El webhook de GitHub elimina la ejecución manual: el repositorio avisa a Jenkins y cada `push` queda validado con sus pruebas unitarias y de integración.

## Desinstalar (paso 16, no se ejecuta en el laboratorio)

```bash
sudo systemctl stop jenkins && sudo apt-get remove -y jenkins && sudo rm -rf /var/lib/jenkins
```

```bash
sudo rm /etc/nginx/sites-enabled/jenkins.172-214-154-175.sslip.io && sudo systemctl reload nginx
```

## Capturas (`deploy/jenkins/capturas/`)

Tomadas sobre el Jenkins real de la VM (Jenkins 2.580.2, Ubuntu 24.04).

| Archivo | Paso de la guía |
|---|---|
| `03-10-verificacion-consola-1..4-*.png`, `03-10-verificacion-etapas.png` | Pasos 3–10: trabajo `verificacion-entorno`, que ejecuta en la VM `java --version`, `mvn --version`, estado de MySQL, Jenkins (`systemctl status`, puerto 8080) y NGINX |
| `11-01` a `11-08` | Paso 11: Unlock Jenkins, plugins sugeridos, usuario administrador, Instance Configuration, Jenkins is ready |
| `12-01` a `12-04` | Paso 12: Manage Jenkins → Tools, JDK `Java` y Maven `Maven` |
| `14-01` a `14-06` | Paso 14: pipeline `petclinic` (trigger de GitHub, SCM Git, rama y `Jenkinsfile`) |
| `15-01` a `15-05` | Paso 15: GitHub Hook Log y build #3 disparado por un push al fork (*Started by GitHub push*) |
| `14-07` a `14-12` | Paso 14: build #1 exitoso, etapas, consola con `BUILD SUCCESS` y `Tests run: 27, Failures: 0` |

El build #1 se ejecutó contra el repositorio original (`jgomezz/petclinic_integration_test`) y tardó 8 min 21 s (la VM tiene 887 MB de RAM). Para el paso 15 el pipeline debe apuntar al fork propio.
