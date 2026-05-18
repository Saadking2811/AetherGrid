#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
AetherGrid — Lanceur principal
Usage : python run.py
"""
import subprocess
import sys
import os
import webbrowser
import threading
import time


def install_deps():
    req = os.path.join(os.path.dirname(os.path.abspath(__file__)), "backend", "requirements.txt")
    print("  Installation des dependances...")
    subprocess.run(
        [sys.executable, "-m", "pip", "install", "-r", req, "-q"],
        check=True
    )
    print("  Dependances OK.")


def open_browser():
    time.sleep(2.5)
    webbrowser.open("http://localhost:8000")


if __name__ == "__main__":
    print()
    print("=" * 60)
    print("  AetherGrid v2 — Nowcasting Distribue sur Vehicules")
    print("  Auteur / Chercheur & Implementeur :")
    print("    Namoune Saad Seif el islam — ESI 2SIL")
    print("=" * 60)

    install_deps()

    print()
    print("  Demarrage du serveur FastAPI...")
    print("  Dashboard => http://localhost:8000")
    print("  (Ctrl+C pour arreter)")
    print()

    threading.Thread(target=open_browser, daemon=True).start()

    backend_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "backend")
    subprocess.run(
        [sys.executable, "-m", "uvicorn", "main:app",
         "--host", "0.0.0.0", "--port", "8000"],
        cwd=backend_dir
    )
