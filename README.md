# Finanzas Privadas (`gastos.ddavalos.me`)

Aplicación web privada (PWA) para el control personal de **gastos, ingresos, tarjetas de crédito/débito, SOFIPOs, divisas y cripto**, diseñada para usarse desde **iPhone (Safari / Pantalla de inicio)** y **PC**, auto-hospedada en una **Raspberry Pi** con **Docker** y expuesta de forma segura mediante **Cloudflare Tunnel**.

---

## ¿Qué es y para qué sirve?

Es una bóveda financiera personal 100% privada (un solo usuario dueño) donde tus datos viven exclusivamente en tu propia base de datos SQLite dentro de tu Raspberry Pi, sin depender de apps de terceros ni compartir información bancaria en la nube.

### Funcionalidades principales

- **Cuentas y Tarjetas**:
  - Soporta **Débito**, **Crédito**, **Ahorro / SOFIPO**, **Efectivo / Divisas**, **Inversión** y **Cripto**.
  - **Orden personalizable**: reordena tus cuentas con flechas `↑ / ↓` (móvil) o arrastrando (PC).
  - **Colores automáticos por banco**: detecta instituciones (*Banamex, Banorte, Santander, BBVA, HSBC, Openbank, Bitso, Mercado Pago, Nu, PayPal, Revolut*) o asigna verde automático para efectivo, además de incluir selector libre de color.
  - **Imágenes de tarjetas (`8.6 × 5.3 cm`)**: sube la foto de tu tarjeta; se recorta/redimensiona automáticamente a `430×265 px` para identificarla visualmente en *Cuentas*, *Calendario*, *Movimientos* y en los menús desplegables al registrar pagos o traspasos.
  - **CLABE Interbancaria y datos bancarios**: CLABE de 18 dígitos (opcional en *Ahorro / SOFIPO* con opción de vincular la CLABE de otra cuenta) con botones de **Copiar** y **Compartir por WhatsApp** individual o **Compartir CLABEs** en grupo eligiendo qué bancos enviar junto con tu nombre; además de campos opcionales (*número de cuenta, número de cliente, usuario, sucursal*).
- **Tarjetas de Crédito y Días Hábiles Bancarios (México / CNBV)**:
  - Calcula el **día de pago sugerido** (+20 días naturales desde el corte), recorriendo tanto el corte como el pago al **siguiente día hábil bancario** si cae en fin de semana o día inhábil oficial en México (incluyendo Jueves/Viernes Santo, 2 nov, 12 dic, puentes oficiales, etc.).
  - **Alerta de pago próximo (2 días antes)**: muestra un aviso destacado en *Resumen* cuando una tarjeta con deuda está a 2 días o menos de su fecha límite, con botón directo para registrar el pago.
  - **Aviso de estado de cuenta disponible**: calcula en **días hábiles bancarios CNBV** cuándo descargar y subir el `.md` de cada tarjeta según el banco (*Nu: 1d, Openbank/Mercado Pago/BBVA/Santander: 2d, Banorte/Banamex: 3d, HSBC: 4d*), recorriendo fines de semana y festivos, con opción de personalizar los días por tarjeta y botón directo **Subir .md**.
  - **Calendario de Tarjetas**: muestra días restantes para corte, pago límite, anualidad (mensual o mes específico) y un **tip inteligente de compra grande (~50 días sin intereses)** según la cercanía a tu fecha de corte.
  - **Meses Sin Intereses (MSI)**: registra compras eligiendo en qué mes vas (ej. `Mes 7 de 12`) sin duplicar la deuda si ya estaba en el saldo de tu tarjeta, con seguimiento de mensualidad, saldo restante y botones `+1 mes` / `Liquidar`.
- **Movimientos y Calendario en Español**:
  - Selector de fecha en formato **`DIA/MES/AÑO` (`DD/MM/YYYY`)** con semana empezando en **lunes**.
  - En **Pago TDC** y **Traspaso**, las cuentas de origen y destino son mutuamente excluyentes (sin duplicados) e incluyen botón rápido de **Intercambiar**.
  - Opción **"Descontar / actualizar saldo de la cuenta y patrimonio"** (activar o desactivar por movimiento): permite capturar gastos/compras **Solo historial** cuando cuadras manualmente desde tu estado de cuenta sin alterar tu Patrimonio Neto.
- **Ajustes: Importador / Conciliador `.md` y Automatizaciones (`/api/ingest`)**:
  - **Importador y conciliador de estados de cuenta**: sube archivos `.md` / `.csv` o pega movimientos; compara contra tus registros actuales para detectar coincidencias y evitar duplicados, categoriza automáticamente, y opcionalmente actualiza el saldo al corte.
  - **Tokens privados + Endpoint `/api/ingest`**: listo para conectar **Apple Pay (Atajos de iPhone)**, **SMS del banco (Atajos)** y **Correos bancarios (Gmail / Google Apps Script)** con simulador de pruebas e historial de eventos en vivo dentro de la pestaña *Ajustes*.
- **SOFIPOs y Estrategia de Saldos Mínimos**:
  - Calcula el rendimiento **diario, mensual y anual** según la tasa anual (GAT) configurada, con botón **`+ Abonar día`**.
  - **Alertas de saldo mínimo**: avisa si una cuenta de débito bajó del saldo mínimo requerido para evitar comisiones por manejo de cuenta, y calcula el **excedente sin rendimiento** listo para mover a SOFIPOs.
