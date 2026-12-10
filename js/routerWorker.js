// Multi-Modal Routing Web Worker (Walk / Bus / MTR / Drive)
// - Road-aligned Bus polylines snapped to Hong Kong's road/corridor network
// - Supports inter-stop Bus walking transfers (WALK_XFER) rendered as dashed green walk legs
// - Full turn-by-turn navigation steps for Bus & MTR (boarding, transfers, walking transfers, alighting)
// - Transit-first recommendation rule: Walk <= 15 min -> fastest of Bus/MTR (if walkOut <= 30 min) -> Drive ONLY if no transit within 30 min walk

let graphs = null;
let loadingPromise = null;

const MTR_LINE_NAMES = {
  ISL: "Island Line 港島綫",
  TWL: "Tsuen Wan Line 荃灣綫",
  KTL: "Kwun Tong Line 觀塘綫",
  TML: "Tuen Ma Line 屯馬綫",
  EAL: "East Rail Line 東鐵綫",
  TKL: "Tseung Kwan O Line 將軍澳綫",
  TCL: "Tung Chung Line 東涌綫",
  SIL: "South Island Line 南港島綫",
  AEL: "Airport Express 機場快綫",
  DRL: "Disneyland Resort Line 迪士尼綫",
  WALK_XFER: "Station Walk Transfer 站內步行轉乘",
};

function haversineM(lon1, lat1, lon2, lat2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

class MinHeap {
  constructor() {
    this.h = [];
  }
  push(item) {
    const h = this.h;
    h.push(item);
    let i = h.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (h[p][0] <= h[i][0]) break;
      [h[p], h[i]] = [h[i], h[p]];
      i = p;
    }
  }
  pop() {
    const h = this.h;
    if (h.length === 0) return null;
    const top = h[0];
    const last = h.pop();
    if (h.length > 0) {
      h[0] = last;
      let i = 0;
      const n = h.length;
      while (true) {
        let s = i;
        const l = (i << 1) + 1;
        const r = l + 1;
        if (l < n && h[l][0] < h[s][0]) s = l;
        if (r < n && h[r][0] < h[s][0]) s = r;
        if (s === i) break;
        [h[i], h[s]] = [h[s], h[i]];
        i = s;
      }
    }
    return top;
  }
  get size() {
    return this.h.length;
  }
}

async function ensureGraphs() {
  if (graphs) return graphs;
  if (!loadingPromise) {
    loadingPromise = (async () => {
      const [wdRes, busRes, mtrRes] = await Promise.all([
        fetch("../data/routing/walk_drive_graph.json"),
        fetch("../data/routing/bus_graph.json"),
        fetch("../data/routing/mtr_graph.json"),
      ]);
      const [wdRaw, busRaw, mtrRaw] = await Promise.all([
        wdRes.json(),
        busRes.json(),
        mtrRes.json(),
      ]);

      const wdAdj = Array.from({ length: wdRaw.nodes.length }, () => []);
      for (const [u, v, dist, isDrive] of wdRaw.edges) {
        wdAdj[u].push([v, dist, isDrive]);
        wdAdj[v].push([u, dist, isDrive]);
      }

      const busAdj = Array.from({ length: busRaw.stops.length }, () => []);
      for (const [u, v, minT, route] of busRaw.edges) {
        busAdj[u].push([v, minT, route]);
      }

      const mtrAdj = Array.from({ length: mtrRaw.stations.length }, () => []);
      for (const [u, v, minT, line] of mtrRaw.edges) {
        mtrAdj[u].push([v, minT, line]);
      }

      graphs = {
        wd: { nodes: wdRaw.nodes, adj: wdAdj },
        bus: { stops: busRaw.stops, adj: busAdj },
        mtr: { stations: mtrRaw.stations, adj: mtrAdj },
      };
      return graphs;
    })();
  }
  return loadingPromise;
}

