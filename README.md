# AetherGrid v2 — Prototype Architecture Logicielle

**Module : Architectures Logicielles — ESI 2SIL**
**Auteur / Chercheur & Implémenteur : Namoune Saad Seif el islam**

> Conception et implémentation originale d'une architecture logicielle distribuée
> pour le Nowcasting météorologique sur véhicules connectés (V2X), intégrant
> l'enchère hollandaise + Q-learning comme mécanisme d'allocation de tâches.

---

## Lancement (une commande)

```bash
cd prototype_v2/
python run.py
```

Le navigateur s'ouvre automatiquement sur `http://localhost:8000`.

---

## Structure du projet

```
prototype_v2/
|-- run.py                          # Lanceur (installe deps + demarre serveur)
|-- backend/
|   |-- main.py                     # FastAPI + WebSocket temps reel
|   |-- requirements.txt
|   `-- simulation/
|       |-- broker.py               # MQTT Broker (Pub/Sub - Mosquitto simule)
|       |-- rl_agent.py             # Agent Q-learning (Dutch auction)
|       |-- vehicle.py              # VehicleState + VehicleNode (OBU Edge)
|       |-- pipeline.py             # Validation / Aggregation / Alert
|       |-- coordinator.py          # CoordinatorNode (Raft + Dutch auction)
|       |-- metrics.py              # MetricsCollector (couche API)
|       `-- engine.py               # SimulationEngine (5 scenarios)
`-- frontend/
    |-- index.html                  # Dashboard interactif
    |-- css/style.css               # Theme sombre
    `-- js/
        |-- app.js                  # WebSocket + rendu global
        |-- hexgrid.js              # Grille H3 hexagonale (D3.js)
        |-- radar.js                # Radar QA avant/apres (D3.js)
        |-- charts.js               # Graphiques Chart.js
        `-- coordinator.js          # Panneau Raft
```

---

## 5 Scenarios interactifs

| Bouton | Scenario | Attribut valide | Impact QA |
|--------|----------|-----------------|-----------|
| **S1** | Fonctionnement normal | Baseline | Radar de reference |
| **S2** | Panne C1 + Drone de secours C3 + Failover Raft | SC-1 Disponibilite | Dispo maintenue a 0.94 |
| **S3** | Scalabilite Edge vs Centralise | SC-2 + Scalabilite | Perf 0.82->0.93 |
| **S4** | Variation heartbeat (ATAM tradeoff) | Dispo vs Perf | Courbes opposees |
| **S5** | Bilan ATAM optimise | Tous | Radar final ameliore |

---

## Architecture implementee

```
[Vehicle Layer]  V0..Vn  (threads OBU Edge, ancres dans cellules H3)
      | MQTT publish weather/raw
[Messaging Layer]  MQTTBroker  (Pub/Sub, Mosquitto simule, Event Sourcing)
      |
[Processing Layer]  ValidationService -> AggregationService -> AlertService
      |                           (Pipe-and-Filter)
[Coordination Layer]  C1 (leader, cols 0-3) + C2 (follower, cols 4-7)
      |               + C3 (drone de secours, standby centre)
      |               Raft-like heartbeat + election
      |               Enchere hollandaise + Q-learning par cellule H3
[API Layer]  MetricsCollector -> FastAPI WebSocket -> Dashboard
[Dashboard]  HTML5 + D3.js v7 + Chart.js v4 (temps reel, 9 fps)
```

---

## Technologies

| Composant | Technologie |
|-----------|-------------|
| Backend | Python 3.10+ + FastAPI + WebSocket |
| Simulation | Threading + Numpy |
| Frontend | HTML5 + D3.js v7 + Chart.js v4 |
| Grille spatiale | D3 SVG (H3-like, 8x8) |
| Communication | WebSocket (~9 frames/s) |

---

## Bibliographie

- S. Demil, M. R. Abdmeziem, Y. Challal, *"AetherGrid: A Distributed Nowcasting Platform for Connected Vehicles"*, ESI Algiers / UDST Doha.
  - Soumeya Demil — hs_demil@esi.dz — ESI, Algiers, Algeria
  - Mohammed Riyadh Abdmeziem — m_abdmeziem@esi.dz — ESI, Algiers, Algeria
  - Yacine Challal (Senior Member, IEEE) — yacine.challal@udst.edu.qa — UDST, Doha, Qatar
