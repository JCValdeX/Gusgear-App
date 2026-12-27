# Publicar Gusgear (producción en Fly.io + Neon)

Producción vive en dos lugares, los dos gratis para empezar:

| Pieza | Dónde | Costo |
|---|---|---|
| Servidor y página | Fly.io, una máquina `shared-cpu-1x` de 512 MB siempre prendida | ~US$3.20/mes, dentro de los US$5 gratis del plan Free |
| Base de datos | Neon, plan gratis (1 GB) | US$0 |
| Dominio, HTTPS | Cloudflare | Solo el dominio, al año |

La app va empaquetada en Docker (`Dockerfile`). La misma imagen corre en Fly, en el homelab o en
cualquier lugar con Docker. El servidor entrega también la página, así todo queda bajo una sola
dirección, como pide la cookie de sesión.

> **Las claves nunca van en el código ni en el chat.** Se ponen directo en Fly con
> `fly secrets import` (paso 4).

## Antes de empezar

- Cuenta de Fly.io en el plan **Free**, con tarjeta (sin tarjeta no da los US$5 al mes).
- Cuenta de Neon y el dominio comprado en Cloudflare.
- La herramienta de Fly en tu computadora:

```bash
brew install flyctl
fly auth login
```

## 1. La base de datos en Neon

1. Crea un proyecto en la región **AWS US East 1 (N. Virginia)** (junto al servidor de Fly, así
   responde rápido). El de Gusgear es `Gusgear-SQL`, con **Postgres 18**: las pruebas de GitHub
   usan esa misma versión.
2. Con el botón verde **Connect** (arriba a la izquierda), **apaga "Connection pooling"** y copia
   la dirección. Empieza con
   `postgresql://` y su servidor **no** dice `-pooler`. La conexión directa es la que mejor
   funciona con las migraciones y los candados de la caja.
3. Guárdala en tu gestor de contraseñas. Es la clave de todos los datos.

## 2. La dirección de la app

En `fly.toml`, cambia `PUBLIC_URL` por la dirección real, por ejemplo:

```toml
PUBLIC_URL = "https://gusgear.asquel.com.mx"
```

Tiene que ser exacta (con `https://` y sin `/` al final): el servidor rechaza cambios que vengan
de otra dirección.

## 3. Crear la app en Fly

```bash
fly apps create gusgear
```

Si el nombre está ocupado, elige otro (por ejemplo `gusgear-asquel`) y cámbialo también en la
línea `app = "..."` de `fly.toml`.

## 4. Las claves

```bash
fly secrets import
```

Se queda esperando: pega estas líneas con tus valores, una por renglón, y al final presiona
**Ctrl + D**. Así las claves no quedan guardadas en el historial de la terminal.

```
DATABASE_URL=postgresql://...la dirección de Neon...
SMTP_USER=tu-correo@gmail.com
SMTP_PASSWORD=la contraseña de aplicación de Gmail
GEMINI_API_KEY=tu clave de Gemini
```

Sin `SMTP_USER` y `SMTP_PASSWORD` no se pueden crear cuentas nuevas: el código de confirmación
no tiene cómo llegar.

## 5. Publicar

```bash
fly deploy --ha=false
```

`--ha=false` es importante: Fly normalmente crea **dos** máquinas. Gusgear debe correr en **una**
(los límites de intentos viven en memoria) y con dos se pasaría de los US$5 gratis.

Antes de prender la versión nueva, Fly corre `alembic upgrade head` (pone las tablas al día). Si
la versión nueva no responde en `/api/health`, se queda la anterior.

Revisa que responda: `fly open` o abre `https://gusgear.fly.dev` (con el nombre de tu app).

## 6. Tu dominio

```bash
fly certs add gusgear.asquel.com.mx
```

Fly te dice qué registro crear. En Cloudflare → tu dominio → **DNS** → **Add record**:

| Tipo | Nombre | Destino | Proxy |
|---|---|---|---|
| `CNAME` | `gusgear` | `gusgear.fly.dev` | **Solo DNS (nube gris)** |

La nube debe quedar **gris**: así Fly saca el certificado HTTPS y ve la dirección real de cada
persona (el límite de intentos de contraseña la usa). Revisa con `fly certs show
gusgear.asquel.com.mx` hasta que diga que el certificado está listo.

## 7. Tu cuenta de administrador

Se crea **desde tu computadora**, conectándose directo a la base de Neon. **No** la crees con
`fly ssh console`: un segundo programa dentro de la máquina de Fly se come su memoria y la tira.

En tu Terminal, desde la carpeta `backend` del proyecto:

```bash
read -s DATABASE_URL && export DATABASE_URL
```

Se queda esperando: pega **solo** la dirección de Neon (`postgresql://...`) y presiona Enter. No
se ve, ni queda en el historial. Revisa que se guardó con `echo ${#DATABASE_URL}` (un número
grande; `0` es que no). Sin este paso el comando usaría la base de tu computadora (`.env`).

```bash
uv run python -m app.cli create-admin tu-correo@ejemplo.com "Tu nombre"
```

