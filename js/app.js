import {
  HK_FULL_EXTENT,
  AGOL_LAYER_URLS,
  SCENARIOS,
  SCENARIO_COLOR_MAP,
  RESIDENT_PREFERENCES,
  TRAVEL_MODES,
  PLANNER_INDICATOR_GROUPS,
} from "./config.js";
import { getInlineSvg, getMapMarkerDataUri } from "./icons.js";
import { recommendParks } from "./recommender.js";

// ============================================================================
// Global State
// ============================================================================
const state = {
  mode: "resident", // "resident" | "planner"
  parks: [],
  parksById: new Map(),
  buildingsIndex: [],
  selectedOrigin: null, // { bid, en, cn, lon, lat, pop, p65, pu15 }
  selectedPark: null,   // park object from parks_112_master.json
  selectedPrefs: new Set(),
  lastRouteResult: null,
  activeRouteMode: null,
  activeIndicatorId: null,
  rasterZoom: 1,
};

// ArcGIS References
let mainView = null;
let imageryView = null;
let mainParksLayer = null;
let mainBuildingsLayer = null;
let mainEntrancesLayer = null;
let allMainFacilityLayers = [];
let routeGraphicsLayer = null;
let highlightGraphicsLayer = null;
let imageryHighlightLayer = null;
let arcgisModules = {};

// Routing Web Worker
const routerWorker = new Worker("js/routerWorker.js?v=20261210_nav2");
let routeReqSeq = 0;
const pendingRouteResolvers = new Map();

routerWorker.onmessage = (ev) => {
  const data = ev.data;
  const resolver = pendingRouteResolvers.get(data.id);
  if (resolver) {
    pendingRouteResolvers.delete(data.id);
    resolver(data);
  }
};

function requestRoute(origin, park) {
  return new Promise((resolve) => {
    const id = ++routeReqSeq;
    pendingRouteResolvers.set(id, resolve);
    routerWorker.postMessage({ id, origin, park });
  });
}

