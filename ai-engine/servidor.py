from fastapi import FastAPI, Request, Response, Query
import uvicorn
from google import genai
import requests
import os
import json

# 1. CONFIGURACIÓN DE GEMINI
GEMINI_API_KEY = "AQ.Ab8RN6JYLvUJg0VHV-26kEihUoUHsYsXRPmCu9FDZDO-RIoa0w" # <--- PON TU CLAVE
client = genai.Client(api_key=GEMINI_API_KEY)

# 2. TOKENS DE META
META_ACCESS_TOKEN = "EAGlCYdBkv9QBTEFfgqzsHIm43tWUM4EDJpzHLIFAX5WfRYdYyPNsjg44SEoD6GuuYwpKve8BnrqHk9wustr2sPizTNsZC1x06PfEEuZB3Uqmcwo09l9PYO4YZAFp563ZBtEBXdNpkttSiGwSi9bSLZAF9e3xeZAsC4MBVPNXNM7vzLLyWqaMuBjhxaAaagOQZDZD" # <--- PON TU TOKEN
META_PHONE_NUMBER_ID = "1483143434886146" # <--- PON TU ID DE NÚMERO (donde dice From en Meta)

# 3. URL DE MARCO
BACKEND_URL = "https://tiendita-backend-api.onrender.com/api/cortes/lote"

# Número de teléfono de prueba para el backend (según las instrucciones de Marco)
TELEFONO_TIENDA =  "5215573676213"

app = FastAPI()

PROMPT_SISTEMA = """
Eres un asistente experto en contabilidad para tiendas de abarrotes en México. 
Analiza la imagen o el audio y extrae los datos financieros del día.
Devuelve EXCLUSIVAMENTE un JSON válido con esta estructura, sin texto extra:
{
  "es_tema_tienda": true,
  "ventas_totales": (número flotante),
  "gastos": [{"concepto": "string", "monto": (número flotante)}],
  "fiados": [{"cliente": "string", "monto": (número flotante)}],
  "confianza": (número entre 0.0 y 1.0)
}
Si no tiene datos de negocio, devuelve: {"es_tema_tienda": false}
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

# FUNCIÓN PARA RESPONDER POR WHATSAPP
def enviar_whatsapp(numero_destino, mensaje):
    url = f"https://graph.facebook.com/v21.0/{META_PHONE_NUMBER_ID}/messages"
    headers = {
        "Authorization": f"Bearer {META_ACCESS_TOKEN}",
        "Content-Type": "application/json"
    }
    payload = {
        "messaging_product": "whatsapp",
        "to": numero_destino,
        "type": "text",
        "text": {"body": mensaje}
    }
    respuesta = requests.post(url, headers=headers, json=payload)
    if respuesta.status_code != 200:
        print("Error al enviar WhatsApp:", respuesta.text)

# FUNCIÓN PARA MANDAR AL BACKEND
def guardar_en_backend(datos_json):
    try:
        # Adaptamos el JSON al contrato de Marco
        payload = {
            "whatsapp_numero": TELEFONO_TIENDA,
            "ventas_totales": datos_json.get("ventas_totales", 0),
            "gastos": datos_json.get("gastos", []),
            "fiados": datos_json.get("fiados", []),
            "confianza": datos_json.get("confianza", 1.0)
        }
        print("Enviando a Marco:", payload)
        respuesta = requests.post(BACKEND_URL, json=payload)
        print("Respuesta de Marco:", respuesta.status_code, respuesta.text)
        return respuesta.json()
    except Exception as e:
        print("Error al conectar con el backend de Marco:", e)
        return None

def procesar_media_con_ia(media_id, tipo, numero_remitente):
    print(f"⬇️ Descargando {tipo} desde Meta...")
    
    url_meta = f"https://graph.facebook.com/v21.0/{media_id}"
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
    
    print(f"✅ Archivo guardado. Enviando a Gemini...")

    try:
        archivo_gemini = client.files.upload(file=nombre_archivo)
        
        respuesta_ia = client.models.generate_content(
            model='gemini-3.8-flash', # O el que te haya funcionado ayer
            contents=[PROMPT_SISTEMA, archivo_gemini]
        )
        
        texto_ia = respuesta_ia.text.strip()
        print("\n--- RESULTADO DE LA IA ---\n", texto_ia, "\n--------------------------")
        
        # Limpiamos el texto por si Gemini pone las típicas comillas de markdown ```json
        if texto_ia.startswith("```json"):
            texto_ia = texto_ia.replace("```json\n", "").replace("```", "")
        
        datos_json = json.loads(texto_ia)

        # REGLA 1: Fuera de tema
        if not datos_json.get("es_tema_tienda", True):
            enviar_whatsapp(numero_remitente, "Solo puedo ayudarte con ventas, inventario, fiados y pagos de tu tienda.")
            return

        # REGLA 2: Baja confianza
        confianza = datos_json.get("confianza", 1.0)
        if confianza < 0.85:
            enviar_whatsapp(numero_remitente, "Oye, leí los números pero no estoy 100% seguro. ¿Podrías revisar que estén bien o mandarme una foto más clara?")
            return

        # REGLA 3: Mandar a Marco
        respuesta_backend = guardar_en_backend(datos_json)
        
        if respuesta_backend:
            # Armar el mensaje de respuesta consolidado
            ventas = datos_json.get("ventas_totales", 0)
            mensaje = f"✅ ¡Corte guardado con éxito!\n\nVentas totales de hoy: ${ventas}"
            
            # Si Marco nos devuelve stock bajo o sugerencias, las agregamos
            if "stock_bajo" in respuesta_backend and respuesta_backend["stock_bajo"]:
                mensaje += "\n\n⚠️ Productos por agotarse:\n"
                for prod in respuesta_backend["stock_bajo"]:
                    mensaje += f"- {prod['nombre']}: pide {prod['sugerencia_pedir']}\n"
            
            mensaje += "\nRevisa tu panel completo en la PWA."
            enviar_whatsapp(numero_remitente, mensaje)
        else:
            enviar_whatsapp(numero_remitente, "Leí tu corte bien, pero hubo un error al guardarlo en el sistema. Intenta de nuevo más tarde.")

    except Exception as e:
        print(f"Error procesando IA o JSON: {e}")
        enviar_whatsapp(numero_remitente, "No pude entender bien la imagen o el audio. ¿Me lo puedes mandar de nuevo?")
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
            numero_remitente = mensaje["from"] # El número de quien te mandó el mensaje
            
            if tipo_mensaje == "image":
                procesar_media_con_ia(mensaje["image"]["id"], "image", numero_remitente)
            elif tipo_mensaje == "audio":
                procesar_media_con_ia(mensaje["audio"]["id"], "audio", numero_remitente)
            elif tipo_mensaje == "text":
                texto = mensaje["text"]["body"]
                print(f"Texto recibido: {texto}")
                # Si el usuario manda texto, le respondemos
                if "hola" in texto.lower():
                     enviar_whatsapp(numero_remitente, "¡Hola! Soy tu asistente. Mándame una foto de tu hoja de corte o una nota de voz con tus ventas de hoy.")

    except Exception as e:
        print(f"Aviso: {e}")

    return {"status": "ok"}

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=3000)