function findNearestWdNode(wd, lon, lat) {
  let bestIdx = -1;
  let bestD = Infinity;
  const nodes = wd.nodes;
  for (let i = 0; i < nodes.length; i++) {
    const dx = (nodes[i][0] - lon) * 102800;
    const dy = (nodes[i][1] - lat) * 111100;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD) {
      bestD = d2;
      bestIdx = i;
    }
  }
  return { idx: bestIdx, distM: Math.sqrt(bestD) };
}

function astarWalkDrive(wd, startLon, startLat, endLon, endLat, mode = "walk", maxExpansions = 18000) {
  const s = findNearestWdNode(wd, startLon, startLat);
  const t = findNearestWdNode(wd, endLon, endLat);
  const directM = haversineM(startLon, startLat, endLon, endLat);

  if (s.idx === -1 || t.idx === -1 || s.distM > 1800 || t.distM > 1800) {
    const detour = mode === "walk" ? 1.26 : 1.32;
    const distM = directM * detour;
    const speedMpm = mode === "walk" ? 75.0 : 466.7;
    const totalMin = distM / speedMpm + (mode === "drive" ? 2.5 : 0);
    return {
      ok: true,
      mode,
      totalMin: Number(totalMin.toFixed(1)),
      distM: Math.round(distM),
      segments: [
        {
          kind: mode,
          path: [
            [startLon, startLat],
            [endLon, endLat],
          ],
          label: mode === "walk" ? "Walking path" : "Driving route",
        },
      ],
    };
  }

  const nodes = wd.nodes;
  const adj = wd.adj;
  const goalLon = nodes[t.idx][0];
  const goalLat = nodes[t.idx][1];

  const gScore = new Float64Array(nodes.length).fill(Infinity);
  const parent = new Int32Array(nodes.length).fill(-1);
  const closed = new Uint8Array(nodes.length);

  gScore[s.idx] = 0;
  const heap = new MinHeap();
  const h0 = haversineM(nodes[s.idx][0], nodes[s.idx][1], goalLon, goalLat);
  heap.push([h0, s.idx]);

  let found = false;
  let expansions = 0;

  while (heap.size > 0 && expansions < maxExpansions) {
    const [, u] = heap.pop();
    if (closed[u]) continue;
    closed[u] = 1;
    expansions++;
    if (u === t.idx) {
      found = true;
      break;
    }
    const gu = gScore[u];
    const edges = adj[u];
    for (let i = 0; i < edges.length; i++) {
      const [v, dist, isDrive] = edges[i];
      if (closed[v]) continue;
      const weight = mode === "drive" ? (isDrive ? dist : dist * 1.15) : dist;
      const ng = gu + weight;
      if (ng < gScore[v]) {
        gScore[v] = ng;
        parent[v] = u;
        const hv = haversineM(nodes[v][0], nodes[v][1], goalLon, goalLat);
        heap.push([ng + hv * 1.05, v]);
      }
    }
  }

  if (!found) {
    const detour = mode === "walk" ? 1.28 : 1.35;
    const distM = directM * detour;
    const speedMpm = mode === "walk" ? 75.0 : 466.7;
    const totalMin = distM / speedMpm + (mode === "drive" ? 3.0 : 0);
    return {
      ok: true,
      mode,
      totalMin: Number(totalMin.toFixed(1)),
      distM: Math.round(distM),
      segments: [
        {
          kind: mode,
          path: [
            [startLon, startLat],
            [endLon, endLat],
          ],
          label: mode === "walk" ? "Walking route" : "Driving route (cross-district)",
        },
      ],
    };
  }

  const coords = [];
  let cur = t.idx;
  let trueDistM = s.distM + t.distM;
  while (cur !== -1) {
    coords.push(nodes[cur]);
    const p = parent[cur];
    if (p !== -1) {
      trueDistM += haversineM(nodes[p][0], nodes[p][1], nodes[cur][0], nodes[cur][1]);
    }
    cur = p;
  }
  coords.reverse();
  const fullPath = [[startLon, startLat], ...coords, [endLon, endLat]];

  const speedMpm = mode === "walk" ? 75.0 : 466.7;
  const totalMin = trueDistM / speedMpm + (mode === "drive" ? 2.5 : 0);

  return {
    ok: true,
    mode,
    totalMin: Number(totalMin.toFixed(1)),
    distM: Math.round(trueDistM),
    segments: [
      {
        kind: mode,
        path: fullPath,
        label: mode === "walk" ? "Walking route" : "Driving route",
      },
    ],
  };
}