// ============================================================================
// UI Helpers
// ============================================================================
function showToast(msg, duration = 2600) {
  const el = document.getElementById("mapToast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.remove("show"), duration);
}

function escapeHtml(s) {
  return String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function openLightbox(src, title) {
  document.getElementById("lightboxImg").src = src;
  document.getElementById("lightboxTitle").textContent = title;
  document.getElementById("lightboxModal").classList.add("open");
}

function closeLightbox() {
  document.getElementById("lightboxModal").classList.remove("open");
}

// ============================================================================
// Popup Templates (Exact Field Order per Plan)
// ============================================================================
function getParkPopupTemplate(mode) {
  const fieldInfos = [
    { fieldName: "park_id", label: "Park ID" },
    { fieldName: "name_en", label: "Park Name_en" },
    { fieldName: "name_cn", label: "Park Name_cn" },
    { fieldName: "scenario", label: "Park Scenario" },
    { fieldName: "e_score", label: "Ecological Score (E)", format: { places: 2 } },
    { fieldName: "s_score", label: "Social Score (S)", format: { places: 2 } },
  ];
  if (mode === "planner") {
    fieldInfos.push({ fieldName: "strategy_en", label: "Strengths / Renewal Strategy" });
  }
  return {
    title: "{name_en} ({name_cn})",
    content: [{ type: "fields", fieldInfos }],
  };
}

const BUILDING_POPUP_TEMPLATE = {
  title: "{estate_name_en} ({estate_name_cn})",
  content: [
    {
      type: "fields",
      fieldInfos: [
        { fieldName: "building_id", label: "Building ID" },
        { fieldName: "estate_name_en", label: "住区名称_en" },
        { fieldName: "estate_name_cn", label: "住区名称_cn" },
        { fieldName: "pop_total", label: "Total Population", format: { digitSeparator: true, places: 0 } },
        { fieldName: "pop_65p", label: "Older Adults (65+)", format: { digitSeparator: true, places: 0 } },
        { fieldName: "pop_u15", label: "Children (Under 15)", format: { digitSeparator: true, places: 0 } },
      ],
    },
  ],
};

// ============================================================================
// Renderers for 16 Scenarios & Split Facilities
// ============================================================================
function buildParkFillRenderer() {
  return {
    type: "unique-value",
    field: "scenario_code",
    defaultSymbol: {
      type: "simple-fill",
      color: [52, 211, 153, 0.55],
      outline: { color: [255, 255, 255, 0.7], width: 1 },
    },
    uniqueValueInfos: SCENARIOS.map((sc) => ({
      value: sc.code,
      label: sc.label,
      symbol: {
        type: "simple-fill",
        color: hexToRgbaArray(sc.color, 0.72),
        outline: { color: hexToRgbaArray(sc.color, 1.0), width: 1.5 },
      },
    })),
  };
}

function buildParkOutlineRenderer() {
  return {
    type: "unique-value",
    field: "scenario_code",
    defaultSymbol: {
      type: "simple-fill",
      color: [0, 0, 0, 0],
      outline: { color: [52, 211, 153, 1], width: 2.5 },
    },
    uniqueValueInfos: SCENARIOS.map((sc) => ({
      value: sc.code,
      label: sc.label,
      symbol: {
        type: "simple-fill",
        color: [0, 0, 0, 0],
        outline: { color: hexToRgbaArray(sc.color, 1.0), width: 2.6 },
      },
    })),
  };
}

function hexToRgbaArray(hex, alpha = 1) {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [r, g, b, alpha];
}

function makeFacilityRenderer(iconKey, accentHex, sizePx = 18) {
  return {
    type: "simple",
    symbol: {
      type: "picture-marker",
      url: getMapMarkerDataUri(iconKey, accentHex),
      width: `${sizePx}px`,
      height: `${sizePx}px`,
    },
  };
}

// ============================================================================
// Initialize ArcGIS Maps (Main Dark Map + Resident Bottom-Right Imagery Map)
// ============================================================================
function initArcGISMaps() {
  return new Promise((resolve) => {
    window.require(
      [
        "esri/Map",
        "esri/views/MapView",
        "esri/layers/GeoJSONLayer",
        "esri/layers/FeatureLayer",
        "esri/layers/GraphicsLayer",
        "esri/Graphic",
        "esri/geometry/Point",
        "esri/geometry/Polyline",
        "esri/geometry/Extent",
        "esri/widgets/Legend",
        "esri/widgets/LayerList",
        "esri/widgets/Expand",
        "esri/widgets/ScaleBar",
      ],
      (
        Map,
        MapView,
        GeoJSONLayer,
        FeatureLayer,
        GraphicsLayer,
        Graphic,
        Point,
        Polyline,
        Extent,
        Legend,
        LayerList,
        Expand,
        ScaleBar
      ) => {
        arcgisModules = { Graphic, Point, Polyline, Extent };

        const makeLayer = (agolUrl, localUrl, opts) => {
          if (agolUrl) {
            return new FeatureLayer({ url: agolUrl, ...opts });
          }
          return new GeoJSONLayer({ url: localUrl, ...opts });
        };

        // ---- 1. Park Polygons (16 Scenarios, Glowing Fill for Main Map) ----
        mainParksLayer = makeLayer(AGOL_LAYER_URLS.parks, "data/parks_polygons.geojson", {
          title: "Study Parks (16 Scenarios)",
          renderer: buildParkFillRenderer(),
          effect: "bloom(1.1, 0.5px, 0.12)",
          popupTemplate: getParkPopupTemplate("resident"),
          outFields: ["*"],
        });

        // ---- 2. Park Entrances (Scale-dependent, Identical Popup to Parks) ----
        mainEntrancesLayer = makeLayer(AGOL_LAYER_URLS.entrances, "data/park_entrances.geojson", {
          title: "Park Entrances",
          minScale: 36000,
          renderer: makeFacilityRenderer("entrance", "#34D399", 16),
          popupTemplate: getParkPopupTemplate("resident"),
          outFields: ["*"],
        });

        // ---- 3. Building Footprints (Real Polygon Layer — AGOL if configured, else local WGS84 GeoJSON) ----
        const buildingPolygonRenderer = {
          type: "simple",
          symbol: {
            type: "simple-fill",
            color: [148, 163, 184, 0.32],
            outline: { color: [203, 213, 225, 0.7], width: 0.75 },
          },
        };
        mainBuildingsLayer = makeLayer(
          AGOL_LAYER_URLS.buildings,
          "data/buildings_footprints.geojson",
          {
            title: "Building Footprints",
            minScale: 20000,
            renderer: buildingPolygonRenderer,
            popupTemplate: BUILDING_POPUP_TEMPLATE,
            outFields: ["*"],
          }
        );

        // ---- 4. Split Facility & Transit Layers (Identical Icons to Left Sidebar) ----
        const facilitySpecs = [
          { key: "seniorFitness", url: "data/fac_senior_fitness.geojson", title: "Senior Fitness Facilities", icon: "senior", color: "#60A5FA", minScale: 24000 },
          { key: "childrensPlay", url: "data/fac_childrens_play.geojson", title: "Children's Play Facilities", icon: "kids", color: "#FBBF24", minScale: 24000 },
          { key: "parkLeisure", url: "data/fac_park_leisure.geojson", title: "Park Leisure Facilities", icon: "leisure", color: "#2DD4BF", minScale: 24000 },
          { key: "shoppingMarkets", url: "data/fac_shopping_markets.geojson", title: "Shopping (Markets & Cooked Food)", icon: "shopping", color: "#C084FC", minScale: 24000 },
          { key: "diningRestaurants", url: "data/fac_dining_restaurants.geojson", title: "Dining (Restaurants & Eateries)", icon: "dining", color: "#F472B6", minScale: 10000 },
          { key: "mtrStations", url: "data/transit_mtr_stations.geojson", title: "MTR Stations & Exits", icon: "mtr", color: "#F43F5E", minScale: 45000 },
          { key: "busStops", url: "data/transit_bus_stops.geojson", title: "Bus & Tram Stops", icon: "bus", color: "#38BDF8", minScale: 16000 },
          { key: "publicAmenities", url: "data/fac_public_amenities.geojson", title: "Public Service Amenities", icon: "amenities", color: "#38BDF8", minScale: 18000 },
        ];

        const makeFacilityPopup = (title) => ({
          title: `{name_en}`,
          content: `${title}<br/>中文：{name_cn}<br/>Type: {type}`,
        });

        const mainFacilityLayers = facilitySpecs.map((spec) =>
          makeLayer(AGOL_LAYER_URLS[spec.key], spec.url, {
            title: spec.title,
            minScale: spec.minScale,
            renderer: makeFacilityRenderer(spec.icon, spec.color, 17),
            popupTemplate: makeFacilityPopup(spec.title),
            outFields: ["*"],
          })
        );
        allMainFacilityLayers = mainFacilityLayers;

        // Route & Highlight Graphics Layers
        routeGraphicsLayer = new GraphicsLayer({ title: "Active Route", listMode: "hide" });
        highlightGraphicsLayer = new GraphicsLayer({ title: "Selection Highlight", listMode: "hide" });

        const mainMap = new Map({
          basemap: "dark-gray-vector",
          layers: [
            mainBuildingsLayer,
            mainParksLayer,
            ...mainFacilityLayers,
            mainEntrancesLayer,
            routeGraphicsLayer,
            highlightGraphicsLayer,
          ],
        });

        mainView = new MapView({
          container: "mainMapView",
          map: mainMap,
          center: HK_FULL_EXTENT.center,
          zoom: HK_FULL_EXTENT.zoom,
          constraints: { minZoom: 10, maxZoom: 19 },
          popup: { dockEnabled: false, collapseEnabled: true },
        });

        // Widgets on Main Map (floating mode prevents full-screen drawer/scrim overflow)
        const legend = new Legend({ view: mainView });
        const legendExpand = new Expand({
          view: mainView,
          content: legend,
          expandTooltip: "Legend",
          mode: "floating",
          expanded: false,
        });
        const layerList = new LayerList({ view: mainView });
        const layerListExpand = new Expand({
          view: mainView,
          content: layerList,
          expandTooltip: "Layers",
          mode: "floating",
          expanded: false,
        });
        const scaleBar = new ScaleBar({ view: mainView, unit: "metric" });

        mainView.ui.add([legendExpand, layerListExpand], "top-right");
        mainView.ui.add(scaleBar, "bottom-left");

        // Zoom hint update
        mainView.watch("scale", (scale) => {
          const hint = document.getElementById("zoomHintChip");
          if (scale <= 24000) {
            hint.innerHTML = `<span style="color:#34D399;">●</span><span>Facilities &amp; entrances visible</span>`;
          } else {
            hint.innerHTML = `<span>Zoom in for facilities &amp; entrances</span>`;
          }
        });

        // Map click -> sync selected park or building!
        mainView.on("click", async (event) => {
          const hit = await mainView.hitTest(event);
          const parkHit = hit.results.find(
            (r) => r.graphic?.layer === mainParksLayer || r.graphic?.layer === mainEntrancesLayer
          );
          if (parkHit) {
            const pid = parkHit.graphic.attributes?.park_id;
            const park = state.parksById.get(pid);
            if (park) selectPark(park, { zoomMain: false });
            return;
          }
          const bldgHit = hit.results.find((r) => r.graphic?.layer === mainBuildingsLayer);
          if (bldgHit && state.mode === "resident") {
            const a = bldgHit.graphic.attributes;
            const pt = bldgHit.graphic.geometry;
            const lon = pt.longitude ?? pt.centroid?.longitude ?? event.mapPoint.longitude;
            const lat = pt.latitude ?? pt.centroid?.latitude ?? event.mapPoint.latitude;
            selectOrigin(
              {
                bid: a.building_id,
                en: a.estate_name_en,
                cn: a.estate_name_cn,
                lon,
                lat,
                pop: a.pop_total,
                p65: a.pop_65p,
                pu15: a.pop_u15,
              },
              { zoomMain: false }
            );
          }
        });

        // ---- 5. Bottom-Right Imagery Map (Resident Mode) ----
        // Hollow glowing park outlines, NO Building Footprints, World Imagery basemap
        const imageryParksOutline = makeLayer(AGOL_LAYER_URLS.parks, "data/parks_polygons.geojson", {
          title: "Park Outlines (16 Scenarios)",
          renderer: buildParkOutlineRenderer(),
          effect: "bloom(1.3, 0.6px, 0.15)",
          popupTemplate: getParkPopupTemplate("resident"),
          outFields: ["*"],
        });

        const imageryEntrances = makeLayer(AGOL_LAYER_URLS.entrances, "data/park_entrances.geojson", {
          title: "Park Entrances",
          minScale: 24000,
          renderer: makeFacilityRenderer("entrance", "#34D399", 15),
          popupTemplate: getParkPopupTemplate("resident"),
        });

        const imageryFacilityLayers = facilitySpecs.map((spec) =>
          makeLayer(AGOL_LAYER_URLS[spec.key], spec.url, {
            title: spec.title,
            minScale: Math.min(spec.minScale, 20000),
            renderer: makeFacilityRenderer(spec.icon, spec.color, 15),
            popupTemplate: makeFacilityPopup(spec.title),
          })
        );

        imageryHighlightLayer = new GraphicsLayer({ title: "Target Park Highlight" });

        const imageryMap = new Map({
          basemap: "satellite",
          layers: [imageryParksOutline, ...imageryFacilityLayers, imageryEntrances, imageryHighlightLayer],
        });

        imageryView = new MapView({
          container: "imageryMapView",
          map: imageryMap,
          center: HK_FULL_EXTENT.center,
          zoom: HK_FULL_EXTENT.zoom,
          constraints: { minZoom: 10, maxZoom: 19 },
          ui: { components: ["zoom"] },
        });

        resolve();
      }
    );
  });
}

// ============================================================================
// Mode Switching (Resident Explorer <-> Planner Workspace)
// ============================================================================
function setMode(mode) {
  state.mode = mode;
  if (mode === "planner" && state.lastRouteResult) {
    clearRoute();
  }
  document.getElementById("btnModeResident").classList.toggle("active", mode === "resident");
  document.getElementById("btnModePlanner").classList.toggle("active", mode === "planner");
  document.getElementById("btnModeResident").setAttribute("aria-selected", mode === "resident");
  document.getElementById("btnModePlanner").setAttribute("aria-selected", mode === "planner");

  document.getElementById("residentSidebar").classList.toggle("hidden", mode !== "resident");
  document.getElementById("plannerSidebar").classList.toggle("hidden", mode !== "planner");

  // Update park popup template (6 fields in Resident vs 7 fields with Strategy in Planner)
  if (mainParksLayer) {
    mainParksLayer.popupTemplate = getParkPopupTemplate(mode);
  }
  if (mainEntrancesLayer) {
    mainEntrancesLayer.popupTemplate = getParkPopupTemplate(mode);
  }

  // Switch Bottom-Right Window between Resident Imagery Map & Planner 18-Indicator Raster Viewer
  const imageryDiv = document.getElementById("imageryMapView");
  const rasterEmpty = document.getElementById("rasterEmptyState");
  const rasterViewer = document.getElementById("rasterViewer");
  const brTitle = document.getElementById("bottomRightTitle");
  const brTag = document.getElementById("bottomRightTag");

  if (mode === "resident") {
    imageryDiv.classList.remove("hidden");
    rasterEmpty.classList.add("hidden");
    rasterViewer.classList.remove("active");
    brTitle.textContent = state.selectedPark
      ? `Imagery Detail · ${state.selectedPark.name_en}`
      : "Park Detail Imagery Map";
    brTag.classList.add("hidden");
  } else {
    imageryDiv.classList.add("hidden");
    if (state.activeIndicatorId) {
      rasterEmpty.classList.add("hidden");
      rasterViewer.classList.add("active");
    } else {
      rasterEmpty.classList.remove("hidden");
      rasterViewer.classList.remove("active");
      brTitle.textContent = "Indicator Surface Viewer";
      brTag.classList.add("hidden");
    }
    // Sync Planner 7-field card if a park is already selected
    if (state.selectedPark) renderPlannerParkCard(state.selectedPark);
  }
}

// ============================================================================
// Origin Selection (Resident Module 1)
// ============================================================================
function selectOrigin(origin, { zoomMain = true } = {}) {
  state.selectedOrigin = origin;

  // Update card
  const card = document.getElementById("selectedOriginCard");
  card.classList.remove("hidden");
  document.getElementById("originTitle").textContent = `${origin.en} / ${origin.cn}`;
  document.getElementById("originBid").textContent = origin.bid;
  document.getElementById("originMeta").textContent = `Pop: ${Math.round(origin.pop || 0).toLocaleString()} · 65+: ${Math.round(origin.p65 || 0).toLocaleString()} · <15: ${Math.round(origin.pu15 || 0).toLocaleString()}`;
  document.getElementById("originSearchInput").value = `${origin.en} (${origin.cn})`;
  document.getElementById("originDropdown").classList.remove("open");

  // Highlight on Main Map
  updateHighlightGraphics();
  if (zoomMain && mainView) {
    mainView.goTo({ center: [origin.lon, origin.lat], zoom: 16 }, { duration: 750 });
  }
  updateRouteButtonState();
  showToast(`Origin set: ${origin.en}`);
}

function clearOrigin() {
  state.selectedOrigin = null;
  document.getElementById("selectedOriginCard").classList.add("hidden");
  document.getElementById("originSearchInput").value = "";
  clearRoute();
  updateHighlightGraphics();
  if (mainView) {
    mainView.goTo({ center: HK_FULL_EXTENT.center, zoom: HK_FULL_EXTENT.zoom }, { duration: 650 });
  }
  updateRouteButtonState();
}

// ============================================================================
// Park Selection (Shared across Resident & Planner Modes)
// ============================================================================
function selectPark(park, { zoomMain = true, zoomImagery = true } = {}) {
  state.selectedPark = park;

  // 1. Update Top-Right Photo Window (Both Modes)
  const photoPath = `photos/parks_112/${park.park_id}.jpg?v=20261210_112`;
  document.getElementById("photoEmptyState").classList.add("hidden");
  const photoStage = document.getElementById("photoStage");
  photoStage.classList.add("active");
  const img = document.getElementById("parkPhotoImg");
  img.src = photoPath;
  document.getElementById("photoCapEn").textContent = park.name_en;
  document.getElementById("photoCapCn").textContent = `${park.name_cn} · ${park.scenario_code}`;
  document.getElementById("photoCapScore").textContent = `E ${park.e_score} · S ${park.s_score}`;
  document.getElementById("photoWindowTitle").textContent = `${park.park_id} · ${park.name_en}`;
  document.getElementById("btnExpandPhoto").classList.remove("hidden");

  // 2. Highlight on Main Map & Zoom
  updateHighlightGraphics();
  if (zoomMain && mainView) {
    const targetZoom = park.area_m2 > 80000 ? 15 : 16;
    mainView.goTo({ center: [park.lon, park.lat], zoom: targetZoom }, { duration: 750 });
  }

  // 3. Sync Bottom-Right Imagery Map (Resident Mode)
  if (zoomImagery && imageryView) {
    const imgZoom = park.area_m2 > 80000 ? 16 : 17;
    imageryView.goTo({ center: [park.lon, park.lat], zoom: imgZoom }, { duration: 750 });
  }
  if (state.mode === "resident") {
    document.getElementById("bottomRightTitle").textContent = `Imagery Detail · ${park.name_en}`;
  }

  // 4. Sync Park Search Inputs, Planner 7-Field Attribute Card & Active Highlight
  const formattedPark = `${park.name_en} (${park.name_cn})`;
  const resIn = document.getElementById("residentParkSearchInput");
  const plnIn = document.getElementById("plannerParkSearchInput");
  if (resIn) resIn.value = formattedPark;
  if (plnIn) plnIn.value = formattedPark;
  renderPlannerParkCard(park);
  document.querySelectorAll(".rec-card").forEach((el) => {
    el.classList.toggle("active", el.dataset.pid === park.park_id);
  });
  document.querySelectorAll(".sc-park-item").forEach((el) => {
    el.classList.toggle("active", el.dataset.pid === park.park_id);
  });

  updateRouteButtonState();
}

function clearSelectedPark() {
  state.selectedPark = null;
  const plnIn = document.getElementById("plannerParkSearchInput");
  const resIn = document.getElementById("residentParkSearchInput");
  if (plnIn) plnIn.value = "";
  if (resIn) resIn.value = "";

  // Hide 7-field card & collapse scenario accordions
  const card = document.getElementById("plannerParkAttrCard");
  if (card) card.classList.add("hidden");
  document.querySelectorAll(".scenario-box.open").forEach((el) => el.classList.remove("open"));
  document.querySelectorAll(".sc-park-item.active, .rec-card.active").forEach((el) => el.classList.remove("active"));
  const accordion = document.getElementById("scenarioAccordion");
  if (accordion) accordion.scrollTo({ top: 0, behavior: "smooth" });

  // Reset Top-Right Photo Window back to white image icon
  document.getElementById("photoStage").classList.remove("active");
  document.getElementById("photoEmptyState").classList.remove("hidden");
  document.getElementById("photoWindowTitle").textContent = "Park Scene Photo";
  document.getElementById("btnExpandPhoto").classList.add("hidden");

  // Clear highlight, popup, route, and reset map to full HK extent
  clearRoute();
  updateHighlightGraphics();
  updateRouteButtonState();
  if (mainView) {
    mainView.closePopup();
    mainView.goTo({ center: HK_FULL_EXTENT.center, zoom: HK_FULL_EXTENT.zoom }, { duration: 650 });
  }
  if (imageryView) {
    imageryView.goTo({ center: HK_FULL_EXTENT.center, zoom: HK_FULL_EXTENT.zoom }, { duration: 650 });
  }
  if (state.mode === "resident") {
    document.getElementById("bottomRightTitle").textContent = "Park Detail Imagery Map";
  }
}

function updateHighlightGraphics() {
  if (!highlightGraphicsLayer || !arcgisModules.Graphic) return;
  const { Graphic, Point } = arcgisModules;
  highlightGraphicsLayer.removeAll();
  if (imageryHighlightLayer) imageryHighlightLayer.removeAll();

  if (state.selectedOrigin) {
    highlightGraphicsLayer.add(
      new Graphic({
        geometry: new Point({ longitude: state.selectedOrigin.lon, latitude: state.selectedOrigin.lat }),
        symbol: {
          type: "simple-marker",
          style: "circle",
          color: [56, 189, 248, 0.95],
          size: 13,
          outline: { color: [255, 255, 255, 1], width: 2.5 },
        },
      })
    );
  }

  if (state.selectedPark) {
    const col = SCENARIO_COLOR_MAP[state.selectedPark.scenario_code] || "#34D399";
    const gMain = new Graphic({
      geometry: new Point({ longitude: state.selectedPark.lon, latitude: state.selectedPark.lat }),
      symbol: {
        type: "simple-marker",
        style: "circle",
        color: hexToRgbaArray(col, 0.35),
        size: 18,
        outline: { color: [255, 255, 255, 1], width: 2.2 },
      },
    });
    highlightGraphicsLayer.add(gMain);
  }
}

// ============================================================================
// Resident Module 2: Park Recommendation
// ============================================================================
function renderPreferenceButtons() {
  const grid = document.getElementById("prefButtonGrid");
  grid.innerHTML = "";
  for (const pref of RESIDENT_PREFERENCES) {
    const btn = document.createElement("button");
    btn.className = "pref-btn";
    btn.style.setProperty("--btn-accent", pref.color);
    btn.dataset.key = pref.key;
    btn.innerHTML = `
      ${getInlineSvg(pref.iconKey)}
      <span class="lbl">${pref.label}</span>
      <span class="lbl-cn">${pref.labelCn}</span>
    `;
    btn.addEventListener("click", () => {
      if (state.selectedPrefs.has(pref.key)) {
        state.selectedPrefs.delete(pref.key);
        btn.classList.remove("active");
      } else {
        state.selectedPrefs.add(pref.key);
        btn.classList.add("active");
      }
    });
    grid.appendChild(btn);
  }
}

function runRecommendation() {
  const out = recommendParks(state.parks, state.selectedPrefs, state.selectedOrigin);
  const statusEl = document.getElementById("recStatus");
  const listEl = document.getElementById("recList");

  statusEl.classList.remove("hidden", "empty");
  statusEl.textContent = out.message;
  listEl.innerHTML = "";

  if (out.results.length === 0) {
    statusEl.classList.add("empty");
    return;
  }

  for (const item of out.results) {
    const p = item.park;
    const card = document.createElement("div");
    card.className = "rec-card";
    card.dataset.pid = p.park_id;
    const distTag =
      item.distM != null
        ? `<span class="tag tag-dist">${item.distM < 1000 ? `${Math.round(item.distM)} m` : `${(item.distM / 1000).toFixed(2)} km`}</span>`
        : "";
    card.innerHTML = `
      <div class="rec-card-top">
        <span class="name-en">${escapeHtml(p.name_en)}</span>
        <span class="tag" style="border-left:3px solid ${SCENARIO_COLOR_MAP[p.scenario_code] || "#34D399"}">${p.scenario_code}</span>
      </div>
      <div class="name-cn">${escapeHtml(p.name_cn)}</div>
      <div class="badges">
        <span class="tag tag-e">E ${p.e_score}</span>
        <span class="tag tag-s">S ${p.s_score}</span>
        <span class="tag">Match ${item.matchScore}</span>
        ${distTag}
      </div>
    `;
    card.addEventListener("click", () => selectPark(p));
    listEl.appendChild(card);
  }

  // Auto-select top result for instant visual feedback
  selectPark(out.results[0].park);
}

// ============================================================================
// Resident Module 3: Multi-Modal Route Planning
// ============================================================================
function updateRouteButtonState() {
  const btn = document.getElementById("btnPlanRoute");
  const info = document.getElementById("routePairInfo");
  if (state.selectedOrigin && state.selectedPark) {
    btn.disabled = false;
    info.innerHTML = `From <b style="color:#7dd3fc">${escapeHtml(state.selectedOrigin.en)}</b> → <b style="color:#6ee7b7">${escapeHtml(state.selectedPark.name_en)}</b>`;
  } else if (state.selectedOrigin) {
    btn.disabled = true;
    info.innerHTML = `Origin: <b style="color:#7dd3fc">${escapeHtml(state.selectedOrigin.en)}</b>. Now select a target park.`;
  } else if (state.selectedPark) {
    btn.disabled = true;
    info.innerHTML = `Target: <b style="color:#6ee7b7">${escapeHtml(state.selectedPark.name_en)}</b>. Select an origin above.`;
  } else {
    btn.disabled = true;
    info.textContent = "Select an origin & a target park to plan Walk / Bus / MTR / Drive routes.";
  }
}

function renderRouteModeButtons(routeResult = null) {
  const grid = document.getElementById("routeModesGrid");
  grid.innerHTML = "";
  for (const m of TRAVEL_MODES) {
    const res = routeResult?.modes?.[m.key];
    const btn = document.createElement("button");
    btn.className = "route-mode-btn";
    btn.style.setProperty("--mode-color", m.color);
    btn.dataset.mode = m.key;

    const timeText = !routeResult ? "—" : res?.ok ? `${Math.round(res.totalMin)} min` : "N/A";
    if (routeResult && !res?.ok) btn.classList.add("disabled");
    if (state.activeRouteMode === m.key) btn.classList.add("active");

    btn.innerHTML = `
      ${getInlineSvg(m.iconKey)}
      <span class="m-name">${m.label}</span>
      <span class="m-time">${timeText}</span>
    `;
    btn.addEventListener("click", () => {
      if (!routeResult || !res?.ok) return;
      displayRouteMode(m.key);
    });
    grid.appendChild(btn);
  }
}

async function planRoute() {
  if (!state.selectedOrigin || !state.selectedPark) return;
  const btn = document.getElementById("btnPlanRoute");
  btn.disabled = true;
  btn.textContent = "Calculating 4 modes...";

  const res = await requestRoute(state.selectedOrigin, state.selectedPark);
  btn.disabled = false;
  btn.textContent = "Route to Selected Park";

  if (!res.ok) {
    showToast("Routing failed: " + res.error);
    return;
  }

  state.lastRouteResult = res;
  displayRouteMode(res.recommendedMode);

  // Sync top-right photo & bottom-right imagery map to target park
  selectPark(state.selectedPark, { zoomMain: false, zoomImagery: true });
}

function displayRouteMode(modeKey) {
  const res = state.lastRouteResult;
  if (!res || !res.modes[modeKey]?.ok) return;
  state.activeRouteMode = modeKey;
  renderRouteModeButtons(res);

  const modeInfo = res.modes[modeKey];
  const modeCfg = TRAVEL_MODES.find((x) => x.key === modeKey);
  const box = document.getElementById("routeSummaryBox");
  box.classList.remove("hidden");

  const isRec = modeKey === res.recommendedMode;
  const recReason = isRec
    ? res.recommendReason || `Recommended (${modeCfg.label})`
    : `Selected Mode · ${modeCfg.label}`;

  const stepsHtml = (modeInfo.steps || [])
    .map((st) => {
      const badgeHtml = st.badge
        ? `<span class="nav-step-badge ${st.type === "mtr" ? "mtr" : "bus"}">${escapeHtml(st.badge)}</span>`
        : st.type === "transfer" || st.type === "walk_xfer"
        ? `<span class="nav-step-badge xfer">${st.type === "walk_xfer" ? "Walk Transfer 步行換乘" : "Interchange 轉乘"}</span>`
        : "";
      return `
        <div class="nav-step step-${st.type}">
          ${badgeHtml}
          <div class="nav-step-title">${escapeHtml(st.title)}</div>
          ${st.detail ? `<div class="nav-step-detail">${escapeHtml(st.detail)}</div>` : ""}
        </div>
      `;
    })
    .join("");

  box.innerHTML = `
    <div class="route-summary-head">
      <span class="best-tag">${escapeHtml(recReason)}</span>
      <span class="route-total-time">${Math.round(modeInfo.totalMin)} min</span>
    </div>
    <div class="nav-timeline">${stepsHtml}</div>
  `;

  // Draw segments on Main Map
  if (!routeGraphicsLayer || !arcgisModules.Graphic) return;

  // Focus Main Map strictly on:
  // 1) Origin building footprint(s), 2) Target park, 3) Target park entrances, 4) Route origin/intermediate/destination transit stops
  const safeBid = String(state.selectedOrigin?.bid || "").replaceAll("'", "''");
  const safeEn = String(state.selectedOrigin?.en || "").replaceAll("'", "''");
  const safePid = String(state.selectedPark?.park_id || "").replaceAll("'", "''");
  if (mainBuildingsLayer) {
    if (state.selectedOrigin?.kind === "estate" && safeEn) {
      mainBuildingsLayer.definitionExpression = `estate_name_en = '${safeEn}' OR building_id = '${safeBid}'`;
    } else {
      mainBuildingsLayer.definitionExpression = safeBid ? `building_id = '${safeBid}'` : "1=0";
    }
    mainBuildingsLayer.minScale = 0;
    mainBuildingsLayer.visible = true;
  }
  if (mainParksLayer) {
    mainParksLayer.definitionExpression = safePid ? `park_id = '${safePid}'` : null;
  }
  if (mainEntrancesLayer) {
    mainEntrancesLayer.definitionExpression = safePid ? `park_id = '${safePid}'` : "1=0";
    mainEntrancesLayer.minScale = 0;
  }
  for (const lyr of allMainFacilityLayers) lyr.visible = false;

  const { Graphic, Polyline, Point } = arcgisModules;
  routeGraphicsLayer.removeAll();

  const allCoords = [];
  for (const seg of modeInfo.segments) {
    if (!seg.path || seg.path.length < 2) continue;
    allCoords.push(...seg.path);
    const isWalkLeg = seg.kind === "walk_leg";
    const segColor = isWalkLeg
      ? "#34D399"
      : TRAVEL_MODES.find((x) => x.key === seg.kind)?.color || "#38BDF8";

    routeGraphicsLayer.add(
      new Graphic({
        geometry: new Polyline({ paths: [seg.path] }),
        symbol: {
          type: "simple-line",
          color: hexToRgbaArray(segColor, isWalkLeg ? 0.92 : 0.95),
          width: isWalkLeg ? 3.2 : 4.6,
          style: isWalkLeg ? "short-dash" : "solid",
          cap: "round",
          join: "round",
        },
        popupTemplate: { title: seg.label },
      })
    );
  }

  // Draw ONLY the boarding, intermediate, and alighting MTR stations / Bus stops along this route
  if (Array.isArray(modeInfo.stops) && modeInfo.stops.length > 0) {
    const isMtr = modeKey === "mtr";
    const iconUri = getMapMarkerDataUri(isMtr ? "mtr" : "bus", isMtr ? "#F43F5E" : "#38BDF8");
    for (let i = 0; i < modeInfo.stops.length; i++) {
      const st = modeInfo.stops[i];
      const isEndpoint = i === 0 || i === modeInfo.stops.length - 1;
      routeGraphicsLayer.add(
        new Graphic({
          geometry: new Point({ longitude: st.lon, latitude: st.lat }),
          symbol: isEndpoint
            ? {
                type: "picture-marker",
                url: iconUri,
                width: "22px",
                height: "22px",
              }
            : {
                type: "simple-marker",
                style: "circle",
                color: isMtr ? [244, 63, 94, 0.95] : [56, 189, 248, 0.95],
                size: 8,
                outline: { color: [255, 255, 255, 1], width: 1.6 },
              },
          popupTemplate: {
            title: st.name,
            content: `${st.role}`,
          },
        })
      );
    }
  }

  // Mark target park entrance
  routeGraphicsLayer.add(
    new Graphic({
      geometry: new Point({ longitude: res.entrance.lon, latitude: res.entrance.lat }),
      symbol: {
        type: "simple-marker",
        style: "diamond",
        color: [52, 211, 153, 1],
        size: 11,
        outline: { color: [255, 255, 255, 1], width: 1.8 },
      },
    })
  );

  // Fit Main Map to route extent
  if (allCoords.length > 1 && mainView) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of allCoords) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const padX = Math.max((maxX - minX) * 0.25, 0.004);
    const padY = Math.max((maxY - minY) * 0.25, 0.004);
    mainView.goTo(
      new arcgisModules.Extent({
        xmin: minX - padX,
        ymin: minY - padY,
        xmax: maxX + padX,
        ymax: maxY + padY,
        spatialReference: { wkid: 4326 },
      }),
      { duration: 750 }
    );
  }
}

