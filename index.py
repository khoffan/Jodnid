import os

import uvicorn
from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from core.config_settings import settings
from helper.logger import get_logger
from model.models import create_db_and_tables
from routes.api_administrator_v1 import AdministratorAPIs
from routes.api_cron_v1 import CronAPis
from routes.api_liff_v1 import LiffApi

load_dotenv()

app = FastAPI()

origins = [
    settings.FRONTEND_URL,
    settings.ADMIN_URL,
    "https://jodnid.vercel.app",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


logger = get_logger()


# ดัก exception ที่ไม่มีใครดัก (ตอบ 500) ให้ลง SystemLog พร้อม stack trace — ไม่งั้นหน้า metrics
# ของ admin นับ error ต่ำกว่าความจริง (HTTPException / validation error ไม่ผ่านตัวนี้)
@app.exception_handler(Exception)
async def log_unhandled_exception(request: Request, exc: Exception):
    # logger เขียน DB แบบ sync → โยนไป threadpool ไม่ให้บล็อก event loop
    await run_in_threadpool(
        logger.error,
        module="unhandled",
        message=f"{request.method} {request.url.path}: {type(exc).__name__}: {exc}"[:500],
        payload={"method": request.method, "path": request.url.path},
        exc=exc,
    )
    return JSONResponse(
        status_code=500,
        content={"detail": "⚠️ เกิดข้อผิดพลาดในระบบ กรุณาลองใหม่อีกครั้ง"},
    )

liff_api = LiffApi(logger=logger)
cron_apis = CronAPis(logger=logger)
administrator_api = AdministratorAPIs(logger=logger)

# start service
liff_api.setup_router()
cron_apis.setup_router()
administrator_api.setup_router()


app.include_router(liff_api.router)
app.include_router(cron_apis.router)
app.include_router(administrator_api.router)


@app.get("/")
async def root():
    return {"message": "Hello World"}


if __name__ == "__main__":
    create_db_and_tables()
    port = int(os.getenv("PORT", 5005))  # ถ้าไม่มีใน .env ให้ใช้ 5005 เป็น default
    logger.info(module="app", message=f"Starting server on port {port}")
    uvicorn.run("index:app", host="0.0.0.0", port=port, reload=True)
