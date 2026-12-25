# Gusgear empaquetado: la página compilada y el servidor en una sola imagen.
# La misma imagen corre en Fly.io, en el homelab o en cualquier lugar con Docker.

# 1) Compilar la página
FROM node:24-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# 2) El servidor, con la página adentro
FROM python:3.13-slim
COPY --from=ghcr.io/astral-sh/uv:0.13.7 /uv /usr/local/bin/uv
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --locked --no-dev
COPY backend/ ./
COPY --from=web /web/dist ./static

ENV PATH="/app/.venv/bin:$PATH" \
    FRONTEND_DIR=/app/static \
    PYTHONUNBUFFERED=1
# Sin permisos de administrador dentro del contenedor.
RUN useradd --system --no-create-home gusgear
USER gusgear
EXPOSE 8000
# Un solo proceso: los límites de intentos viven en memoria y deben ser uno solo.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
