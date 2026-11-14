---
title: "Laboratorio S13 — Integración Continua con Jenkins"
subtitle: "Construcción y Pruebas de Software · Proyecto GoWayki Cloud Hub (VM en Azure)"
author:
  - Sharon Jennifer Trujillo Sulca
  - Piero Nicolás Gómez Lucano
  - Fabricio Sebastián Rojas Agüero
---

# I. Capacidades

- Instalación del servidor de Jenkins.
- Configuración de Jenkins para ejecutar pruebas unitarias con Maven.
- Configuración de Jenkins para conectarse a un repositorio de Git.

# II. Entorno utilizado

La guía propone una instancia EC2 de AWS. En este laboratorio se usó la máquina virtual que el grupo ya tiene en **Microsoft Azure** (`GoWaykiTEC`, Ubuntu 24.04.5 LTS, 887 MB de RAM + 3 GB de swap), por lo que los pasos 1 y 2 (crear la EC2 y conectarse con el archivo `.pem`) se reemplazan por la conexión SSH a esa VM.

| Guía | En este laboratorio | Motivo |
|---|---|---|
| EC2 de AWS | VM de Azure | Es el servidor del proyecto integrador |
| Solo JDK 17 | JDK 17 y JDK 21 (por defecto el 21) | El `pom.xml` de PetClinic declara `java.version` 21 |
| `http://IP:8080` | `https://jenkins.172-214-154-175.sslip.io` | Jenkins escucha solo en `127.0.0.1:8080` y se publica por NGINX con certificado de Let's Encrypt |
| Usuario `test` / `test` | Usuario administrador con clave fuerte | Jenkins queda expuesto a internet |
| Claves fijas de MySQL | `admin` con clave aleatoria; root solo por `sudo mysql` | Las claves de la guía son públicas |

# PARTE 1

## 3. Actualizar el sistema operativo

```
sudo apt-get update -y
sudo apt-get upgrade -y
```

Las capturas de verificación de los pasos 3 a 10 son de un trabajo de Jenkins (`verificacion-entorno`) que ejecuta los comandos en la propia VM.

![Paso 3: sistema actualizado (sin paquetes pendientes)](capturas/03-vm-sistema-actualizado.png){width=15cm}

## 4. Instalar el JDK

```
sudo apt-get install openjdk-17-jdk openjdk-21-jdk -y
java --version
```

![Paso 4: java --version y ruta del JDK](capturas/04-vm-jdk.png){width=15cm}

## 5. Instalar Maven

```
sudo apt-get install maven -y
mvn --version
```

![Paso 5: mvn --version y ruta de Maven](capturas/05-vm-maven.png){width=15cm}

# PARTE 2

## 6. Instalación de MySQL Server

```
sudo apt-get install mysql-server -y
```

MySQL 8.0.46 queda activo, habilitado y escuchando solo en `127.0.0.1:3306`.

![Paso 6: MySQL Server instalado y activo](capturas/06-vm-mysql-server.png){width=15cm}

## 7. Configuración de MySQL Server

```
CREATE USER 'admin'@'localhost' IDENTIFIED BY '<clave>';
GRANT ALL PRIVILEGES ON *.* TO 'admin'@'localhost' WITH GRANT OPTION;
FLUSH PRIVILEGES;
```

## 8. Esquema de base de datos de la aplicación

```
wget https://raw.githubusercontent.com/jgomezz/petclinic_integration_test/main/data/schema-mysql.sql
wget https://raw.githubusercontent.com/jgomezz/petclinic_integration_test/main/data/data-mysql.sql
mysql -u admin -p
source schema-mysql.sql;
source data-mysql.sql;
```

Resultado obtenido en la VM:

```
+------------------------+
| Tables_in_PETCLINIC_DB |
+------------------------+
| owners                 |
| pets                   |
| specialties            |
| types                  |
| vet_specialties        |
| vets                   |
| visits                 |
+------------------------+
```

# PARTE 3

## 9. Repositorio de Jenkins

```
curl -fsSL https://pkg.jenkins.io/debian-stable/jenkins.io-2026.key | sudo gpg --dearmor -o /usr/share/keyrings/jenkins-keyring.gpg
echo "deb [signed-by=/usr/share/keyrings/jenkins-keyring.gpg] https://pkg.jenkins.io/debian-stable binary/" | sudo tee /etc/apt/sources.list.d/jenkins.list > /dev/null
sudo apt update -y
```

La clave `jenkins.io-2023.key` de la guía ya fue renovada; se registraron la de 2023 y la de 2026.

![Paso 9: repositorio y clave de Jenkins](capturas/09-vm-repositorio-jenkins.png){width=15cm}

## 10. Instalar Jenkins Server

```
sudo apt install jenkins -y
sudo systemctl start jenkins
sudo systemctl status jenkins
sudo systemctl enable jenkins
sudo systemctl is-enabled jenkins
sudo ss -tunelp | grep 8080
```

Jenkins 2.580.2 queda `active (running)`, `enabled` y escuchando en `127.0.0.1:8080`.

![Paso 10: systemctl status, is-enabled y puerto 8080](capturas/10-vm-jenkins-server.png){width=15cm}

![Publicación por NGINX con HTTPS](capturas/11-00-vm-nginx-https.png){width=15cm}

## 11. Configuración del servidor de Jenkins

URL del servidor: `https://jenkins.172-214-154-175.sslip.io`. La clave inicial se obtiene con:

```
sudo cat /var/lib/jenkins/secrets/initialAdminPassword
```

![Unlock Jenkins](capturas/11-01-unlock-jenkins.png){width=15cm}

