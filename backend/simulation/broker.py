# -*- coding: utf-8 -*-
"""
MQTTBroker - Simule Mosquitto (patron Pub/Sub).
Rapport section 5.2 : bus d'evenements thread-safe.
"""
import threading
import queue
import time
from collections import defaultdict, deque


class MQTTBroker:
    def __init__(self):
        self._subs: dict = defaultdict(list)
        self._lock = threading.Lock()
        self.published = 0
        self.delivered = 0
        self.bytes_total = 0
        # deque avec taille max : append O(1) + pop O(1), pas de list.pop(0) O(n)
        self._log: deque = deque(maxlen=300)
        self._log_lock = threading.Lock()

    def subscribe(self, topic: str, q: queue.Queue):
        with self._lock:
            self._subs[topic].append(q)

    def publish(self, topic: str, payload: dict):
        with self._lock:
            self.published += 1
            self.bytes_total += len(str(payload))
            subs = list(self._subs.get(topic, []))

        msg = {"topic": topic, "payload": payload, "ts": time.time()}
        for q in subs:
            try:
                q.put_nowait(msg)
                self.delivered += 1
            except queue.Full:
                pass

        with self._log_lock:
            self._log.append(msg)   # deque(maxlen=300) : eviction automatique O(1)

    def recent_events(self, n: int = 10) -> list:
        with self._log_lock:
            return list(self._log)[-n:]


broker = MQTTBroker()
