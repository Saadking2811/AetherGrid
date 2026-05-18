# -*- coding: utf-8 -*-
"""
CoordinatorNode — drone coordinateur.
Rapport section 5.4 : election Raft-like + enchere hollandaise + Q-learning.
C3 = drone de secours (standby) : intervient si C1 ou C2 tombe en panne.
"""
import threading
import queue
import time
import numpy as np

from .broker import broker
from .rl_agent import RLAgent

CITY      = 1040.0
HEX_CELLS = 3
CELL_SIZE = CITY / HEX_CELLS   # ~346 m — grille 3x3 communes Alger

_rng = np.random.default_rng(99)

# Rapport section 2.5.2 — drones regionaux
# C1 : Alger Ouest (cols 0-1)   C2 : Alger Est (col 2)
# C3 : drone de secours (standby)
SUPERVISION: dict = {
    1: {"cols": [0, 1], "color": "#27ae60"},   # Alger Ouest
    2: {"cols": [2],    "color": "#1a5fa8"},   # Alger Est
    3: {"cols": [],     "color": "#e67e22"},   # standby : region variable
}

# Patrouille centrale du drone de secours (colonne 1 — frontiere des regions)
_STANDBY_PATROL = [(1, 0), (1, 1), (1, 2)]


def _cell_center(col: int, row: int):
    return [(col + 0.5) * CELL_SIZE, (row + 0.5) * CELL_SIZE]


