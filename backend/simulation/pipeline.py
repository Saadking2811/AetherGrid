# -*- coding: utf-8 -*-
"""
Pipeline Pipe-and-Filter : Validation → Aggregation → Alert
Rapport section 5.3 : traitement en pipeline des donnees meteorologiques.
"""
import threading
import queue
import time
import numpy as np

from .broker import broker

_rng = np.random.default_rng(123)


class ValidationService(threading.Thread):
    """Filtre 1 : valide les donnees brutes (plage physique)."""

    def __init__(self):
        super().__init__(daemon=True)
        self._q     = queue.Queue(maxsize=2000)
        self._stop  = threading.Event()
        self.processed = 0
        self.rejected  = 0
        broker.subscribe("weather/raw", self._q)

    def run(self):
        while not self._stop.is_set():
            try:
                msg = self._q.get(timeout=0.3)
                p   = msg["payload"]
                if -20 <= p["temperature"] <= 60 and 0 <= p["humidity"] <= 100:
                    broker.publish("weather/validated", {
                        **p,
                        "quality_score": round(1 - abs(p["temperature"] - 20) / 80, 3),
                        "validated_at":  time.time(),
                    })
                    self.processed += 1
                else:
                    self.rejected += 1
            except queue.Empty:
                pass

    def stop(self): self._stop.set()


class AggregationService(threading.Thread):
    """Filtre 2 : agrege par fenetre glissante de 5 messages."""

    def __init__(self):
        super().__init__(daemon=True)
        self._q     = queue.Queue(maxsize=2000)
        self._buf   = []
        self._stop  = threading.Event()
        self.aggregated = 0
        broker.subscribe("weather/validated", self._q)

    def run(self):
        while not self._stop.is_set():
            try:
                msg = self._q.get(timeout=0.3)
                self._buf.append(msg["payload"])
                if len(self._buf) >= 5:
                    temps  = [m["temperature"] for m in self._buf]
                    humids = [m["humidity"]     for m in self._buf]
                    broker.publish("weather/aggregated", {
                        "count":          len(self._buf),
                        "temp_mean":      round(float(np.mean(temps)),  2),
                        "temp_std":       round(float(np.std(temps)),   2),
                        "humidity_mean":  round(float(np.mean(humids)), 2),
                        "nowcast_score":  round(float(_rng.uniform(0.72, 0.98)), 3),
                        "aggregated_at":  time.time(),
                    })
                    self.aggregated += 1
                    self._buf.clear()
            except queue.Empty:
                pass

    def stop(self): self._stop.set()


class AlertService(threading.Thread):
    """Filtre 3 : moteur de regles — publie alertes si anomalie."""

    def __init__(self):
        super().__init__(daemon=True)
        self._q    = queue.Queue(maxsize=500)
        self._stop = threading.Event()
        self.alerts = 0
        broker.subscribe("weather/aggregated", self._q)

    def run(self):
        while not self._stop.is_set():
            try:
                msg = self._q.get(timeout=0.3)
                p   = msg["payload"]
                if p["temp_std"] > 4.0 or p["nowcast_score"] < 0.78:
                    broker.publish("weather/alerts", {
                        "level": "WARNING",
                        "score": p["nowcast_score"],
                        "ts":    time.time(),
                    })
                    self.alerts += 1
            except queue.Empty:
                pass

    def stop(self): self._stop.set()
