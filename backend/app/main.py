import os
from pathlib import Path
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from starlette.responses import Response

# ── 1. FastAPI app ─────────────────────────────────────────────
# ✅ Disable automatic trailing slash redirects globally
app = FastAPI(
    title="CampusStay API", 
    version="1.0.0",
    redirect_slashes=False  # Prevents 307 redirects
)

# ── 2. CORS FIRST (IMPORTANT - Must be before other middleware) ──
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://campusstay.co.za",
        "https://www.campusstay.co.za",
        "http://campusstay.co.za",
    ],
    allow_credentials=True,               
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["*"],  # Important for file downloads
)

@app.middleware("http")
async def add_security_headers(request, call_next):
    response = await call_next(request)
    response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    if request.url.path.startswith("/auth/") or "authorization" in request.headers:
        response.headers["Cache-Control"] = "no-store"
    return response


# ── 4. Startup – create tables ───────────────────────────────
@app.on_event("startup")
async def startup_event():
    from . import models
    from .database import engine
    models.Base.metadata.create_all(bind=engine)


# ── 5. Include Routers ───────────────────────────────
from .routers import auth, admin, students, property, applications, metrics

app.include_router(metrics.router)
app.include_router(auth.router)              # /auth/login, /auth/register, /auth/verify-email, /auth/reset-password
app.include_router(admin.router)             # /admin/stats, /admin/applications
app.include_router(property.router, prefix="/students")  # /students/properties
app.include_router(students.router)          # /students/applications/my-applications
app.include_router(applications.router, prefix="/students")  # /students/applications

# ── 6. Serve uploaded images ─────────────────────────────
UPLOAD_DIR = Path(__file__).resolve().parents[1] / "static" / "uploads" / "properties"
os.makedirs(UPLOAD_DIR, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")

# ── 7. Root & health check ───────────────────────────────────
@app.get("/")
def root():
    return {
        "message": "CampusStay API is running 🚀",
        "docs": "/docs",
        "version": "1.0.0",
        "status": "healthy"
    }

# ADD THIS - Handle HEAD requests for health checks
@app.head("/")
def root_head():
    return Response(status_code=200)

@app.get("/health")
def health():
    return {
        "status": "healthy",
        "backend_url": os.getenv("BACKEND_URL", "Not configured"),
        "frontend_url": os.getenv("FRONTEND_URL", "Not configured")
    }

# ADD THIS - Handle HEAD requests for health checks
@app.head("/health")
def health_head():
    return Response(status_code=200)
