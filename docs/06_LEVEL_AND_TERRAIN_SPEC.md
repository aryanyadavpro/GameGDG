# 06. Level and Terrain Spec

## 1. Principles
Levels are **JSON** assembled from boxes and prefab rooms, rendered with instancing. Units in meters, Y up, grid snap 0.5 m. Greybox first: no level gets art until it is fun and finishable in greybox.

## 2. Level JSON schema (v1)
```json
{
  "schema": 1,
  "id": "L1_arcology",
  "name": "NEON ARCOLOGY // 01",
  "seed": 1337,
  "par": 90,
  "voidY": -40,
  "theme": { "fog": "#05070D", "fogDensity": 0.015, "accent": "#00F0FF", "skybox": "city_night" },
  "sectors": [
    { "id": 0, "spawn": { "pos": [0,1,0], "yaw": 0 }, "checkpoint": { "pos": [0,1,60], "size": [6,6,1] } }
  ],
  "colliders": [
    { "id": "b1", "type": "box", "pos": [0,-0.5,10], "size": [8,1,30], "surface": "floor", "tags": [] },
    { "id": "w1", "type": "box", "pos": [5,4,40], "size": [1,8,20], "surface": "wallrun" },
    { "id": "r1", "type": "wedge", "pos": [0,0,0], "size": [4,2,6], "dir": "+z" }
  ],
  "objects": [
    { "id": "a1", "type": "grappleAnchor", "pos": [0,12,50] },
    { "id": "p1", "type": "ghostPad", "pos": [3,0.1,20], "group": "A" },
    { "id": "d1", "type": "ghostDoor", "pos": [0,2,30], "size": [4,4,0.5], "group": "A", "mode": "any" },
    { "id": "h1", "type": "laserGrid", "pos": [0,1.5,35], "size": [6,3,0.1], "pattern": { "period": 120, "onTicks": 60, "offset": 0 } },
    { "id": "m1", "type": "movingPlatform", "pos": [0,3,45], "size": [4,0.5,4], "path": [[0,3,45],[0,3,60]], "speed": 3 }
  ],
  "enemies": [
    { "id": "e1", "type": "drone", "pos": [0,4,55], "sector": 2, "fireOffset": 0 }
  ],
  "goal": { "pos": [0,2,200], "radius": 2 }
}
```
Required: schema, id, seed, sectors (>=1), colliders, goal. IDs unique. Max counts: colliders 2000, objects 500, enemies 60.

## 3. Terrain object schemas
| type | Required fields | Collision | Behaviour | Kills | Ghost | Visual |
|------|----------------|-----------|-----------|-------|-------|--------|
| floor (collider surface) | pos,size | AABB solid | walkable | no | yes | steel, cyan edge lines |
| wallrun (surface) | pos,size | AABB solid | runnable | no | yes | cyan chevron stripes, animated UV |
| wall (surface=wall) | pos,size | AABB solid | not runnable | no | yes | plain panel, grey X |
| grappleAnchor | pos | none (sphere r=0.6 pick) | attach target | no | yes | yellow ring, pulse |
| zipline | a,b | none | auto-slide at zipSpeed | no | yes | yellow cable |
| jumpPad | pos,size | trigger | vel.y = jumpPadSpeed | no | yes | cyan arrow grate |
| windTunnel | pos,size | trigger | +y accel windAccel | no | yes | cyan streak volume |
| movingPlatform | pos,size,path,speed | kinematic AABB | carries rider | no | yes | hazard-edge steel |
| crumbling | pos,size | AABB solid | falls 36 ticks after touch, respawns on sector reset | no | yes | cracked, orange-magenta glow |
| glass | pos,size | AABB solid | breaks on dash/slash | no | yes | pale cyan pane |
| laserGrid | pos,size,pattern? | trigger lines | kill | yes | no | magenta beams |
| electricFloor | pos,size | trigger | kill | yes | no | magenta arcs |
| crusher | pos,size,pattern | kinematic AABB, trigger | kill when closing | yes | no | warning-striped block |
| killVoid | y | plane | kill | yes | no | black + magenta rim |
| ghostPad | pos,group | trigger r=1.2 | hold state | no | yes | cyan ring plate |
| ghostDoor | pos,size,group,mode(any/all) | AABB solid when closed | open while pads held | no | yes | cyan energy barrier |
| timeField | pos,size | trigger | 0.5x entity tick | no | yes | violet-cyan bubble |
| checkpoint | pos,size | trigger | sets spawn for sector | no | no | yellow arch + beam |
| goal | pos,radius | trigger | ends level | no | no | cyan-white ring, yellow glow |

