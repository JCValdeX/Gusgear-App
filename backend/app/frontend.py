"""En producción el servidor también entrega la página: todo queda en una sola dirección,
como pide la cookie de sesión."""

from pathlib import Path

from fastapi import FastAPI, HTTPException, status
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles


class HashedFiles(StaticFiles):
    """Los archivos de /assets llevan un código en el nombre que cambia con cada versión:
    el navegador puede guardarlos para siempre."""

    def file_response(self, *args, **kwargs):
        response = super().file_response(*args, **kwargs)
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return response


def serve_frontend(app: FastAPI, folder: Path) -> None:
    folder = folder.resolve()
    index = folder / "index.html"
    app.mount("/assets", HashedFiles(directory=folder / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def page(path: str) -> FileResponse:
        if path == "api" or path.startswith("api/"):
            raise HTTPException(status.HTTP_404_NOT_FOUND, "No encontrado")
        try:
            file = (folder / path).resolve()
            found = bool(path) and file.is_file() and file.is_relative_to(folder)
        except (OSError, ValueError):
            # Robots de internet mandan rutas absurdas (nombres larguísimos, bytes nulos):
            # no son un archivo, son la pantalla de la app, como cualquier otra ruta.
            found = False
        if found:
            return FileResponse(file)  # íconos y otros archivos de la carpeta public
        # Cualquier otra ruta (/negocios/..., /invitacion) es una pantalla de la app.
        # Sin guardar en el navegador: así cada visita ve la versión más nueva.
        return FileResponse(index, headers={"Cache-Control": "no-cache"})