// Snap consecutive bus stops along Hong Kong's road/corridor network instead of straight lines
function snapBusLegToRoads(wd, stopCoords) {
  if (stopCoords.length < 2) return stopCoords;
  const stitched = [stopCoords[0]];
  for (let i = 0; i < stopCoords.length - 1; i++) {
    const [lon1, lat1] = stopCoords[i];
    const [lon2, lat2] = stopCoords[i + 1];
    const dM = haversineM(lon1, lat1, lon2, lat2);
    if (dM < 120) {
      stitched.push(stopCoords[i + 1]);
      continue;
    }
    const seg = astarWalkDrive(wd, lon1, lat1, lon2, lat2, "drive", 3200);
    const pts = seg.segments?.[0]?.path;
    if (pts && pts.length > 2) {
      // Skip duplicate first point
      for (let k = 1; k < pts.length; k++) stitched.push(pts[k]);
    } else {
      stitched.push(stopCoords[i + 1]);
    }
  }
  return stitched;
}

function routeMtr(g, startLon, startLat, endLon, endLat, entranceId) {
  const stations = g.mtr.stations;
  const adj = g.mtr.adj;

  const nearO = [];
  const nearD = [];
  for (let i = 0; i < stations.length; i++) {
    const st = stations[i];
    const dO = haversineM(startLon, startLat, st.lon, st.lat);
    if (dO <= 2200) nearO.push({ idx: i, distM: dO });
    const dD = haversineM(endLon, endLat, st.lon, st.lat);
    if (dD <= 2200) nearD.push({ idx: i, distM: dD });
  }
  nearO.sort((a, b) => a.distM - b.distM);
  nearD.sort((a, b) => a.distM - b.distM);

  if (nearO.length === 0 || nearD.length === 0) {
    return { ok: false, mode: "mtr", reason: "No MTR station within 2.2 km" };
  }

  const srcList = nearO.slice(0, 3);
  const dstMap = new Map(nearD.slice(0, 3).map((x) => [x.idx, x]));

  let bestPlan = null;

  for (const src of srcList) {
    const dist = new Float64Array(stations.length).fill(Infinity);
    const parent = new Int32Array(stations.length).fill(-1);
    const parentLine = new Array(stations.length).fill(null);
    const parentTime = new Float64Array(stations.length);
    const heap = new MinHeap();
    dist[src.idx] = 0;
    heap.push([0, src.idx, null]);

    while (heap.size > 0) {
      const [d, u, curLine] = heap.pop();
      if (d > dist[u]) continue;
      for (const [v, minT, line] of adj[u]) {
        const transferPen = curLine && curLine !== line ? 3.5 : 0;
        const nd = d + minT + transferPen;
        if (nd < dist[v]) {
          dist[v] = nd;
          parent[v] = u;
          parentLine[v] = line;
          parentTime[v] = minT;
          heap.push([nd, v, line]);
        }
      }
    }

    for (const [dstIdx, dstInfo] of dstMap.entries()) {
      if (dstIdx === src.idx || !Number.isFinite(dist[dstIdx])) continue;
      const walkInMin = (src.distM * 1.22) / 75.0;
      const walkOutMin = (dstInfo.distM * 1.22) / 75.0;
      const waitMin = 4.0;
      const railMin = dist[dstIdx];
      const totalMin = walkInMin + waitMin + railMin + walkOutMin;

      if (!bestPlan || totalMin < bestPlan.totalMin) {
        const railEdges = [];
        let cur = dstIdx;
        while (parent[cur] !== -1) {
          railEdges.push({ from: parent[cur], to: cur, line: parentLine[cur], minT: parentTime[cur] });
          cur = parent[cur];
        }
        railEdges.reverse();

        bestPlan = {
          srcIdx: src.idx,
          dstIdx,
          railEdges,
          waitMin,
          railMin,
          totalMin,
        };
      }
    }
  }

  if (!bestPlan || bestPlan.railEdges.length === 0) {
    return { ok: false, mode: "mtr", reason: "Same or unreachable MTR station" };
  }

  const stO = stations[bestPlan.srcIdx];
  const stD = stations[bestPlan.dstIdx];

  const walkIn = astarWalkDrive(g.wd, startLon, startLat, stO.lon, stO.lat, "walk", 6000);
  const walkOut = astarWalkDrive(g.wd, stD.lon, stD.lat, endLon, endLat, "walk", 6000);
  const totalMin = Number((walkIn.totalMin + bestPlan.waitMin + bestPlan.railMin + walkOut.totalMin).toFixed(1));

  // Group rail edges into line legs (handles interchanges & Central<->HK walk link cleanly)
  const legs = [];
  for (const e of bestPlan.railEdges) {
    const last = legs[legs.length - 1];
    if (last && last.line === e.line) {
      last.nodes.push(e.to);
      last.minT += e.minT;
    } else {
      legs.push({ line: e.line, nodes: [e.from, e.to], minT: e.minT });
    }
  }

  const segments = [
    { kind: "walk_leg", path: walkIn.segments[0].path, label: `Walk to ${stO.en} MTR (${walkIn.totalMin} min)` },
  ];
  const steps = [
    {
      type: "walk",
      title: `Walk to ${stO.en} (${stO.cn}) MTR`,
      detail: `${Math.round(walkIn.totalMin)} min · ${walkIn.distM} m`,
    },
  ];

  const allStopIndices = [bestPlan.srcIdx];
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i];
    const fromSt = stations[leg.nodes[0]];
    const toSt = stations[leg.nodes[leg.nodes.length - 1]];
    for (let k = 1; k < leg.nodes.length; k++) allStopIndices.push(leg.nodes[k]);

    if (leg.line === "WALK_XFER") {
      segments.push({
        kind: "walk_leg",
        path: [
          [fromSt.lon, fromSt.lat],
          [toSt.lon, toSt.lat],
        ],
        label: `Walk interchange: ${fromSt.en} → ${toSt.en} (${Math.round(leg.minT)} min)`,
      });
      steps.push({
        type: "walk_xfer",
        title: `Walk transfer: ${fromSt.en} → ${toSt.en}`,
        detail: `Station pedestrian link · ~${Math.round(leg.minT)} min`,
      });
    } else {
      if (i > 0 && legs[i - 1].line !== "WALK_XFER") {
        steps.push({
          type: "transfer",
          title: `Interchange at ${fromSt.en} (${fromSt.cn})`,
          detail: `Transfer to ${MTR_LINE_NAMES[leg.line] || leg.line}`,
        });
      }
      segments.push({
        kind: "mtr",
        path: leg.nodes.map((idx) => [stations[idx].lon, stations[idx].lat]),
        label: `MTR ${MTR_LINE_NAMES[leg.line] || leg.line}: ${fromSt.en} → ${toSt.en}`,
      });
      const nStops = leg.nodes.length - 1;
      steps.push({
        type: "mtr",
        badge: MTR_LINE_NAMES[leg.line] || leg.line,
        title: `${fromSt.en} (${fromSt.cn}) → ${toSt.en} (${toSt.cn})`,
        detail: `${nStops} stop${nStops > 1 ? "s" : ""} · ~${Math.round(leg.minT + (i === 0 ? bestPlan.waitMin : 0))} min`,
      });
    }
  }

  segments.push({
    kind: "walk_leg",
    path: walkOut.segments[0].path,
    label: `Walk from ${stD.en} MTR to park entrance (${walkOut.totalMin} min)`,
  });
  steps.push({
    type: "walk",
    title: `Alight at ${stD.en} (${stD.cn}) & walk to park`,
    detail: `${Math.round(walkOut.totalMin)} min · ${walkOut.distM} m → Entrance ${entranceId}`,
  });

  const stops = allStopIndices.map((idx, pos) => ({
    name: `${stations[idx].en} (${stations[idx].cn})`,
    lon: stations[idx].lon,
    lat: stations[idx].lat,
    kind: "mtr",
    role:
      pos === 0
        ? "Boarding MTR Station"
        : pos === allStopIndices.length - 1
        ? "Alighting MTR Station"
        : "Intermediate MTR Station",
  }));

  return {
    ok: true,
    mode: "mtr",
    totalMin,
    walkOutMin: walkOut.totalMin,
    stops,
    steps,
    segments,
  };
}

