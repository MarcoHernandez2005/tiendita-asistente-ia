from fastapi import BackgroundTasks, FastAPI, Request, Response, Query
import uvicorn
from google import genai
import requests
import os
import json


from pathlib import Path
from dotenv import load_dotenv

# Las claves y números se leen del archivo .env de la raíz del repo (ver .env.example).
# Nunca escribas aquí valores reales: .env está en .gitignore y este archivo no.
load_dotenv(Path(__file__).resolve().parent.parent / ".env")


def variable_requerida(nombre):
    valor = os.getenv(nombre, "").strip()
    if not valor:
        raise RuntimeError(f"Falta {nombre} en el archivo .env (copia .env.example y llénalo)")
    return valor


GEMINI_API_KEY = variable_requerida("AI_API_KEY")
client = genai.Client(api_key=GEMINI_API_KEY)

# WhatsApp Cloud API (Meta)
META_ACCESS_TOKEN = variable_requerida("WHATSAPP_TOKEN")
META_PHONE_NUMBER_ID = variable_requerida("WHATSAPP_PHONE_ID")

# URL del backend de Marco
BACKEND_URL = os.getenv(
    "BACKEND_CORTES_URL", "https://tiendita-backend-api.onrender.com/api/cortes/lote"
)

# Número de WhatsApp de la tienda registrado en el backend (tiendas.whatsapp_numero)
TELEFONO_TIENDA = variable_requerida("TELEFONO_TIENDA")

app = FastAPI()

# Registro para no procesar el mismo mensaje dos veces (evita duplicados)
mensajes_procesados = set()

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

# FUNCIÓN PARA ENVIAR WHATSAPP (CON EL TRUCO PARA MÉXICO 521 <-> 52)
def enviar_whatsapp(numero_destino, mensaje):
    url = f"https://graph.facebook.com/v21.0/{META_PHONE_NUMBER_ID}/messages"
    headers = {
        "Authorization": f"Bearer {META_ACCESS_TOKEN}",
        "Content-Type": "application/json"
    }

    destinos = [numero_destino]
    if numero_destino.startswith("521") and len(numero_destino) == 13:
        destinos.append("52" + numero_destino[3:])
    elif numero_destino.startswith("52") and len(numero_destino) == 12:
        destinos.append("521" + numero_destino[2:])

    for destino in destinos:
        payload = {
            "messaging_product": "whatsapp",
            "to": destino,
            "type": "text",
            "text": {"body": mensaje}
        }
        respuesta = requests.post(url, headers=headers, json=payload)
        if respuesta.status_code == 200:
            print(f"✅ WhatsApp enviado con éxito a {destino}")
            return
        try:
            err_code = respuesta.json().get("error", {}).get("code")
        except Exception:
            err_code = None
        if err_code == 131030 and destino != destinos[-1]:
            continue
        print("Error al enviar WhatsApp:", respuesta.text)

# FUNCIÓN PARA MANDAR AL BACKEND DE MARCO
def guardar_en_backend(datos_json):
    try:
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

# FUNCIÓN QUE PROCESA LA IMAGEN/AUDIO CON GEMINI
def procesar_media_con_ia(media_id, tipo, numero_remitente):
    print(f" Descargando {tipo} desde Meta...")
    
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
    
    print(f" Archivo guardado. Enviando a Gemini...")

    try:
        # Subimos el archivo a Gemini
        archivo_gemini = client.files.upload(file=nombre_archivo)
        
        # Le pedimos la extracción
        respuesta_ia = client.models.generate_content(
            model='gemini-3.8-flash', # Si falla, cámbialo a 'gemini-1.5-flash'
            contents=[PROMPT_SISTEMA, archivo_gemini]
        )
        
        texto_ia = respuesta_ia.text.strip()
        print("\n--- RESULTADO DE LA IA ---\n", texto_ia, "\n--------------------------")
        
        # Limpiamos el texto por si Gemini pone comillas de markdown
        if texto_ia.startswith("```json"):
            texto_ia = texto_ia.replace("```json\n", "").replace("```", "")
        
        datos_json = json.loads(texto_ia)

        # Regla 1: Fuera de tema
        if not datos_json.get("es_tema_tienda", True):
            enviar_whatsapp(numero_remitente, "Solo puedo ayudarte con ventas, inventario, fiados y pagos de tu tienda.")
            return

        # Regla 2: Baja confianza
        confianza = datos_json.get("confianza", 1.0)
        if confianza < 0.85:
            enviar_whatsapp(numero_remitente, "Oye, leí los números pero no estoy 100% seguro. ¿Podrías revisar que estén bien o mandarme una foto más clara?")
            return

        # Regla 3: Mandar a Marco
        respuesta_backend = guardar_en_backend(datos_json)
        
        if respuesta_backend:
            ventas = datos_json.get("ventas_totales", 0)
            mensaje = f" ¡Corte guardado con éxito!\n\nVentas totales de hoy: ${ventas}"
            
            if "stock_bajo" in respuesta_backend and respuesta_backend["stock_bajo"]:
                mensaje += "\n Productos por agotarse:\n"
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

# RUTA PARA RECIBIR MENSAJES (CON BACKGROUND TASKS PARA NO DUPLICAR)
@app.post("/webhook")
async def receive_message(request: Request, background_tasks: BackgroundTasks):
    body = await request.json()
    print("\n--- ¡Nuevo mensaje recibido! ---")

    try:
        entry = body["entry"][0]
        changes = entry["changes"][0]
        value = changes["value"]

        if "messages" in value:
            mensaje = value["messages"][0]
            msg_id = mensaje.get("id")
            
            # Si el mensaje ya fue procesado, lo ignoramos
            if msg_id in mensajes_procesados:
                print(f"Mensaje duplicado ignorado: {msg_id}")
                return {"status": "ok"}
            if msg_id:
                mensajes_procesados.add(msg_id)

            tipo_mensaje = mensaje["type"]
            numero_remitente = mensaje["from"]

            if tipo_mensaje == "image":
                # Lo mandamos a segundo plano para contestar rápido a Meta
                background_tasks.add_task(procesar_media_con_ia, mensaje["image"]["id"], "image", numero_remitente)
            elif tipo_mensaje == "audio":
                background_tasks.add_task(procesar_media_con_ia, mensaje["audio"]["id"], "audio", numero_remitente)
            elif tipo_mensaje == "text":
                texto = mensaje["text"]["body"]
                print(f"Texto recibido: {texto}")
                if "hola" in texto.lower():
                    background_tasks.add_task(
                        enviar_whatsapp,
                        numero_remitente,
                        "¡Hola! Soy tu asistente. Mándame una foto de tu hoja de corte o una nota de voz con tus ventas de hoy."
                    )

    except Exception as e:
        print(f"Aviso: {e}")

    return {"status": "ok"}

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=3000) 