class CoordinatorNode(threading.Thread):
    """
    Drone coordinateur : heartbeat Raft + enchere hollandaise.
    Etats : leader | follower | candidate | offline | standby
    """

    def __init__(self, node_id: int, is_leader: bool = True,
                 hb_interval: float = 0.20, standby: bool = False):
        super().__init__(daemon=True)
        self.id        = node_id
        self.hb_ivl    = hb_interval
        self._stop     = threading.Event()
        self._q        = queue.Queue(maxsize=500)
        self._last_hb  = time.time()
        self._lock     = threading.Lock()
        self._vehs     = {}
        self._standby_patrol_idx = 0

        # Etat initial
        if standby:
            self.state = "standby"
            self.supervision_cols  = []
            self.supervision_color = SUPERVISION[node_id]["color"]
        else:
            self.state = "leader" if is_leader else "follower"
            self.supervision_cols  = SUPERVISION.get(node_id, {}).get("cols", [])
            self.supervision_color = SUPERVISION.get(node_id, {}).get("color", "#777")

        # Position de depart
        if standby:
            # Centre de la ville (frontiere entre les deux regions)
            self.pos = _cell_center(3, 3)
            self._patrol_col = 3
            self._patrol_row = 3
        else:
            patrol_col = 0 if node_id == 1 else 2
            self.pos = _cell_center(patrol_col, 1)
            self._patrol_col = patrol_col
            self._patrol_row = 3
        self._patrol_dir = 1

        self._last_auction_cell = None

        # Metriques
        self.n_auctions       = 0
        self.reward_hist      = []
        self.welfare_hist     = []
        self.latency_hist     = []
        self.overhead_dutch   = 0
        self.overhead_sealed  = 0
        self.revealed_dutch   = 0
        self.participants_tot = 0
        self.tasks_lost       = 0
        self._elections       = []
        self.last_winner_id   = None

        broker.subscribe("weather/validated", self._q)

    # ── Enregistrement vehicules ─────────────────────────────────────
    def register_vehicles(self, vehs: list):
        with self._lock:
            self._vehs = {v.id: v for v in vehs}

    # ── Activation / desactivation (drone de secours) ───────────────
    def activate(self, cols: list, color: str):
        """Active le drone de secours sur la region du drone en panne."""
        # Vider la file accumulee en veille
        while not self._q.empty():
            try: self._q.get_nowait()
            except queue.Empty: break
        self.supervision_cols  = cols
        self.supervision_color = color
        self._patrol_col = cols[len(cols) // 2] if cols else 3
        self._patrol_row = 3
        self._last_hb    = time.time()
        self._last_auction_cell = None
        self.state = "leader"
        broker.publish("coord/secours", {
            "drone": self.id, "action": "activated", "region": cols
        })

    def deactivate(self):
        """Retour en veille (standby) apres retablissement du drone principal."""
        self.supervision_cols  = []
        self.supervision_color = SUPERVISION[self.id]["color"]
        self.state = "standby"
        self._last_auction_cell = None
        self.pos = list(_cell_center(3, 3))
        self._patrol_col = 3
        self._patrol_row = 3
        broker.publish("coord/secours", {
            "drone": self.id, "action": "deactivated"
        })

    # ── Boucle principale ────────────────────────────────────────────
    def run(self):
        while not self._stop.is_set():
            self._step()
            time.sleep(max(0.01, self.hb_ivl / 4))

    def _step(self):
        if self.state == "offline":
            return

        if self.state == "standby":
            self._patrol_standby()
            # Drainer la file pour eviter overflow
            try: self._q.get_nowait()
            except queue.Empty: pass
            return

        # ── Leader : publie le heartbeat Raft ───────────────────────
        if self.state == "leader":
            broker.publish("coord/heartbeat", {"from": self.id, "ts": time.time()})
            self._last_hb = time.time()

        # ── Follower : detecte la panne du leader ───────────────────
        elif self.state == "follower":
            if time.time() - self._last_hb > 3 * self.hb_ivl:
                self._start_election()

        # ── Leader ET Follower : patrouille + encheres sur leur region
        # Rapport : chaque DroneCoordon supervise sa region independamment
        if self.state in ("leader", "follower") and self.supervision_cols:
            self._patrol_region()
            self._run_auction()

    # ── Enchere sur la region supervisee ────────────────────────────
    def _run_auction(self):
        """Traite un message meteo et orchestre une enchere hollandaise."""
        try:
            self._q.get_nowait()
        except queue.Empty:
            return

        with self._lock:
            active = [v for v in self._vehs.values() if v.active]

        if len(active) < 2:
            self.tasks_lost += 1
            return

        D = int(_rng.integers(1, 6))
        R = int(_rng.integers(1, 6))

        target_col = int(_rng.choice(self.supervision_cols)) if self.supervision_cols else 0
        target_row = int(_rng.integers(0, HEX_CELLS))
        self._last_auction_cell = (target_col, target_row)

        cell_vehs = [v for v in active
                     if v.home_col == target_col and v.home_row == target_row
                     and v.capacity >= R]
        region_vehs = [v for v in active
                       if v.home_col in self.supervision_cols and v.capacity >= R]
        parts = cell_vehs if len(cell_vehs) >= 2 else region_vehs
        if len(parts) < 2:
            self.tasks_lost += 1
            return

        for v in active:
            v.in_auction = False
        for v in parts:
            v.in_auction = True

        t0 = time.perf_counter()
        winner, payment = self._dutch_auction(parts, D, R)
        lat_ms = (time.perf_counter() - t0) * 1000.0

        for v in parts:
            v.in_auction = False
        winner.is_winner   = True
        winner._winner_ttl = 1.2
        winner.tasks_done += 1
        self.last_winner_id = winner.id

        kappa  = float(_rng.uniform(0.3, 1.0))
        reward = sum(
            -abs(v.agent.choose(RLAgent.encode_state(D, R)) - v.true_cost(D, R))
            for v in parts
        ) / len(parts)

        self.n_auctions      += 1
        self.reward_hist.append(round(reward, 4))
        self.welfare_hist.append(round(kappa * 30.0 - winner.true_cost(D, R), 4))
        self.latency_hist.append(round(lat_ms, 4))
        self.overhead_dutch  += (payment + 1) * 4 + 16
        self.overhead_sealed += len(parts) * 24
        self.revealed_dutch  += 1
        self.participants_tot += len(parts)

        # Eviter la croissance illimitee des historiques (cause de freeze apres quelques minutes)
        if len(self.latency_hist) > 400:
            del self.reward_hist[:-300]
            del self.welfare_hist[:-300]
            del self.latency_hist[:-300]

        broker.publish("auction/done", {
            "winner":       winner.id,
            "payment":      round(payment, 2),
            "lat_ms":       round(lat_ms, 4),
            "participants": len(parts),
            "coord":        self.id,
            "D": D, "R": R,
        })
        # Drone se dirige vers la cellule cible
        tc = _cell_center(target_col, target_row)
        self.pos[0] += (tc[0] - self.pos[0]) * 0.10
        self.pos[1] += (tc[1] - self.pos[1]) * 0.10
        self._patrol_col = target_col
        self._patrol_row = target_row

    # ── Patrouille region supervisee (serpentin) ─────────────────────
    def _patrol_region(self):
        target = _cell_center(self._patrol_col, self._patrol_row)
        dx = target[0] - self.pos[0]
        dy = target[1] - self.pos[1]
        dist = (dx**2 + dy**2) ** 0.5
        if dist < 15.0:
            self._patrol_row += self._patrol_dir
            if self._patrol_row >= HEX_CELLS:
                self._patrol_row = HEX_CELLS - 1
                self._patrol_dir = -1
                if self.supervision_cols:
                    self._patrol_col = int(self.supervision_cols[
                        _rng.integers(0, len(self.supervision_cols))])
            elif self._patrol_row < 0:
                self._patrol_row = 0
                self._patrol_dir = 1
                if self.supervision_cols:
                    self._patrol_col = int(self.supervision_cols[
                        _rng.integers(0, len(self.supervision_cols))])
        else:
            spd = min(dist, 18.0) / dist
            self.pos[0] += dx * spd * 0.08
            self.pos[1] += dy * spd * 0.08

    # ── Patrouille centrale du drone de secours (en veille) ──────────
    def _patrol_standby(self):
        """Drone de secours patrouille au centre (frontiere C1/C2) en veille."""
        col, row = _STANDBY_PATROL[self._standby_patrol_idx % len(_STANDBY_PATROL)]
        target = _cell_center(col, row)
        dx = target[0] - self.pos[0]
        dy = target[1] - self.pos[1]
        dist = (dx**2 + dy**2) ** 0.5
        if dist < 20.0:
            self._standby_patrol_idx = (self._standby_patrol_idx + 1) % len(_STANDBY_PATROL)
        else:
            spd = min(dist, 14.0) / dist
            self.pos[0] += dx * spd * 0.07
            self.pos[1] += dy * spd * 0.07

    # ── Enchere hollandaise + Q-learning ────────────────────────────
    def _dutch_auction(self, parts: list, D: int, R: int):
        s    = RLAgent.encode_state(D, R)
        bids = [(v, v.agent.choose(s)) for v in parts]
        bids.sort(key=lambda b: b[1])
        winner  = bids[0][0]
        payment = bids[1][1] if len(bids) > 1 else bids[0][1]
        for v, a in bids:
            v.agent.update(s, a, -abs(a - v.true_cost(D, R)))
        return winner, payment

    # ── Election Raft-like ───────────────────────────────────────────
    def _start_election(self):
        self.state = "candidate"
        time.sleep(float(_rng.uniform(0.05, 0.15)))
        recovery = round(time.time() - self._last_hb, 2)
        self.state = "leader"
        self._elections.append({"ts": time.time(), "recovery": recovery})
        broker.publish("coord/election", {
            "new_leader": self.id,
            "recovery_s": recovery,
        })
        self._last_hb = time.time()

    def receive_heartbeat(self, ts: float):
        self._last_hb = ts

    def crash(self):
        self.state    = "offline"
        self._last_hb = 0.0

    def recover(self):
        self._last_hb = time.time()
        self.state    = "follower"

    def stop(self): self._stop.set()

    def to_dict(self) -> dict:
        return {
            "id":               self.id,
            "state":            self.state,
            "x":                round(self.pos[0], 1),
            "y":                round(self.pos[1], 1),
            "hb_ms":            round(self.hb_ivl * 1000),
            "n_auctions":       self.n_auctions,
            "n_elections":      len(self._elections),
            "last_recovery":    self._elections[-1]["recovery"] if self._elections else None,
            "supervision_cols": self.supervision_cols,
            "supervision_color": self.supervision_color,
            "auction_cell":     list(self._last_auction_cell) if self._last_auction_cell else None,
        }
