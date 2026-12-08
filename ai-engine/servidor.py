from fastapi import FastAPI, Request, Response, Query
import uvicorn
import google.generativeai as genai
import requests
import os

# 1. CONFIGURACIÓN DE GEMINI (Pon aquí tu API KEY)
GEMINI_API_KEY = AQ.Ab8RN6Kr29iaY4Efwg5Se8tmJwNvyRupMTyQER_8JejNRORg6Q 
genai.configure(api_key=GEMINI_API_KEY)
modelo = genai.GenerativeModel('gemini-1.5-flash')

# 2. TOKEN DE META (Para poder descargar las fotos y audios)
# Ve a tu panel de Meta, en API Setup, y copia el "Token de acceso temporal"
META_ACCESS_TOKEN = EAGlCYdBkv9QBTClXMi1Kz7BfvHOQIVqBxOUgwJxaWsrhTnX8yXvOHQUMtIinrv5jIvX30RZC3aPOCliA01Qve92FObhYIEgfNhPUkd3EdQp8ZBmFXUeVMv8csYbcewZCuv5MMueSeTMD0JHwFk8BPZC9jJZCZBrwyqsxpchQn4kc9gn9oldaKov4VImvV9xgZDZD

app = FastAPI()

# EL PROMPT QUE USARÁ LA IA (Basado en tu prompts.md)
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

# RUTA DE VERIFICACIÓN
@app.get("/webhook")
async def verify_webhook(
    hub_mode: str = Query(None, alias="hub.mode"),
    hub_challenge: str = Query(None, alias="hub.challenge"),
    hub_verify_token: str = Query(None, alias="hub.verify_token")
):
    if hub_mode == "subscribe" and hub_verify_token == "libni123":
        return Response(content=hub_challenge, media_type="text/plain")
    return Response(status_code=403)

# FUNCIÓN PARA DESCARGAR DE META Y PASAR A GEMINI
def procesar_media_con_ia(media_id, tipo):
    print(f"⬇️ Descargando {tipo} desde Meta...")
    
    # 1. Obtener la URL del archivo usando el media_id
    url_meta = f"https://graph.facebook.com/v25.0/{media_id}"
    headers = {"Authorization": f"Bearer {META_ACCESS_TOKEN}"}
    respuesta = requests.get(url_meta, headers=headers)
    
    if respuesta.status_code != 200:
        return {"error": "No se pudo obtener la URL de Meta"}

    url_descarga = respuesta.json().get("url")
    
    # 2. Descargar el archivo real
    archivo = requests.get(url_descarga, headers=headers)
    nombre_archivo = f"temp_{media_id}.{'jpg' if tipo == 'image' else 'ogg'}"
    
    with open(nombre_archivo, "wb") as f:
        f.write(archivo.content)
    
    print(f"✅ Archivo guardado como {nombre_archivo}. Enviando a Gemini...")

    # 3. Subir el archivo a Gemini y pedir el análisis
    archivo_gemini = genai.upload_file(path=nombre_archivo)
    
    # 4. Generar la respuesta
    respuesta_ia = modelo.generate_content([PROMPT_SISTEMA, archivo_gemini])
    
    print("\n--- RESULTADO DE LA IA ---")
    print(respuesta_ia.text)
    print("--------------------------\n")
    
    # Borramos el archivo temporal para no llenar la compu
    os.remove(nombre_archivo)
    return respuesta_ia.text

# RUTA PARA RECIBIR MENSAJES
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
                media_id = mensaje["image"]["id"]
                procesar_media_con_ia(media_id, "image")

            elif tipo_mensaje == "audio":
                media_id = mensaje["audio"]["id"]
                procesar_media_con_ia(media_id, "audio")

            elif tipo_mensaje == "text":
                print(f"Texto recibido: {mensaje['text']['body']}")

    except Exception as e:
        print(f"Aviso: {e}")

    return {"status": "ok"}

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=3000)