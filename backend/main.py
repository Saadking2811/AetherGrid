# -*- coding: utf-8 -*-
"""
AetherGrid — Serveur FastAPI
WebSocket temps reel + fichiers statiques frontend.
"""
import asyncio
import json
import os
import sys

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

sys.path.insert(0, os.path.dirname(__file__))
from simulation.engine import SimulationEngine

FRONTEND = os.path.normpath(
    os.path.join(os.path.dirname(__file__), "..", "frontend")
)

app    = FastAPI(title="AetherGrid", version="2.0.0")
engine = SimulationEngine()


@app.on_event("startup")
async def _startup():
    engine.start()
    print("=" * 56)
    print("  AetherGrid — Plateforme distribuee de nowcasting")
    print("  Dashboard : http://localhost:8000")
    print("=" * 56)


# ── Servir le frontend ───────────────────────────────────────────────
@app.get("/")
def root():
    return FileResponse(os.path.join(FRONTEND, "index.html"))


@app.get("/sim")
def simulation_page():
    return FileResponse(os.path.join(FRONTEND, "simulation.html"))


app.mount("/static", StaticFiles(directory=FRONTEND), name="static")


# ── WebSocket temps reel ─────────────────────────────────────────────
@app.websocket("/ws")
async def ws_endpoint(ws: WebSocket):
    await ws.accept()
    frame = 0
    try:
        while True:
            state = engine.get_state()
            if state:
                # Serialisation dans un thread pour ne pas bloquer l'event loop
                text = await asyncio.get_event_loop().run_in_executor(
                    None, lambda s=state: json.dumps(s, ensure_ascii=False)
                )
                await ws.send_text(text)

            # Lire commande entrante (non bloquant)
            try:
                raw = await asyncio.wait_for(ws.receive_text(), timeout=0.08)
                cmd = json.loads(raw)
                engine.send_command(cmd)
            except asyncio.TimeoutError:
                pass

            # Ping keepalive toutes les 5 secondes (~17 frames a 0.30s)
            frame += 1
            if frame % 17 == 0:
                await ws.send_text('{"ping":1}')

            await asyncio.sleep(0.30)
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        print(f"WS error: {exc}")
