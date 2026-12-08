from fastapi import FastAPI, Request, Response, Query
import uvicorn
from google import genai
import requests
import os

# 1. CONFIGURACIÓN DE GEMINI (Pega tu clave AQ. entre las comillas)
GEMINI_API_KEY = "AQ.Ab8RN6LGHYC54bY-lEhZ72uxBjiF48I00Ryky9x1hf-1klofTQ" 
client = genai.Client(api_key=GEMINI_API_KEY)

# 2. TOKEN DE META
META_ACCESS_TOKEN = "EAGlCYdBkv9QBTHHkYhQuQrZAkFZANZAYvUeYpszSYyEr4yge5MondDd1crA2QmxuB293S7Wnr03jZCeDIP15u5tkDYYMteXDVCyxeWSDK4m4M0BkJs2Kner1fCZAPtcykIZCxL4txZBkkWEmeMvqU0ZAxXJjGvaq2ZAwinJ1b9knaZAZA8eZBLxiLvbuGShx5NF95AZDZD"

app = FastAPI()

PROMPT_SISTEMA = """
Eres un asistente experto en contabilidad para tiendas de abarrotes en México. 
Analiza la imagen o el audio y extrae los datos financieros del día.
Devuelve EXCLUSIVAMENTE un JSON válido con esta estructura, sin texto extra:
{
  "ventas_totales": (número flotante),
  "gastos": [{"concepto": "string", "monto": (número flotante)}],
  "fiados": [{"cliente": "string", "monto": (número flotante)}],
  "confianza": (número entre 0.0 y 1.0 indicando qué tan claro era)
}
Si no tiene datos de negocio, devuelve: {"error": "fuera_de_alcance"}
"""

@app.get("/webhook")
async def verify_webhook(
    hub_mode: str = Query(None, alias="hub.mode"),
    hub_challenge: str = Query(None, alias="hub.challenge"),
    hub_verify_token: str = Query(None, alias="hub.verify_token")
):
    if hub_mode == "subscribe" and hub_verify_token == "libni123":
        return Response(content=hub_challenge, media_type="text/plain")
    return Response(status_code=403)

def procesar_media_con_ia(media_id, tipo):
    print(f"Descargando {tipo} desde Meta...")
    
    url_meta = f"https://graph.facebook.com/v25.0/{media_id}"
    headers = {"Authorization": f"Bearer {META_ACCESS_TOKEN}"}
    respuesta = requests.get(url_meta, headers=headers)
    
    if respuesta.status_code != 200:
        print("Error al obtener URL de Meta:", respuesta.text)
        return

    url_descarga = respuesta.json().get("url")
    archivo = requests.get(url_descarga, headers=headers)
    
    extension = 'jpg' if tipo == 'image' else 'ogg'
    nombre_archivo = f"temp_{media_id}.{extension}"
    
    with open(nombre_archivo, "wb") as f:
        f.write(archivo.content)
    
    print(f" Archivo guardado. Enviando a Gemini...")

    try:
        # Usamos la librería nueva
        archivo_gemini = client.files.upload(file=nombre_archivo)
        
        respuesta_ia = client.models.generate_content(
            model='gemini-3.8-flash',
            contents=[PROMPT_SISTEMA, archivo_gemini]
        )
        
        print("\n--- RESULTADO DE LA IA ---")
        print(respuesta_ia.text)
        print("--------------------------\n")
    except Exception as e:
        print(f"Error con Gemini: {e}")
    finally:
        if os.path.exists(nombre_archivo):
            os.remove(nombre_archivo)

@app.post("/webhook")
async def receive_message(request: Request):
    body = await request.json()
    print("\n--- ¡Nuevo mensaje recibido! ---")

    try:
        entry = body["entry"][0]
        changes = entry["changes"][0]
        value = changes["value"]
        
        if "messages" in value:
            mensaje = value["messages"][0]
            tipo_mensaje = mensaje["type"]
            
            if tipo_mensaje == "image":
                procesar_media_con_ia(mensaje["image"]["id"], "image")
            elif tipo_mensaje == "audio":
                procesar_media_con_ia(mensaje["audio"]["id"], "audio")
            elif tipo_mensaje == "text":
                print(f"Texto recibido: {mensaje['text']['body']}")

    except Exception as e:
        print(f"Aviso: {e}")

    return {"status": "ok"}

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=3000)