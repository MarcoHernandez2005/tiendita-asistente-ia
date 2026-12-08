from fastapi import FastAPI

app = FastAPI(title="Tiendita Asistente IA API")

@app.get("/health")
def health():
    return {"status": "ok"}