- **Gastos "Por fuera" / Terceros**:
  - Marca cargos que pagas con tu tarjeta pero te transfieren después (*Totalplay, CFE, tarjeta adicional, etc.*): suman a la deuda de tu tarjeta sin inflar tus gastos ni ingresos personales, y aparecen en el bloque **Por cobrar** para abonarlos a tu cuenta en cuanto te transfieran.
- **Divisas y Cripto**:
  - Convierte automáticamente saldos en `USD`, `EUR`, `USDT`, `BTC`, etc. a **MXN** en el Resumen (con tipo de cambio manual o consulta automática).
- **Apariencia Día / Noche y Modo Privacidad**:
  - Modo **Auto** (sigue el tema de tu iPhone/PC), **Día** o **Noche**.
  - **Modo privacidad (ojito)**: oculta los montos dejando visibles únicamente los centavos (ej. `$••••.36`) y muestra solo los últimos 4 dígitos de cada CLABE en pantalla sin afectar los botones de copiar o compartir.
- **Seguridad**:
  - **Cuenta única privada**: el registro se bloquea permanentemente tras crear el primer usuario.
  - Contraseñas con `scrypt` + `timingSafeEqual`, sesiones `HttpOnly` con hash SHA-256 en SQLite, bloqueo por fuerza bruta por IP.
  - **2FA (TOTP)** con código QR compatible con *Contraseñas de iPhone*, *Google Authenticator* o *Authy*.
  - **Protección al cambiar CLABE**: modificar una CLABE existente exige código 2FA (o contraseña si 2FA está desactivado) y guarda registro en `security_logs`.
  - **Respaldo JSON** descargable desde la pestaña *Seguridad*.

---

## Stack Tecnológico

- **Frontend / Backend**: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Lucide Icons.
- **Base de datos**: SQLite (`better-sqlite3` en modo `WAL`, montos en centavos enteros).
- **Seguridad**: Node `crypto` (`scryptSync`, `timingSafeEqual`, `sha256`), `otpauth`, `qrcode`.
- **Infraestructura**: Docker (build `standalone` compatible con ARM64 Raspberry Pi) + Cloudflare Tunnel.

---

## Requisitos para instalar desde cero

1. Una **Raspberry Pi** (o servidor Linux / PC) con:
   - **Git**
   - **Docker** y **Docker Compose** (`curl -fsSL https://get.docker.com | sh`)
   - **Cloudflare Tunnel (`cloudflared`)** conectado a tu dominio en Cloudflare.
2. No requiere abrir puertos en el router.

---

## Instalación desde cero en Raspberry Pi

1. **Clonar el repositorio**:
   ```bash
   git clone https://github.com/DDavaloss/finanzas.git ~/finanzas
   cd ~/finanzas
   ```

2. **Generar el secreto de sesión (`.env`)**:
   ```bash
   echo "AUTH_SECRET=$(openssl rand -hex 32)" > .env
   ```

3. **Crear la carpeta de base de datos con permisos del contenedor (`1001:1001`)**:
   ```bash
   mkdir -p data
   sudo chown -R 1001:1001 data
   ```

4. **Construir y levantar el contenedor**:
   ```bash
   docker compose up -d --build
   ```

5. **Verificar que está funcionando**:
   ```bash
   curl -i http://127.0.0.1:3010/api/health
   # Debe responder HTTP 200: {"ok":true,"status":"healthy"}
   ```

6. **Configurar el subdominio en Cloudflare Zero Trust**:
   - Ve a **Networks → Tunnels → tu túnel → Public Hostname → Add a public hostname**.
   - **Subdomain**: `gastos` | **Domain**: `ddavalos.me`
   - **Service**: `HTTP` → `http://<IP_LOCAL_DE_TU_PI>:3010` (ej. `http://192.168.0.196:3010`).

7. **Primer acceso e instalación en iPhone**:
   - Entra a `https://gastos.ddavalos.me`, crea tu usuario y contraseña (mínimo 10 caracteres).
   - Activa el **2FA** en la pestaña **Seguridad**.
   - En **Safari (iPhone)** abre **Compartir → Agregar a inicio** para usarla como app.

---

## Cómo actualizar después de nuevos cambios

### 1. Subir cambios desde Windows (Git Bash Here)
Haz clic derecho dentro de la carpeta del proyecto → **Git Bash Here**:
```bash
git add .
git commit -m "Descripción del cambio"
git push
```

### 2. Actualizar en la Raspberry Pi (sin perder tu base de datos)
Tu base de datos vive en `./data/finanzas.db` (fuera de Git y montada como volumen en Docker), por lo que **no se borra ni se sobrescribe** al actualizar:
```bash
cd ~/finanzas
git pull
docker compose up -d --build
```

---

## Respaldo de la base de datos

- **Manual (desde iPhone/PC)**: pestaña **Seguridad → Descargar respaldo JSON**.
- **Automático nocturno en Raspberry Pi (`crontab -e`)**:
  ```cron
  0 3 * * * sqlite3 /home/dani/finanzas/data/finanzas.db ".backup '/home/dani/finanzas-backups/finanzas-$(date +\%F).db'"
  ```
