# GusgearApp

Pedidos, ventas y menús para negocios pequeños. Hecha con FastAPI, PostgreSQL y React.

**Lista:** fase 1, con inicio de sesión, negocios separados, dueños, cajeros e invitaciones.
**Sigue:** menú con código QR, pedidos y dashboard de ventas.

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

## Cómo entra cada persona

| Quién | Cómo obtiene su cuenta | Qué puede hacer |
| --- | --- | --- |
| Administrador | Comando `create-admin` | Agregar y suspender negocios, invitar dueños |
| Dueño | Enlace que crea el administrador | Editar su negocio, invitar y quitar personas |
| Cajero | Enlace que crea el dueño | Entrar al negocio; capturará pedidos en la fase 3 |

La app todavía no manda correos: el enlace de invitación se copia y se envía por WhatsApp o como
prefieras. Sirve una sola vez y vence a los 7 días.

Si alguien olvida su contraseña, cámbiala desde `backend/`:

```sh
uv run python -m app.cli reset-password correo@ejemplo.com
```

## Pruebas

Usan una base de datos aparte, que se borra en cada corrida. Créala una sola vez:

```sh
docker compose exec db createdb -U gusgear gusgear_test
```

Después, desde `backend/`:

```sh
uv run pytest
```

## Reglas para agregar código

- Toda ruta con datos de un negocio va bajo `/api/businesses/{business_id}` y recibe `OwnerAccess` o
  `StaffAccess` (`backend/app/deps.py`). `tests/test_isolation.py` revisa solo las rutas nuevas.
- Si cambias `models.py`, crea la migración con `uv run alembic revision --autogenerate -m "qué cambió"`
  y revísala antes de aplicarla.
- Antes de publicar en internet: `COOKIE_SECURE` debe quedar en `true` y `PUBLIC_URL` debe ser la
  dirección real. El límite de intentos de inicio de sesión vive en memoria, así que supone un solo
  proceso de la API.
