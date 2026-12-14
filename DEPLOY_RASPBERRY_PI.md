# Guía de Despliegue: `gastos.ddavalos.me` en Raspberry Pi + Cloudflare Tunnel

Esta aplicación está diseñada para correr de forma privada y segura en tu **Raspberry Pi (8 GB RAM / 512 GB)** usando Docker y **Cloudflare Tunnel (`cloudflared`)**, sin abrir puertos en tu router.

---

## 1. Preparar el proyecto en tu Raspberry Pi

1. Copia esta carpeta `Finanzas` a tu Raspberry Pi (por ejemplo en `/home/pi/finanzas` usando `scp`, `rsync` o Git).
2. Entra a la carpeta y crea tu archivo `.env` con un secreto criptográfico único:

```bash
cd ~/finanzas
cp .env.example .env
echo "AUTH_SECRET=$(openssl rand -hex 32)" > .env
```

3. Levanta el contenedor con Docker Compose:

```bash
docker compose up -d --build
```

4. Verifica que esté corriendo y saludable (solo escucha en `127.0.0.1:3010`):

```bash
curl http://127.0.0.1:3010/api/health
# Debe responder: {"ok":true,"status":"healthy"}
```

---

## 2. Conectar el subdominio `gastos.ddavalos.me` en Cloudflare

Como tu dominio `ddavalos.me` ya usa Cloudflare y tu Raspberry Pi ya está conectada con **Cloudflare Tunnel**:

1. Entra al panel de **Cloudflare Zero Trust** -> **Networks** -> **Tunnels**.
2. Selecciona tu túnel activo de la Raspberry Pi y haz clic en **Configure** -> **Public Hostname** -> **Add a public hostname**.
3. Llena los campos así:
   - **Subdomain**: `gastos`
   - **Domain**: `ddavalos.me`
   - **Service Type**: `HTTP`
   - **URL**: `127.0.0.1:3010` *(o si `cloudflared` corre dentro de otro contenedor Docker, usa la IP local de tu Raspberry Pi, ej. `192.168.1.X:3010` y en `docker-compose.yml` cambia `127.0.0.1:3010:3000` por `3010:3000`)*
4. Haz clic en **Save hostname**.
5. Cloudflare creará automáticamente el registro DNS `CNAME` para `gastos.ddavalos.me` (no necesitas tocar nada en Namecheap ni en WordPress; tu WordPress principal en `ddavalos.me` seguirá intacto).

---

## 3. Primer acceso y Seguridad (iPhone y PC)

1. Abre `https://gastos.ddavalos.me` desde tu PC o iPhone.
2. Verás la pantalla de **Configuración Inicial**:
   - Crea tu usuario y una contraseña fuerte (mínimo 10 caracteres).
   - En cuanto la crees, el registro queda **bloqueado permanentemente** para cualquier otra persona.
3. Ve a la pestaña **Seguridad** dentro de la app y activa **Autenticación en 2 pasos (2FA)**:
   - Escanea el código QR con la app **Contraseñas** de iPhone, Google Authenticator o Authy.
   - A partir de ese momento, cada inicio de sesión pedirá tu contraseña + código de 6 dígitos.
4. **En tu iPhone (Safari)**:
   - Toca el botón **Compartir** (cuadro con flecha arriba) -> **Agregar a inicio**.
   - Se instalará como una app privada en tu pantalla de inicio.

---

## 4. Respaldos automáticos de la Base de Datos

Toda tu base de datos vive en `./data/finanzas.db` (SQLite con modo WAL).
- Desde la app (pestaña **Seguridad** -> **Descargar respaldo JSON**) puedes bajar una copia en cualquier momento.
- Opcional: agrega un cron en tu Raspberry Pi para copiar `finanzas.db` cada noche usando `sqlite3`:

```bash
crontab -e
# Respaldo diario a las 3:00 AM
0 3 * * * sqlite3 /home/pi/finanzas/data/finanzas.db ".backup '/home/pi/finanzas-backups/finanzas-$(date +\%F).db'"
```