function routeBus(g, startLon, startLat, endLon, endLat, entranceId) {
  const stops = g.bus.stops;
  const adj = g.bus.adj;

  const nearO = [];
  const nearD = [];
  for (let i = 0; i < stops.length; i++) {
    const [, lon, lat] = stops[i];
    const dO = haversineM(startLon, startLat, lon, lat);
    if (dO <= 750) nearO.push({ idx: i, distM: dO });
    const dD = haversineM(endLon, endLat, lon, lat);
    if (dD <= 750) nearD.push({ idx: i, distM: dD });
  }
  nearO.sort((a, b) => a.distM - b.distM);
  nearD.sort((a, b) => a.distM - b.distM);

  if (nearO.length === 0 || nearD.length === 0) {
    return { ok: false, mode: "bus", reason: "No bus stop within 750 m" };
  }

  const srcList = nearO.slice(0, 8);
  const dstMap = new Map(nearD.slice(0, 8).map((x) => [x.idx, x]));

  const dist = new Float64Array(stops.length).fill(Infinity);
  const parent = new Int32Array(stops.length).fill(-1);
  const parentRoute = new Array(stops.length).fill(null);
  const parentTime = new Float64Array(stops.length);
  const originOf = new Int32Array(stops.length).fill(-1);
  const heap = new MinHeap();

  for (const s of srcList) {
    const walkInMin = (s.distM * 1.2) / 75.0;
    dist[s.idx] = walkInMin;
    originOf[s.idx] = s.idx;
    heap.push([walkInMin, s.idx, null]);
  }

  let bestDst = -1;
  let bestScore = Infinity;
  let expansions = 0;

  while (heap.size > 0 && expansions < 42000) {
    const [d, u, curRoute] = heap.pop();
    if (d > dist[u]) continue;
    expansions++;

    if (dstMap.has(u) && originOf[u] !== u) {
      const walkOutMin = (dstMap.get(u).distM * 1.2) / 75.0;
      const tot = d + 5.0 + walkOutMin;
      if (tot < bestScore) {
        bestScore = tot;
        bestDst = u;
      }
      if (d > bestScore) break;
    }

    const edges = adj[u];
    for (let i = 0; i < edges.length; i++) {
      const [v, minT, route] = edges[i];
      // Prevent back-to-back walking transfers
      if (route === "WALK_XFER" && curRoute === "WALK_XFER") continue;
      let pen = 0;
      if (route === "WALK_XFER") {
        // Walking transfer between nearby stops incurs a 4.5 min wait for the next bus
        pen = 4.5;
      } else if (curRoute && curRoute !== "WALK_XFER" && curRoute !== route) {
        // Same-stop bus transfer incurs a 5.5 min wait penalty
        pen = 5.5;
      }
      const nd = d + minT + pen;
      if (nd < dist[v]) {
        dist[v] = nd;
        parent[v] = u;
        parentRoute[v] = route;
        parentTime[v] = minT;
        originOf[v] = originOf[u];
        heap.push([nd, v, route]);
      }
    }
  }

  if (bestDst === -1) {
    return { ok: false, mode: "bus", reason: "No bus connection found" };
  }

  // Reconstruct edges and trim any leading/trailing WALK_XFER edges
  const rawEdges = [];
  let cur = bestDst;
  while (parent[cur] !== -1) {
    rawEdges.push({ from: parent[cur], to: cur, route: parentRoute[cur], minT: parentTime[cur] });
    cur = parent[cur];
  }
  rawEdges.reverse();
  while (rawEdges.length > 0 && rawEdges[0].route === "WALK_XFER") rawEdges.shift();
  while (rawEdges.length > 0 && rawEdges[rawEdges.length - 1].route === "WALK_XFER") rawEdges.pop();

  if (rawEdges.length === 0) {
    return { ok: false, mode: "bus", reason: "Walkable directly without bus" };
  }

  const firstStopIdx = rawEdges[0].from;
  const lastStopIdx = rawEdges[rawEdges.length - 1].to;
  const stO = stops[firstStopIdx];
  const stD = stops[lastStopIdx];

  const walkIn = astarWalkDrive(g.wd, startLon, startLat, stO[1], stO[2], "walk", 6000);
  const walkOut = astarWalkDrive(g.wd, stD[1], stD[2], endLon, endLat, "walk", 6000);

  // Group into consecutive bus legs & inter-stop walking transfer legs
  const legs = [];
  for (const e of rawEdges) {
    const last = legs[legs.length - 1];
    if (last && last.route === e.route) {
      last.nodes.push(e.to);
      last.minT += e.minT;
    } else {
      legs.push({ route: e.route, nodes: [e.from, e.to], minT: e.minT });
    }
  }

  const segments = [
    { kind: "walk_leg", path: walkIn.segments[0].path, label: `Walk to ${stO[0]} (${walkIn.totalMin} min)` },
  ];
  const steps = [
    {
      type: "walk",
      title: `Walk to ${stO[0]}`,
      detail: `${Math.round(walkIn.totalMin)} min · ${walkIn.distM} m`,
    },
  ];

  const allStopIndices = [firstStopIdx];
  let rideAndTransferMin = 5.0; // Initial boarding wait

  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i];
    const sFrom = stops[leg.nodes[0]];
    const sTo = stops[leg.nodes[leg.nodes.length - 1]];
    for (let k = 1; k < leg.nodes.length; k++) allStopIndices.push(leg.nodes[k]);

    if (leg.route === "WALK_XFER") {
      const wLeg = astarWalkDrive(g.wd, sFrom[1], sFrom[2], sTo[1], sTo[2], "walk", 4000);
      rideAndTransferMin += wLeg.totalMin + 4.5;
      const nextRoute = legs[i + 1]?.route || "next bus";
      segments.push({
        kind: "walk_leg",
        path: wLeg.segments[0].path,
        label: `Walk transfer: ${sFrom[0]} → ${sTo[0]} (${wLeg.totalMin} min)`,
      });
      steps.push({
        type: "walk_xfer",
        title: `Walk transfer to ${sTo[0]}`,
        detail: `${Math.round(wLeg.totalMin)} min (${wLeg.distM} m) → transfer to ${nextRoute}`,
      });
    } else {
      if (i > 0 && legs[i - 1].route !== "WALK_XFER") {
        rideAndTransferMin += 5.0;
        steps.push({
          type: "transfer",
          title: `Transfer at ${sFrom[0]}`,
          detail: `Change to ${leg.route} (~5 min wait)`,
        });
      }
      rideAndTransferMin += leg.minT;
      const rawCoords = leg.nodes.map((idx) => [stops[idx][1], stops[idx][2]]);
      const roadCoords = snapBusLegToRoads(g.wd, rawCoords);
      segments.push({
        kind: "bus",
        path: roadCoords,
        label: `${leg.route}: ${sFrom[0]} → ${sTo[0]}`,
      });
      const nBusStops = leg.nodes.length - 1;
      steps.push({
        type: "bus",
        badge: leg.route,
        title: `${sFrom[0]} → ${sTo[0]}`,
        detail: `${nBusStops} stop${nBusStops > 1 ? "s" : ""} · ~${Math.round(leg.minT)} min`,
      });
    }
  }

  segments.push({
    kind: "walk_leg",
    path: walkOut.segments[0].path,
    label: `Walk from ${stD[0]} to park entrance (${walkOut.totalMin} min)`,
  });
  steps.push({
    type: "walk",
    title: `Alight at ${stD[0]} & walk to park`,
    detail: `${Math.round(walkOut.totalMin)} min · ${walkOut.distM} m → Entrance ${entranceId}`,
  });

  const totalMin = Number((walkIn.totalMin + rideAndTransferMin + walkOut.totalMin).toFixed(1));
  const stopObjs = allStopIndices.map((idx, pos) => ({
    name: stops[idx][0],
    lon: stops[idx][1],
    lat: stops[idx][2],
    kind: "bus",
    role:
      pos === 0
        ? "Boarding Bus Stop"
        : pos === allStopIndices.length - 1
        ? "Alighting Bus Stop"
        : "En-route / Transfer Bus Stop",
  }));

  return {
    ok: true,
    mode: "bus",
    totalMin,
    walkOutMin: walkOut.totalMin,
    stops: stopObjs,
    steps,
    segments,
  };
}