function clearRoute() {
  state.lastRouteResult = null;
  state.activeRouteMode = null;
  if (routeGraphicsLayer) routeGraphicsLayer.removeAll();
  // Restore all Main Map layers & filters
  if (mainBuildingsLayer) {
    mainBuildingsLayer.definitionExpression = null;
    mainBuildingsLayer.minScale = 20000;
  }
  if (mainParksLayer) {
    mainParksLayer.definitionExpression = null;
  }
  if (mainEntrancesLayer) {
    mainEntrancesLayer.definitionExpression = null;
    mainEntrancesLayer.minScale = 36000;
  }
  for (const lyr of allMainFacilityLayers) lyr.visible = true;
  document.getElementById("routeSummaryBox").classList.add("hidden");
  renderRouteModeButtons(null);
}

// ============================================================================
// Planner Module 1: 16-Scenario Accordion + 7-Field Attribute Table
// ============================================================================
function renderPlannerScenarioAccordion() {
  const container = document.getElementById("scenarioAccordion");
  container.innerHTML = "";

  const grouped = new Map();
  for (const sc of SCENARIOS) grouped.set(sc.code, []);
  for (const p of state.parks) {
    if (grouped.has(p.scenario_code)) grouped.get(p.scenario_code).push(p);
  }

  for (const sc of SCENARIOS) {
    const list = grouped.get(sc.code) || [];
    const box = document.createElement("div");
    box.className = "scenario-box";
    box.dataset.scenario = sc.code;
    box.style.setProperty("--sc-color", sc.color);

    const head = document.createElement("button");
    head.className = "scenario-head";
    head.innerHTML = `
      <div class="scenario-head-left">
        <span class="scenario-swatch"></span>
        <span title="${escapeHtml(sc.label)}">${escapeHtml(sc.code)} · ${escapeHtml(sc.groupName)} (${sc.quad})</span>
      </div>
      <span class="scenario-count">${list.length}</span>
    `;

    const body = document.createElement("div");
    body.className = "scenario-body";

    for (const p of list) {
      const item = document.createElement("div");
      item.className = "sc-park-item";
      item.dataset.pid = p.park_id;
      item.innerHTML = `<span>${escapeHtml(p.name_en)} / ${escapeHtml(p.name_cn)}</span><span style="color:#64748b">${p.park_id}</span>`;
      item.addEventListener("click", () => selectPark(p));
      body.appendChild(item);
    }

    head.addEventListener("click", () => {
      box.classList.toggle("open");
    });

    box.appendChild(head);
    box.appendChild(body);
    container.appendChild(box);
  }
}

