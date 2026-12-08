from fastapi import FastAPI, Request, Response, Query
import uvicorn

app = FastAPI()

# 1. RUTA DE VERIFICACIÓN
@app.get("/webhook")
async def verify_webhook(
    hub_mode: str = Query(None, alias="hub.mode"),
    hub_challenge: str = Query(None, alias="hub.challenge"),
    hub_verify_token: str = Query(None, alias="hub.verify_token")
):
    if hub_mode == "subscribe" and hub_verify_token == "libni123":
        print("¡WEBHOOK VERIFICADO POR META!")
        return Response(content=hub_challenge, media_type="text/plain")
    return Response(status_code=403)

# 2. RUTA DE MENSAJES
@app.post("/webhook")
async def receive_message(request: Request):
    body = await request.json()
    print("Mensaje recibido:", body)
    return {"status": "ok"}

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=3000)