self.onmessage = async (ev) => {
  const { id, origin, park } = ev.data;
  try {
    const g = await ensureGraphs();

    let entrance = { id: `${park.park_id}_C`, lon: park.lon, lat: park.lat };
    if (park.entrances && park.entrances.length > 0) {
      let bestD = Infinity;
      for (const e of park.entrances) {
        const d = haversineM(origin.lon, origin.lat, e.lon, e.lat);
        if (d < bestD) {
          bestD = d;
          entrance = e;
        }
      }
    }

    const walk = astarWalkDrive(g.wd, origin.lon, origin.lat, entrance.lon, entrance.lat, "walk");
    walk.steps = [
      {
        type: "walk",
        title: `Walk directly to ${park.name_en}`,
        detail: `${(walk.distM / 1000).toFixed(2)} km · ~${Math.round(walk.totalMin)} min → Entrance ${entrance.id}`,
      },
    ];

    const drive = astarWalkDrive(g.wd, origin.lon, origin.lat, entrance.lon, entrance.lat, "drive");
    drive.steps = [
      {
        type: "drive",
        title: `Drive to ${park.name_en}`,
        detail: `${(drive.distM / 1000).toFixed(2)} km · ~${Math.round(drive.totalMin)} min (incl. parking) → Entrance ${entrance.id}`,
      },
    ];

    const mtr = routeMtr(g, origin.lon, origin.lat, entrance.lon, entrance.lat, entrance.id);
    const bus = routeBus(g, origin.lon, origin.lat, entrance.lon, entrance.lat, entrance.id);

    const modes = { walk, bus, mtr, drive };

    // Recommendation rule (Transit-First):
    // 1. Walk <= 15 min -> Walk
    // 2. Else if Bus or MTR reaches within 30 min walk of park -> fastest of Walk / Bus / MTR (NEVER Drive)
    // 3. Drive ONLY if no Bus or MTR reaches within 30 min walk of park!
    let recommendedMode = "walk";
    let recommendReason = "Recommended · Walkable within 15 min";

    if (walk.ok && walk.totalMin <= 15.0) {
      recommendedMode = "walk";
      recommendReason = "Recommended · Walkable within 15 min";
    } else {
      const transitValid = [];
      if (bus.ok && (bus.walkOutMin ?? 99) <= 30.0) transitValid.push("bus");
      if (mtr.ok && (mtr.walkOutMin ?? 99) <= 30.0) transitValid.push("mtr");

      if (transitValid.length > 0) {
        const candidates = [...transitValid];
        if (walk.ok) candidates.push("walk");
        let bestT = Infinity;
        for (const k of candidates) {
          if (modes[k].totalMin < bestT) {
            bestT = modes[k].totalMin;
            recommendedMode = k;
          }
        }
        recommendReason =
          recommendedMode === "walk"
            ? "Recommended · Fastest on Foot"
            : `Recommended · Fastest Public Transit (${recommendedMode.toUpperCase()})`;
      } else {
        recommendedMode = "drive";
        recommendReason = "Recommended · Drive (No transit within 30 min walk)";
      }
    }

    self.postMessage({
      id,
      ok: true,
      entrance,
      recommendedMode,
      recommendReason,
      modes,
    });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err) });
  }
};
