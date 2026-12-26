from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.config import settings
from app.frontend import serve_frontend
from app.routers import admin, auth, businesses, dashboard, menu, register, reports, tickets

app = FastAPI(
    title="GusgearApp", docs_url="/api/docs", redoc_url=None, openapi_url="/api/openapi.json"
)


@app.middleware("http")
async def reject_other_origins(request: Request, call_next):
    """Impide que otro sitio web haga cambios usando la sesión de la persona (CSRF)."""
    origin = request.headers.get("origin")
    if request.method not in {"GET", "HEAD", "OPTIONS"} and origin not in {
        None,
        settings.public_url,
    }:
        return JSONResponse({"detail": "Origen no permitido"}, status_code=403)
    return await call_next(request)


app.include_router(auth.router)
app.include_router(businesses.router)
app.include_router(menu.router)
app.include_router(register.router)
app.include_router(dashboard.router)
app.include_router(reports.owner_router)
app.include_router(reports.admin_router)
app.include_router(admin.router)
app.include_router(tickets.router)


@app.get("/api/health", include_in_schema=False)
def health() -> dict[str, str]:
    return {"status": "ok"}


# Al final: lo que no es de la API es una pantalla de la página.
if settings.frontend_dir:
    serve_frontend(app, Path(settings.frontend_dir))