Te pide la contraseña dos veces; no se ve mientras la escribes. Debe decir "Administrador ...
creado". Cierra esa ventana de Terminal al terminar.

## 8. Probarlo de verdad

- Entra con tu cuenta, crea un negocio e invita a un correo tuyo.
- Que llegue el correo con el enlace y el código.
- Abre caja, cobra un pedido y cierra caja.

## Lo de todos los días

| Qué | Cómo |
|---|---|
| Publicar una versión nueva | Merge del PR → en GitHub **Actions**, aprobar el paso **deploy** (ver abajo). A mano, si GitHub falla: `fly deploy --ha=false` |
| Ver qué está pasando | `fly logs` |
| Ver cuánto llevas gastado | Fly → **Billing**. Si pasas de US$5, Fly cobra **todo** el mes |
| Volver a la versión anterior | `fly releases --image` y luego `fly deploy --image <la imagen anterior>` |

### Publicar desde GitHub (CI/CD)

Cada merge a `main` corre las pruebas y, si pasan, se detiene en el paso **deploy** esperando
tu aprobación. Para publicar: GitHub → **Actions** → la ejecución de ese merge →
**Review deployments** → marca **production** → **Approve and deploy**. Si no apruebas, no se
publica nada.

Se configura una sola vez:

1. En tu Terminal, crea una llave que solo sirva para publicar Gusgear:
   `fly tokens create deploy -a gusgear -x 8760h` (dura un año). No la pegues en ningún chat.
2. GitHub → el repo → **Settings → Environments → New environment**, nombre `production`.
   - Marca **Required reviewers** y agrégate a ti.
   - En **Deployment branches and tags**, elige **Selected branches** y agrega `main`.
   - En **Environment secrets**, agrega `FLY_API_TOKEN` con la llave del paso 1.
3. Cuando la llave venza (en un año), repite el paso 1 y reemplaza el secreto.

Lo único que depende de Fly es el job `deploy` de `.github/workflows/tests.yml`; si la app se
muda a otro servidor, solo se cambia ese job.

### El número de versión

Cada versión que se publica lleva un número, que los dueños ven en **Ajustes → Versión** junto con
"Qué hay de nuevo". Antes de publicar algo nuevo, en el mismo PR:

1. Agrega la versión arriba de todo en `frontend/src/versions.ts`, con la fecha y los cambios
   escritos como los entendería el dueño de un negocio.
2. Pon el mismo número en `"version"` de `frontend/package.json`. Si no coinciden, la compilación
   falla a propósito.

Con funciones nuevas sube el número de en medio (1.1.0 → 1.2.0); con solo arreglos, el último
(1.2.0 → 1.2.1).

Al publicar, las pantallas que estaban abiertas (por ejemplo, la tablet de la caja) muestran en
unos minutos el aviso **"Hay una versión nueva de Gusgear · Actualizar"**. No se recargan solas,
para no perder un pedido a medias.

**Volver a la versión anterior no deshace los cambios de la base de datos.** Por eso cada
migración nueva debe funcionar también con la versión anterior del código: primero se agrega una
columna y, en otra versión, se quita la vieja.

## Respaldos

Neon gratis guarda solo 6 horas de historial. Haz un respaldo propio cada semana (y siempre antes de una
migración grande). Necesitas Docker en tu computadora:

```bash
docker run --rm -i postgres:18 pg_dump --format=custom "$DATABASE_URL" > gusgear-$(date +%F).dump
```

`DATABASE_URL` es la dirección de Neon (ponla antes con `read -s DATABASE_URL`, que no la muestra
ni la guarda en el historial). Guarda los respaldos fuera de tu computadora. Para restaurarlos,
ver `docs/mudanza.md`.

**Prueba restaurar un respaldo una vez** en una base vacía: un respaldo que nunca se probó puede
no servir el día que lo necesites.

## Cuando crezcas

1. **Primero la base de datos:** Neon gratis tiene un tope de uso al mes; es el primer límite que
   vas a tocar. Fly Managed Postgres "Developer" cuesta US$4/mes e incluye una copia de respaldo
   siempre lista. Se cambia con una mudanza de datos (`docs/mudanza.md`).
2. **Después la máquina:** si muchos inician sesión a la vez y se siente lento, se pueden permitir
   dos revisiones de contraseña a la vez (`PASSWORD_CHECKS_AT_ONCE` en
   `backend/app/security.py`). Mídelo antes en Fly: la memoria se queda justa.
3. **Nunca más de un proceso** mientras los límites de intentos vivan en memoria.

## Por qué 512 MB y no 256

Revisar una contraseña usa a propósito unos 64 MB (así es difícil adivinarla), y por eso van en
fila, de una en una. En Docker, con 256 MB solo para la app, aguantaba 40 inicios de sesión a la
vez. Pero en Fly esos 256 MB son para **toda la máquina**, con su sistema operativo: a la app le
quedaban unos 160 MB y **un solo** inicio de sesión la tiraba ("Out of memory" en `fly logs`).
Con 512 MB, 8 inicios de sesión a la vez respondieron en 2 segundos o menos, sin reiniciarse.