function renderPlannerParkCard(park) {
  const card = document.getElementById("plannerParkAttrCard");
  card.classList.remove("hidden");
  const col = SCENARIO_COLOR_MAP[park.scenario_code] || "#FBBF24";
  card.style.borderColor = col;
  card.innerHTML = `
    <div class="attr-row"><span class="attr-k">Park ID</span><span class="attr-v">${escapeHtml(park.park_id)}</span></div>
    <div class="attr-row"><span class="attr-k">Park Name_en</span><span class="attr-v"><b>${escapeHtml(park.name_en)}</b></span></div>
    <div class="attr-row"><span class="attr-k">Park Name_cn</span><span class="attr-v">${escapeHtml(park.name_cn)}</span></div>
    <div class="attr-row"><span class="attr-k">Park Scenario</span><span class="attr-v"><span style="color:${col};font-weight:700;">●</span> ${escapeHtml(park.scenario)}</span></div>
    <div class="attr-row"><span class="attr-k">Ecological Score (E)</span><span class="attr-v" style="color:#6ee7b7;font-weight:700;">${park.e_score}</span></div>
    <div class="attr-row"><span class="attr-k">Social Score (S)</span><span class="attr-v" style="color:#fde68a;font-weight:700;">${park.s_score}</span></div>
    <div class="attr-strategy">
      <span class="attr-k">Strengths / Renewal Strategy</span>
      <div class="attr-v">${escapeHtml(park.strategy_en)}</div>
    </div>
  `;

  // Place attribute card directly beneath this park's corresponding Scenario box
  // and scroll the accordion so BOTH the Scenario header and the ENTIRE 7-field card are fully visible
  const accordion = document.getElementById("scenarioAccordion");
  const targetBox = document.querySelector(`.scenario-box[data-scenario="${park.scenario_code}"]`);
  if (targetBox && accordion) {
    targetBox.insertAdjacentElement("afterend", card);
    requestAnimationFrame(() => {
      const boxTop = targetBox.offsetTop - accordion.offsetTop;
      const cardBottom = card.offsetTop - accordion.offsetTop + card.offsetHeight;
      // Align the Scenario box near the top so the full attribute card fits cleanly in view
      const desiredTop =
        cardBottom - boxTop <= accordion.clientHeight - 8
          ? Math.max(0, boxTop - 4)
          : Math.max(0, cardBottom - accordion.clientHeight + 8);
      accordion.scrollTo({ top: desiredTop, behavior: "smooth" });
    });
  }
}