## 4. Enemy placement rules
- Enemy must have clear LOS to a place the player can be, but a safe approach exists (cover or a dash route).
- No enemy fires within 8 m of a sector spawn or checkpoint on respawn (activate after 1.0 s = 60 ticks).
- Max 4 enemies simultaneously in LOS of one spot; Sniper max 1 per sector.
- Telegraph never shorter than 0.4 s.
- Enemy fields: type, pos, sector, `fireOffset` (ticks), optional `waypoints`.

## 5. Checkpoint and sector rules
Each sector has one spawn and one checkpoint gate (last sector's gate is the goal). Reaching a gate: save sector clock, set respawn, bank the **sector ghost**, reset world dynamic state for the next sector. Death respawns at the current sector spawn. Split times are per-sector.

## 6. Prefab room library (for greybox and AI)
Connectors: `in`/`out` markers (pos, normal, width, height) on a 0.5 m grid. All rooms are boxes plus objects, defined in `src/levels/prefabs/*.json`.
| ID | Name | Size (W x H x L) | Connectors | Teaches |
|----|------|------------------|-----------|---------|
| R01 | Straight Run | 8 x 6 x 24 | in S, out N | run |
| R02 | Gap Jump | 8 x 8 x 20 | S>N | jump, coyote |
| R03 | Slide Tunnel | 6 x 3 x 16 | S>N | slide |
| R04 | Wall-Run Corridor | 10 x 10 x 28 | S>N | wall-run |
| R05 | Zigzag Wall-Jump | 10 x 14 x 24 | S>N | wall-jump |
| R06 | Dash Chasm | 8 x 10 x 24 | S>N | dash 8 m |
| R07 | Grapple Void | 12 x 20 x 32 | S>N | grapple |
| R08 | Drone Arena | 16 x 10 x 20 | S>N | deflect |
| R09 | Laser Hall (timed) | 8 x 6 x 24 | S>N | timing |
| R10 | Ghost Pad Room | 14 x 8 x 20 | S>N | ghost cooperation |
| R11 | Wind Shaft | 6 x 24 x 6 | S>top | updraft climb |
| R12 | Crusher Corridor | 6 x 5 x 22 | S>N | timing |
| R13 | Sniper Roof | 18 x 8 x 26 | S>N | LOS |
| R14 | Zip-Line Span | 8 x 16 x 40 | S>N | zipline |
| R15 | Boss Arena | 30 x 14 x 30 | S>goal | boss |
| R16 | Checkpoint Atrium | 8 x 6 x 8 | S>N | rest |

## 7. Greybox-first workflow
1. Write level JSON with only boxes, markers and objects (grey material, bright outlines).
2. Playtest 10 runs; measure clear time vs `par`.
3. Tune widths/gaps to make the intended route use 70% of max speed, not 100%.
4. Add enemies, then hazards, then ghost puzzles.
5. Only then dress with neon materials and lights.

## 8. Validation checklist (also automated in `validator.ts`)
- [ ] Schema valid, IDs unique, counts under limits.
- [ ] Every sector has spawn + checkpoint; goal exists.
- [ ] **Reachability:** a movement-graph search from spawn reaches the checkpoint (doc 07 solver) with default Config.
- [ ] No softlock: no pit where all exits require an unavailable charge; every enclosed area has an exit; ghost doors can be opened by the player alone or by a feasible ghost run.
- [ ] Kill-fairness: no hazard within 3 m of spawn; hazards visible 1.2 s travel before; timed hazards on-time at least 0.5 s windows.
- [ ] Void check: all gaps > 8 m (dash limit) have anchors or alternative routes.
- [ ] Performance: collider count, draw-call estimate under budget.
- [ ] Par time recorded by a human clear x 1.15.

## 9. Level blueprints
**L1 NEON ARCOLOGY 01** (par 90): S0: R16, R01, R02, R03, R16 > S1: R01, R04, R05, R06, R16 > S2: R07, R08, goal. Hazards: voids only; one Drone.
**L2 DATA SPINE 02** (par 150): S0: R04, R12-lite (crumbling), R16 > S1: R10 (pad A + door), R04, R16 > S2: R09, R13, R14, goal.
**L3 CORE BREACH 03** (par 200): S0: R11 x2 with Blades, R16 > S1: R10 (two pads), R12, R16 > S2: R15 boss, goal.
