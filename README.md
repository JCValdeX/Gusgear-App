<p align="center">
  <img src="frontend/public/icon-192.png" alt="" width="96">
</p>

<h1 align="center">Gusgear</h1>

<p align="center">
  Caja, pedidos, menú y ventas para taquerías, cafeterías y negocios pequeños de comida.<br>
  Hecha con FastAPI, PostgreSQL y React.
</p>

<p align="center">
  <img src="docs/capturas/resumen.png" alt="Resumen del dueño: ventas de hoy y del mes, gráfica de ventas por día, lo más vendido, formas de pago, horas con más ventas y últimos cortes de caja" width="900">
</p>

> Las capturas usan un negocio de demostración con datos inventados.

## Qué hace

- **Caja:** abre la caja, toma pedidos del menú y cobra en efectivo, tarjeta o transferencia. Cada
  pedido lleva un cronómetro que se detiene al marcarlo "Listo", aunque todavía no se cobre.
- **Corte de caja:** al cerrar, cuenta el efectivo y la app dice si cuadró, si faltó o si sobró.
  El historial guarda cada corte con todos sus pedidos.
- **Menú:** productos con categorías, fotos, precios y disponibilidad. Se puede subir una foto o un
  PDF del menú y la IA lee los productos.
- **Resumen:** ventas de hoy y del mes, ticket promedio, tiempo promedio por pedido, lo más vendido,
  cómo te pagan y las horas con más ventas.
- **Equipo:** el dueño invita por correo a cajeros y encargados, y decide qué puede hacer cada uno.
- **Reportes:** el dueño cuenta un problema, idea o duda, y el administrador le responde.
- **Panel de administración:** alta, suspensión y borrado de negocios, invitaciones a dueños y
  reportes de todos los negocios.

## Capturas

### Caja

| Pedidos abiertos con su cronómetro | Nuevo pedido con el menú del negocio |
| --- | --- |
| ![Caja abierta con los pedidos del día, cada uno con su tiempo abierto](docs/capturas/caja.png) | ![Nuevo pedido: productos del menú por categoría y el pedido actual](docs/capturas/nuevo-pedido.png) |

| Historial de cortes | En el celular |
| --- | --- |
| ![Historial de cortes del mes con lo vendido y si cuadró cada uno](docs/capturas/cortes.png) | <img src="docs/capturas/caja-celular.png" alt="La caja en un celular" width="300"> |

### Menú y ajustes

| Menú | Ajustes, equipo y reportes |
| --- | --- |
| ![Menú con productos, categorías y disponibilidad](docs/capturas/menu.png) | ![Ajustes: datos del negocio, equipo, invitaciones y reportar un problema](docs/capturas/ajustes.png) |

### Administración

| Resumen del administrador | Reportes de los dueños |
| --- | --- |
| ![Resumen del administrador con negocios, invitaciones y reportes por atender](docs/capturas/admin-resumen.png) | ![Reportes por atender con espacio para responder](docs/capturas/admin-reportes.png) |

## Cómo entra cada persona

| Quién | Cómo obtiene su cuenta | Qué puede hacer |
| --- | --- | --- |
| Administrador | Comando `create-admin` | Agregar, suspender y borrar negocios; invitar dueños; responder reportes |
| Dueño | Invitación del administrador | Todo en su negocio: caja, menú, resumen, ajustes, equipo y reportes |
| Encargado | Invitación del dueño | Caja, menú, resumen y cortes. No entra a Ajustes |
| Cajero | Invitación del dueño | Solo la caja: abrir, tomar pedidos, cobrar y cerrar |

Las invitaciones llegan por correo con un botón para aceptar. Si el correo no se puede mandar, la
app muestra el enlace para compartirlo por WhatsApp. Cada enlace sirve una sola vez y vence a los
7 días. Quien todavía no tiene cuenta recibe además un código de 6 números en su correo antes de
crearla: así nadie puede crear una cuenta con un correo que no es suyo, aunque tenga el enlace.

## Correrla en tu computadora

Necesitas [Docker](https://www.docker.com/products/docker-desktop/),
[uv](https://docs.astral.sh/uv/getting-started/installation/) y [Node.js](https://nodejs.org) 22.22 o superior.

1. Enciende la base de datos, desde la carpeta principal:

   ```sh
   docker compose up -d
   ```

2. Prepara la API, crea tu cuenta de administrador y enciéndela:

   ```sh
   cd backend
   cp .env.example .env
   uv sync
   uv run alembic upgrade head
   uv run python -m app.cli create-admin tu@correo.com "Tu nombre"
   uv run uvicorn app.main:app --reload
   ```

3. En otra terminal, enciende la interfaz:

   ```sh
   cd frontend
   npm install
   npm run dev
   ```

Abre <http://localhost:5173> y entra con tu cuenta. La documentación de la API está en
<http://localhost:8000/api/docs>.

### Opcional: correos y lectura de menús

Todo funciona sin esto. Para activarlo, llena estos datos en `backend/.env` (vienen explicados en
`.env.example`):

- **Correos de invitación y avisos de reportes:** `SMTP_USER` y `SMTP_PASSWORD`. Con Gmail, usa una
  "contraseña de aplicación". Sin ellos, las invitaciones se comparten con el enlace, pero
  **no se pueden crear cuentas nuevas**, porque el código de confirmación no tiene cómo llegar.
- **Leer menús con foto o PDF:** `GEMINI_API_KEY` (tiene uso gratis para empezar). Con
  `MENU_AI=claude` se usa Claude Haiku en su lugar.

Si alguien olvida su contraseña, cámbiala desde `backend/`:

```sh
uv run python -m app.cli reset-password correo@ejemplo.com
```

## Publicarla

Producción en Fly.io con la base de datos en Neon, gratis para empezar: guía paso a paso en
[`docs/deploy.md`](docs/deploy.md). Para cambiarla de lugar (nube ↔ homelab):
[`docs/mudanza.md`](docs/mudanza.md).

## Pruebas

Usan una base de datos aparte, que se borra en cada corrida. Créala una sola vez:

```sh
docker compose exec db createdb -U gusgear gusgear_test
```

Después, desde `backend/`:

```sh
uv run pytest
```

Y desde `frontend/`: `npm run lint` y `npm run build`.

## Reglas para agregar código

- Toda ruta con datos de un negocio va bajo `/api/businesses/{business_id}` y recibe `OwnerAccess`,
  `ManagerAccess` o `StaffAccess` (`backend/app/deps.py`). `tests/test_isolation.py` revisa solo las
  rutas nuevas: si el cajero o el encargado deben usar una, anótala ahí.
- Los precios se guardan en centavos, y las fechas se agrupan en la zona horaria del negocio.
- Si cambias `models.py`, crea la migración con `uv run alembic revision --autogenerate -m "qué cambió"`
  y revísala antes de aplicarla.
- Antes de publicar en internet: `COOKIE_SECURE` debe quedar en `true` y `PUBLIC_URL` debe ser la
  dirección real. El límite de intentos de inicio de sesión vive en memoria, así que supone un solo
  proceso de la API.