![Clave inicial ingresada](capturas/11-02-unlock-clave-ingresada.png){width=15cm}

![Customize Jenkins: Install suggested plugins](capturas/11-03-customize-jenkins.png){width=15cm}

![Instalación de plugins](capturas/11-04-instalando-plugins.png){width=15cm}

![Avance de la instalación de plugins](capturas/11-05-instalando-plugins-avance.png){width=15cm}

![Creación del usuario administrador](capturas/11-06-crear-usuario-admin.png){width=15cm}

![Instance Configuration](capturas/11-07-instance-configuration.png){width=15cm}

![Jenkins is ready](capturas/11-08-jenkins-is-ready.png){width=15cm}

Rutas de las herramientas:

```
dirname $(dirname $(readlink -f $(which java)))   ->  /usr/lib/jvm/java-21-openjdk-amd64
dirname $(dirname $(readlink -f $(which mvn)))    ->  /usr/share/maven
```

## 12. Configurar Tools en Jenkins

![Manage Jenkins](capturas/12-01-manage-jenkins.png){width=15cm}

![Tools](capturas/12-02-tools.png){width=15cm}

![JDK: nombre Java, JAVA_HOME](capturas/12-03-tools-jdk-java.png){width=15cm}

![Maven: nombre Maven, MAVEN_HOME](capturas/12-04-tools-maven.png){width=15cm}

## 13. Archivo Jenkinsfile en el proyecto PetClinic

```
pipeline {
    agent any
    tools {
        maven 'Maven'
        jdk 'Java'
    }
    stages {
        stage('Checkout') { steps { echo 'Getting code...';  checkout scm } }
        stage('Build')    { steps { echo 'Building...';      sh 'mvn clean compile' } }
        stage('Test')     { steps { echo 'Testing...';       sh 'mvn test' } }
        stage('Package')  { steps { echo 'Creating JAR...';  sh 'mvn package -DskipTests' } }
    }
}
```

## 14. Creación del Pipeline conectado a GitHub

![Dashboard con el pipeline](capturas/14-01-dashboard-con-pipeline.png){width=15cm}

![Configuración general del pipeline](capturas/14-02-pipeline-general.png){width=15cm}

![Trigger: GitHub hook trigger for GITScm polling](capturas/14-03-pipeline-trigger-github.png){width=15cm}

![Pipeline script from SCM: repositorio Git](capturas/14-04-pipeline-scm-git.png){width=15cm}

![Rama */main y Script Path Jenkinsfile](capturas/14-05-pipeline-rama-y-jenkinsfile.png){width=15cm}

![Pipeline creado](capturas/14-06-pipeline-creado.png){width=15cm}

Primera ejecución (descarga todas las dependencias de Maven, 8 min 21 s):

![Build #1 exitoso](capturas/14-07-pipeline-build-1-exitoso.png){width=15cm}

![Resumen del build #1](capturas/14-08-build-1-resumen.png){width=15cm}

![Etapas del build #1](capturas/14-09-build-1-etapas.png){width=15cm}

![Consola del build #1](capturas/14-10-build-1-consola-inicio.png){width=15cm}

![BUILD SUCCESS](capturas/14-11-build-1-consola-build-success.png){width=15cm}

![Etapa Test: Tests run: 27, Failures: 0, Errors: 0](capturas/14-12-build-1-etapa-test-27-pruebas.png){width=15cm}

Segunda ejecución, ya contra el fork del grupo (3 min 40 s):

![Builds #1 y #2](capturas/14-13-pipeline-build-2-fork.png){width=15cm}

![Resumen del build #2 (repositorio del fork)](capturas/14-14-build-2-resumen-fork.png){width=15cm}

![Etapas del build #2](capturas/14-15-build-2-etapas.png){width=15cm}

## 15. Creación de un WebHook en GitHub

En el fork: *Settings → Webhooks → Add webhook*, con Payload URL `https://jenkins.172-214-154-175.sslip.io/github-webhook/`, Content type `application/json` y el evento *push*. En Jenkins, el pipeline tiene marcado *GitHub hook trigger for GITScm polling*.

Se hizo un commit en el `README.md` del fork (`70f5495`, *Update README.md*). GitHub notificó a Jenkins y el pipeline se ejecutó solo: build #3, *Started by GitHub push by fabriciorojas-10*, 5 min 30 s, resultado SUCCESS.

![GitHub Hook Log: Jenkins recibe el push y encuentra cambios](capturas/15-01-github-hook-log.png){width=15cm}

![Pipeline con el build #3](capturas/15-02-pipeline-build-3.png){width=15cm}

![Build #3 iniciado por el push de GitHub](capturas/15-03-build-3-iniciado-por-github-push.png){width=15cm}

![Cambios del build #3: commit Update README.md](capturas/15-04-build-3-cambios.png){width=15cm}

![Etapas del build #3](capturas/15-05-build-3-etapas.png){width=15cm}

Configuración del webhook en el fork (*Settings → Webhooks*), con el check verde de la última entrega:

![Webhook en GitHub apuntando a Jenkins (Last delivery was successful)](capturas/15-06-webhook-github.jpg){width=15cm}

# Conclusiones

1. Jenkins automatiza la compilación, las pruebas y el empaquetado en cada cambio; un error de integración aparece minutos después del `push` y no al final del proyecto.
2. Definir el pipeline en un `Jenkinsfile` versionado junto al código hace que el proceso de build sea reproducible y revisable como cualquier otro cambio.
3. El webhook de GitHub elimina la ejecución manual: el repositorio avisa a Jenkins y cada `push` queda validado con sus 27 pruebas unitarias y de integración.