// ============================================================================
// Planner Module 2: 18-Indicator Single-Select Radio Surface Viewer
// ============================================================================
function renderPlannerIndicatorButtons() {
  const container = document.getElementById("plannerIndicatorGroups");
  container.innerHTML = "";

  for (const grp of PLANNER_INDICATOR_GROUPS) {
    const wrap = document.createElement("div");
    wrap.className = "ind-group";
    wrap.innerHTML = `<div class="ind-group-title">${escapeHtml(grp.groupTitle)}</div>`;

    const list = document.createElement("div");
    list.className = "ind-btn-list";

    for (const item of grp.items) {
      const btn = document.createElement("button");
      btn.className = "ind-btn";
      btn.style.setProperty("--ind-color", item.color);
      btn.dataset.id = item.id;
      btn.innerHTML = `<span class="dot"></span><span>${escapeHtml(item.label)}</span>`;
      btn.addEventListener("click", () => selectPlannerIndicator(item, grp.groupTitle));
      list.appendChild(btn);
    }

    wrap.appendChild(list);
    container.appendChild(wrap);
  }
}

function selectPlannerIndicator(item, groupTitle) {
  state.activeIndicatorId = item.id;
  state.rasterZoom = 1;

  document.querySelectorAll(".ind-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.id === item.id);
  });

  document.getElementById("rasterEmptyState").classList.add("hidden");
  const viewer = document.getElementById("rasterViewer");
  viewer.classList.add("active");

  const img = document.getElementById("rasterImg");
  img.src = item.file;
  img.style.transform = "scale(1)";

  document.getElementById("bottomRightTitle").textContent = item.label;
  const tag = document.getElementById("bottomRightTag");
  tag.textContent = groupTitle;
  tag.classList.remove("hidden");
}

