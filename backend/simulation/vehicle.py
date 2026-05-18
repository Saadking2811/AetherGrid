# -*- coding: utf-8 -*-
"""
VehicleState + VehicleNode
Rapport section 6.1 : couche vehicule (OBU Edge node).
Chaque vehicule est ancre dans une CelluleH3 (home_col, home_row).
Plusieurs vehicules partagent la meme cellule H3 (metamodele : CelluleH3 → contient * → VehiculeConnecte).
"""
import threading
import time
import numpy as np

from .broker import broker
from .rl_agent import RLAgent, PRICE_MAX

CITY      = 1040.0
TICK      = 0.25
HEX_CELLS = 3
CELL_SIZE = CITY / HEX_CELLS   # ~346 m par cellule (grille 3x3 Alger)

# Grille 3×3 — communes d'Alger (col, row) :
# Col 0 → Alger Ouest (C1)  |  Col 1 → Alger Ouest (C1)  |  Col 2 → Alger Est (C2)
# (0,0) Bouzareah   (1,0) El Biar      (2,0) Kouba
# (0,1) Ben Aknoun  (1,1) Hydra        (2,1) Hussein Dey
# (0,2) Bir Mourad  (1,2) Sidi M'Hamed (2,2) El Harrach
HOME_CELLS_DEFAULT = [
    (0, 0), (0, 0),   # Bouzareah    : 2 OBU
    (0, 1), (0, 1),   # Ben Aknoun   : 2 OBU
    (0, 2),           # Bir Mourad   : 1 OBU  (utilise pour S6)
    (1, 0), (1, 0),   # El Biar      : 2 OBU
    (1, 1), (1, 1),   # Hydra        : 2 OBU
    (1, 2),           # Sidi M'Hamed : 1 OBU
    (2, 0), (2, 0),   # Kouba        : 2 OBU
    (2, 1), (2, 1),   # Hussein Dey  : 2 OBU
    (2, 2),           # El Harrach   : 1 OBU
]

_rng     = np.random.default_rng(42)
_id_lock = threading.Lock()
_counter = 0


def _next_id() -> int:
    global _counter
    with _id_lock:
        v = _counter
        _counter += 1
        return v


class VehicleState:
    """Vehicule connecte (OBU) ancre dans sa CelluleH3 — noeud Edge."""

    def __init__(self, home_hex: tuple = None):
        self.id  = _next_id()

        # Cellule H3 d'ancrage (rapport : chaque vehicule appartient a une cellule)
        if home_hex:
            self.home_col, self.home_row = home_hex
        else:
            self.home_col = int(_rng.integers(0, HEX_CELLS))
            self.home_row = int(_rng.integers(0, HEX_CELLS))

        # Position initiale : a l'interieur de la cellule d'ancrage
        cx0 = self.home_col * CELL_SIZE
        cy0 = self.home_row * CELL_SIZE
        self.pos = [
            float(_rng.uniform(cx0 + 12, cx0 + CELL_SIZE - 12)),
            float(_rng.uniform(cy0 + 12, cy0 + CELL_SIZE - 12)),
        ]

        self.speed        = float(_rng.uniform(4, 9))
        self.capacity     = int(_rng.integers(3, 9))
        self.cost_factor  = float(_rng.uniform(1.8, 3.2))
        self.agent        = RLAgent()
        self.active       = True
        self.tasks_done   = 0
        self.in_auction   = False
        self.is_winner    = False
        self._winner_ttl  = 0.0

    def move(self):
        """Deplacement contraint a l'interieur de la cellule H3 d'ancrage."""
        cx0 = self.home_col * CELL_SIZE
        cy0 = self.home_row * CELL_SIZE
        margin = 10.0
        dx = float(_rng.uniform(-self.speed, self.speed))
        dy = float(_rng.uniform(-self.speed, self.speed))
        self.pos[0] = max(cx0 + margin, min(cx0 + CELL_SIZE - margin, self.pos[0] + dx))
        self.pos[1] = max(cy0 + margin, min(cy0 + CELL_SIZE - margin, self.pos[1] + dy))

        if self._winner_ttl > 0:
            self._winner_ttl -= TICK
            if self._winner_ttl <= 0:
                self.is_winner = False

    def true_cost(self, D: int, R: int) -> float:
        return float(min(PRICE_MAX, self.cost_factor * D + 4.0 * R / self.capacity))

    def to_dict(self) -> dict:
        return {
            "id":         self.id,
            "x":          round(self.pos[0], 1),
            "y":          round(self.pos[1], 1),
            "hex_col":    self.home_col,
            "hex_row":    self.home_row,
            "active":     self.active,
            "in_auction": self.in_auction,
            "is_winner":  self.is_winner,
            "tasks_done": self.tasks_done,
            "capacity":   self.capacity,
        }


class VehicleNode(threading.Thread):
    """Thread qui publie weather/raw sur le broker MQTT."""

    def __init__(self, vehicle: VehicleState):
        super().__init__(daemon=True)
        self.v      = vehicle
        self._stop  = threading.Event()

    def run(self):
        while not self._stop.is_set() and self.v.active:
            self.v.move()
            broker.publish("weather/raw", {
                "vehicle_id":  self.v.id,
                "hex_col":     self.v.home_col,
                "hex_row":     self.v.home_row,
                "position":    list(self.v.pos),
                "temperature": round(float(20 + _rng.normal(0, 3)), 2),
                "humidity":    round(float(np.clip(60 + _rng.normal(0, 10), 0, 100)), 2),
                "pressure":    round(float(1013 + _rng.normal(0, 5)), 2),
                "wind_speed":  round(float(max(0, _rng.normal(12, 4))), 2),
                "capacity":    self.v.capacity,
                "preprocessed": True,
            })
            time.sleep(TICK)

    def stop(self):
        self._stop.set()
