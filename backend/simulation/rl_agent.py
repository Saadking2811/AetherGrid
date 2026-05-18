# -*- coding: utf-8 -*-
"""
RLAgent - Q-learning pour l'enchere hollandaise.
Rapport section 4.3 (Theoreme 1) : convergence vers l'equilibre de Nash.
"""
import numpy as np

PRICE_MAX = 50
N_STATES  = 9
N_ACTIONS = PRICE_MAX + 1

_rng = np.random.default_rng(42)


class RLAgent:
    def __init__(self):
        self.Q            = np.zeros((N_STATES, N_ACTIONS))
        self.alpha        = 0.50
        self.gamma        = 0.90
        self.epsilon      = 1.0
        self.epsilon_decay = 0.997
        self.epsilon_min  = 0.05

    @staticmethod
    def encode_state(demand: int, resources: int) -> int:
        d = 0 if demand   <= 2 else (1 if demand   <= 4 else 2)
        r = 0 if resources <= 2 else (1 if resources <= 4 else 2)
        return d * 3 + r

    def choose(self, state: int) -> int:
        if _rng.random() < self.epsilon:
            return int(_rng.integers(0, N_ACTIONS))
        return int(np.argmax(self.Q[state]))

    def update(self, state: int, action: int, reward: float):
        self.Q[state, action] += self.alpha * (
            reward + self.gamma * np.max(self.Q[state]) - self.Q[state, action]
        )
        self.epsilon = max(self.epsilon_min, self.epsilon * self.epsilon_decay)