function clearPlannerIndicator() {
  state.activeIndicatorId = null;
  state.rasterZoom = 1;
  document.querySelectorAll(".ind-btn").forEach((b) => b.classList.remove("active"));
  document.getElementById("rasterViewer").classList.remove("active");
  if (state.mode === "planner") {
    document.getElementById("rasterEmptyState").classList.remove("hidden");
    document.getElementById("bottomRightTitle").textContent = "Indicator Surface Viewer";
    document.getElementById("bottomRightTag").classList.add("hidden");
  }
}

// ============================================================================
// Bilingual Autocomplete + Clickable Dropdown Wiring
// ============================================================================
function wireAutocomplete(inputId, dropdownId, toggleBtnId, itemsGetter, defaultItemsGetter, formatter, onPick) {
  const input = document.getElementById(inputId);
  const dd = document.getElementById(dropdownId);
  const toggleBtn = document.getElementById(toggleBtnId);

  const render = (forceAll = false) => {
    const q = forceAll ? "" : input.value.trim().toLowerCase();
    const matches = q ? itemsGetter(q).slice(0, 40) : defaultItemsGetter();
    if (matches.length === 0) {
      dd.innerHTML = `<div class="dropdown-item"><span class="cn">No matching results</span></div>`;
      dd.classList.add("open");
      return;
    }
    dd.innerHTML = "";
    for (const m of matches) {
      const div = document.createElement("div");
      div.className = "dropdown-item";
      div.innerHTML = formatter(m);
      div.addEventListener("mousedown", (e) => {
        e.preventDefault();
        onPick(m);
        dd.classList.remove("open");
      });
      dd.appendChild(div);
    }
    dd.classList.add("open");
  };

  input.addEventListener("input", () => render(false));
  input.addEventListener("focus", () => render(false));
  input.addEventListener("click", () => render(false));
  if (toggleBtn) {
    toggleBtn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (dd.classList.contains("open")) {
        dd.classList.remove("open");
      } else {
        render(true);
      }
    });
  }
  document.addEventListener("click", (e) => {
    if (!input.contains(e.target) && !dd.contains(e.target) && (!toggleBtn || !toggleBtn.contains(e.target))) {
      dd.classList.remove("open");
    }
  });
}

