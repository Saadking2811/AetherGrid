# -*- coding: utf-8 -*-
"""
MetricsCollector — couche API (simule FastAPI / REST).
Rapport section 7 : collecte des metriques pour le dashboard.
"""
import numpy as np
from .broker import broker


class MetricsCollector:
    def __init__(self, c1, c2, c3, vs, ag, al, vehicles: list):
        self.c1   = c1
        self.c2   = c2
        self.c3   = c3
        self.vs   = vs
        self.ag   = ag
        self.al   = al
        self.vehs = vehicles

    def snapshot(self) -> dict:
        # Slicer EN PREMIER pour eviter de concatener des listes enormes
        lh_c1 = self.c1.latency_hist[-80:]
        lh_c2 = self.c2.latency_hist[-80:]
        lh_all = sorted(lh_c1 + lh_c2)   # max 160 elements

        n_auctions_total = self.c1.n_auctions + self.c2.n_auctions
        tasks_lost_total = self.c1.tasks_lost  + self.c2.tasks_lost

        revealed_total = self.c1.revealed_dutch   + self.c2.revealed_dutch
        parts_total    = self.c1.participants_tot  + self.c2.participants_tot
        pirr = revealed_total / max(parts_total, 1)

        rt_all = (
            [e["recovery"] for e in self.c1._elections] +
            [e["recovery"] for e in self.c2._elections] +
            [e["recovery"] for e in self.c3._elections]
        )

        # Historiques : slicer avant concat (evite allocation memoire inutile)
        reward_hist  = self.c1.reward_hist[-100:]  + self.c2.reward_hist[-100:]
        welfare_hist = self.c1.welfare_hist[-100:] + self.c2.welfare_hist[-100:]

        return {
            "n_pub":           broker.published,
            "n_val":           self.vs.processed,
            "n_agg":           self.ag.aggregated,
            "n_alerts":        self.al.alerts,
            "n_auctions":      n_auctions_total,
            "tasks_lost":      tasks_lost_total,
            "reward_hist":     reward_hist,
            "welfare_hist":    welfare_hist,
            "latency_hist":    lh_all,
            "lat_mean":        round(float(np.mean(lh_all[-50:])),    4) if len(lh_all) >= 2 else 0.0,
            "lat_p95":         round(float(np.percentile(lh_all, 95)), 4) if len(lh_all) >= 5 else 0.0,
            "pirr":            round(pirr, 4),
            "overhead_dutch":  self.c1.overhead_dutch  + self.c2.overhead_dutch,
            "overhead_sealed": self.c1.overhead_sealed + self.c2.overhead_sealed,
            "n_elections":     len(self.c1._elections) + len(self.c2._elections),
            "recovery_times":  rt_all,
            "n_active":        sum(1 for v in self.vehs if v.active),
            "n_vehs":          len(self.vehs),
            "events":          broker.recent_events(12),
        }