// ============================================================================
// Bootstrap
// ============================================================================
async function bootstrap() {
  // Inject static SVG icons
  document.getElementById("brandLogo").innerHTML = getInlineSvg("logo");
  document.getElementById("icoResident").innerHTML = getInlineSvg("resident");
  document.getElementById("icoPlanner").innerHTML = getInlineSvg("planner");
  document.getElementById("emptyPhotoIcon").innerHTML = getInlineSvg("emptyPhoto");
  document.getElementById("emptySearchIcon").innerHTML = getInlineSvg("emptySearch");

  // Load core JSON datasets in parallel
  const [parksRes, bldgsRes] = await Promise.all([
    fetch("data/parks_112_master.json"),
    fetch("data/buildings_search_index.json"),
  ]);
  state.parks = await parksRes.json();
  state.buildingsIndex = await bldgsRes.json();
  for (const p of state.parks) state.parksById.set(p.park_id, p);

  // Build Sidebar Controls
  renderPreferenceButtons();
  renderRouteModeButtons(null);
  renderPlannerScenarioAccordion();
  renderPlannerIndicatorButtons();

  // Wire Mode Switcher
  document.getElementById("btnModeResident").addEventListener("click", () => setMode("resident"));
  document.getElementById("btnModePlanner").addEventListener("click", () => setMode("planner"));

  // Wire Resident Controls
  document.getElementById("btnClearOrigin").addEventListener("click", clearOrigin);
  document.getElementById("btnResetPrefs").addEventListener("click", () => {
    state.selectedPrefs.clear();
    document.querySelectorAll(".pref-btn").forEach((b) => b.classList.remove("active"));
    document.getElementById("recStatus").classList.add("hidden");
    document.getElementById("recList").innerHTML = "";
    document.getElementById("residentParkSearchInput").value = "";
  });
  document.getElementById("btnRecommend").addEventListener("click", runRecommendation);
  document.getElementById("btnPlanRoute").addEventListener("click", planRoute);
  document.getElementById("btnClearRoute").addEventListener("click", clearRoute);

  // Wire Planner Controls
  document.getElementById("btnClearPlannerPark").addEventListener("click", clearSelectedPark);
  document.getElementById("btnClearIndicator").addEventListener("click", clearPlannerIndicator);

  // Wire Reset Extent Button
  document.getElementById("btnResetExtent").addEventListener("click", () => {
    if (mainView) mainView.goTo({ center: HK_FULL_EXTENT.center, zoom: HK_FULL_EXTENT.zoom }, { duration: 650 });
    if (imageryView && state.mode === "resident") {
      imageryView.goTo({ center: HK_FULL_EXTENT.center, zoom: HK_FULL_EXTENT.zoom }, { duration: 650 });
    }
  });

  // Wire Bilingual Autocompletes + Full Dropdown Menus (ALL estates & ALL 112 parks)
  const defaultOrigins = () =>
    state.buildingsIndex.filter((b) => b.kind === "estate");
  const defaultParks = () =>
    [...state.parks].sort((a, b) => a.name_en.localeCompare(b.name_en));

  wireAutocomplete(
    "originSearchInput",
    "originDropdown",
    "originDropdownToggle",
    (q) =>
      state.buildingsIndex.filter((b) => {
        const full = `${b.en} (${b.cn})`.toLowerCase();
        return (
          b.en.toLowerCase().includes(q) ||
          b.cn.toLowerCase().includes(q) ||
          b.bid.toLowerCase().includes(q) ||
          full.includes(q)
        );
      }),
    defaultOrigins,
    (b) =>
      `<span class="en">${escapeHtml(b.en)}</span><span class="cn"><span>${escapeHtml(b.cn)}</span><span>Pop ${Math.round(b.pop || 0).toLocaleString()}</span></span>`,
    (b) => selectOrigin(b)
  );

  const parkSearchFn = (q) =>
    state.parks.filter((p) => {
      const full = `${p.name_en} (${p.name_cn})`.toLowerCase();
      return (
        p.name_en.toLowerCase().includes(q) ||
        p.name_cn.toLowerCase().includes(q) ||
        p.park_id.toLowerCase().includes(q) ||
        p.scenario_code.toLowerCase().includes(q) ||
        full.includes(q)
      );
    });
  const parkFmt = (p) =>
    `<span class="en">${escapeHtml(p.name_en)}</span><span class="cn"><span>${escapeHtml(p.name_cn)}</span><span>${p.scenario_code}</span></span>`;

  wireAutocomplete(
    "residentParkSearchInput",
    "residentParkDropdown",
    "residentParkDropdownToggle",
    parkSearchFn,
    defaultParks,
    parkFmt,
    (p) => {
      document.getElementById("residentParkSearchInput").value = `${p.name_en} (${p.name_cn})`;
      selectPark(p);
    }
  );

  wireAutocomplete(
    "plannerParkSearchInput",
    "plannerParkDropdown",
    "plannerParkDropdownToggle",
    parkSearchFn,
    defaultParks,
    parkFmt,
    (p) => {
      document.getElementById("plannerParkSearchInput").value = `${p.name_en} (${p.name_cn})`;
      selectPark(p);
    }
  );

  // Wire Photo & Raster Zoom / Lightbox Controls
  document.getElementById("parkPhotoImg").addEventListener("click", () => {
    if (state.selectedPark) {
      openLightbox(
        `photos/parks_112/${state.selectedPark.park_id}.jpg?v=20261210_112`,
        `${state.selectedPark.name_en} (${state.selectedPark.name_cn}) · ${state.selectedPark.scenario}`
      );
    }
  });
  document.getElementById("btnExpandPhoto").addEventListener("click", () => {
    document.getElementById("parkPhotoImg").click();
  });

  const applyRasterZoom = () => {
    document.getElementById("rasterImg").style.transform = `scale(${state.rasterZoom})`;
  };
  document.getElementById("btnRasterZoomIn").addEventListener("click", () => {
    state.rasterZoom = Math.min(3.5, state.rasterZoom + 0.35);
    applyRasterZoom();
  });
  document.getElementById("btnRasterZoomOut").addEventListener("click", () => {
    state.rasterZoom = Math.max(1, state.rasterZoom - 0.35);
    applyRasterZoom();
  });
  document.getElementById("btnRasterReset").addEventListener("click", () => {
    state.rasterZoom = 1;
    applyRasterZoom();
  });
  document.getElementById("btnRasterExpand").addEventListener("click", () => {
    const img = document.getElementById("rasterImg");
    if (img.src) openLightbox(img.src, document.getElementById("bottomRightTitle").textContent);
  });
  document.getElementById("rasterImg").addEventListener("click", () => {
    document.getElementById("btnRasterExpand").click();
  });

  document.getElementById("btnCloseLightbox").addEventListener("click", closeLightbox);
  document.getElementById("lightboxModal").addEventListener("click", (e) => {
    if (e.target.id === "lightboxModal") closeLightbox();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeLightbox();
  });

  // Initialize Dual ArcGIS Web Maps
  await initArcGISMaps();
  showToast("Dashboard ready · 112 parks & 4-mode routing loaded", 2400);
}

bootstrap().catch((err) => {
  console.error("Dashboard bootstrap failed:", err);
  showToast("Error loading dashboard: " + err.message, 6000);
});
