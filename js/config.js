// HK Park Finder & Renewal Dashboard — Central Configuration
// Supports instant local GeoJSON mode out-of-the-box AND optional ArcGIS Online Hosted FeatureLayer URLs.

export const HK_FULL_EXTENT = {
  center: [114.165, 22.335],
  zoom: 11,
};

// Optional: paste your published ArcGIS Online FeatureServer layer URLs here to stream from AGOL.
// Leave empty ("") to automatically use local WGS84 GeoJSONs in ./data/
export const AGOL_LAYER_URLS = {
  parks: "",
  entrances: "",
  buildings: "", // Paste Dashboard_Building_Footprints FeatureServer/0 URL here when uploaded to AGOL
  seniorFitness: "",
  childrensPlay: "",
  parkLeisure: "",
  shoppingMarkets: "",
  diningRestaurants: "",
  mtrStations: "",
  busStops: "",
  publicAmenities: "",
};

// Exact 16 Scenarios — Matched 1:1 with StoryMap palette
export const SCENARIOS = [
  // F1: Nature & Relaxation (Greens/Teals)
  { code: "F1-HH", group: "F1", groupName: "Nature & Relaxation", quad: "HH", label: "F1-HH: Nature & Relaxation – Dual High", color: "#34D399" },
  { code: "F1-HL", group: "F1", groupName: "Nature & Relaxation", quad: "HL", label: "F1-HL: Nature & Relaxation – Social Shortfall", color: "#10B981" },
  { code: "F1-LH", group: "F1", groupName: "Nature & Relaxation", quad: "LH", label: "F1-LH: Nature & Relaxation – Ecological Shortfall", color: "#059669" },
  { code: "F1-LL", group: "F1", groupName: "Nature & Relaxation", quad: "LL", label: "F1-LL: Nature & Relaxation – Dual Shortfall", color: "#047857" },

  // F2: Activities for Older Adults (Blues/Cyans)
  { code: "F2-HH", group: "F2", groupName: "Activities for Older Adults", quad: "HH", label: "F2-HH: Older Adults – Dual High", color: "#60A5FA" },
  { code: "F2-HL", group: "F2", groupName: "Activities for Older Adults", quad: "HL", label: "F2-HL: Older Adults – Social Shortfall", color: "#3B82F6" },
  { code: "F2-LH", group: "F2", groupName: "Activities for Older Adults", quad: "LH", label: "F2-LH: Older Adults – Ecological Shortfall", color: "#2563EB" },
  { code: "F2-LL", group: "F2", groupName: "Activities for Older Adults", quad: "LL", label: "F2-LL: Older Adults – Dual Shortfall", color: "#1D4ED8" },

  // F3: Family Play (Ambers/Golds)
  { code: "F3-HH", group: "F3", groupName: "Family Play", quad: "HH", label: "F3-HH: Family Play – Dual High", color: "#FBBF24" },
  { code: "F3-HL", group: "F3", groupName: "Family Play", quad: "HL", label: "F3-HL: Family Play – Social Shortfall", color: "#F59E0B" },
  { code: "F3-LH", group: "F3", groupName: "Family Play", quad: "LH", label: "F3-LH: Family Play – Ecological Shortfall", color: "#D97706" },
  { code: "F3-LL", group: "F3", groupName: "Family Play", quad: "LL", label: "F3-LL: Family Play – Dual Shortfall", color: "#B45309" },

  // F4: Neighbourhood Life (Purples/Violets)
  { code: "F4-HH", group: "F4", groupName: "Neighbourhood Life", quad: "HH", label: "F4-HH: Neighbourhood Life – Dual High", color: "#C084FC" },
  { code: "F4-HL", group: "F4", groupName: "Neighbourhood Life", quad: "HL", label: "F4-HL: Neighbourhood Life – Social Shortfall", color: "#A855F7" },
  { code: "F4-LH", group: "F4", groupName: "Neighbourhood Life", quad: "LH", label: "F4-LH: Neighbourhood Life – Ecological Shortfall", color: "#9333EA" },
  { code: "F4-LL", group: "F4", groupName: "Neighbourhood Life", quad: "LL", label: "F4-LL: Neighbourhood Life – Dual Shortfall", color: "#7E22CE" },
];

export const SCENARIO_COLOR_MAP = Object.fromEntries(SCENARIOS.map(s => [s.code, s.color]));

// 9 Resident Activity Preference Buttons (iconKey matches map facility icon keys!)
export const RESIDENT_PREFERENCES = [
  { key: "older_adults",  label: "Older Adults",        labelCn: "老年人",   iconKey: "senior",     color: "#60A5FA" },
  { key: "family_kids",   label: "Family & Kids",       labelCn: "儿童亲子", iconKey: "kids",       color: "#FBBF24" },
  { key: "ecology",       label: "Landscape & Ecology", labelCn: "景观生态", iconKey: "ecology",    color: "#34D399" },
  { key: "shade_leisure", label: "Shade & Leisure",     labelCn: "休憩绿荫", iconKey: "leisure",    color: "#2DD4BF" },
  { key: "dining",        label: "Dining",              labelCn: "餐饮",     iconKey: "dining",     color: "#F472B6" },
  { key: "shopping",      label: "Shopping",            labelCn: "购物",     iconKey: "shopping",   color: "#C084FC" },
  { key: "amenities",     label: "Public Amenities",    labelCn: "公共设施", iconKey: "amenities",  color: "#38BDF8" },
  { key: "walkable",      label: "Walkable Access",     labelCn: "步行可达", iconKey: "walk",       color: "#4ADE80" },
  { key: "transit",       label: "Public Transit",      labelCn: "公共交通", iconKey: "transit",    color: "#FB7185" },
];

// 4 Multi-modal Travel Modes
export const TRAVEL_MODES = [
  { key: "walk",  label: "Walk",  labelCn: "步行", color: "#34D399", iconKey: "walk" },
  { key: "bus",   label: "Bus",   labelCn: "公交", color: "#38BDF8", iconKey: "bus" },
  { key: "mtr",   label: "MTR",   labelCn: "地铁", color: "#F43F5E", iconKey: "mtr" },
  { key: "drive", label: "Drive", labelCn: "自驾", color: "#F59E0B", iconKey: "drive" },
];

// 18 Planner Indicator Buttons (Single-Select Radio) — colors matched to StoryMap rasters
export const PLANNER_INDICATOR_GROUPS = [
  {
    groupTitle: "Facility Distribution",
    items: [
      { id: "fac_leisure",  label: "Leisure Facilities",           color: "#34D399", file: "rasters/01_fac_leisure.png" },
      { id: "fac_senior",   label: "Senior Fitness Facilities",    color: "#60A5FA", file: "rasters/02_fac_senior_fitness.png" },
      { id: "fac_play",     label: "Children's Play Facilities",   color: "#FBBF24", file: "rasters/03_fac_childrens_play.png" },
      { id: "fac_markets",  label: "Markets & Cooked-Food Centres",color: "#C084FC", file: "rasters/04_fac_markets.png" },
      { id: "fac_dining",   label: "Restaurants & Dining Outlets", color: "#F472B6", file: "rasters/05_fac_restaurants.png" },
    ],
  },
  {
    groupTitle: "Population Distribution",
    items: [
      { id: "pop_total",    label: "Total Population",             color: "#F59E0B", file: "rasters/06_pop_total.png" },
      { id: "pop_elderly",  label: "Older-Adult Population",       color: "#38BDF8", file: "rasters/07_pop_elderly.png" },
      { id: "pop_children", label: "Child Population",             color: "#FB923C", file: "rasters/08_pop_children.png" },
    ],
  },
  {
    groupTitle: "Ecological Performance",
    items: [
      { id: "eco_ndvi",     label: "NDVI",                         color: "#22C55E", file: "rasters/09_eco_ndvi.png" },
      { id: "eco_dem",      label: "Surface Elevation",            color: "#D97706", file: "rasters/10_eco_dem.png" },
      { id: "eco_solar",    label: "Midday Solar Radiation",       color: "#EF4444", file: "rasters/11_eco_solar.png" },
      { id: "eco_rain",     label: "June Rainfall",                color: "#3B82F6", file: "rasters/12_eco_rainfall.png" },
      { id: "eco_slope",    label: "Terrain Slope",                color: "#A78BFA", file: "rasters/13_eco_slope.png" },
    ],
  },
  {
    groupTitle: "Social Performance",
    items: [
      { id: "soc_s2",       label: "Walking Accessibility",        color: "#10B981", file: "rasters/14_soc_s2_access.png" },
      { id: "soc_s3",       label: "Older-Adult Share (15m)",      color: "#60A5FA", file: "rasters/15_soc_s3_elderly.png" },
      { id: "soc_s4",       label: "Child Share (15m)",            color: "#FBBF24", file: "rasters/16_soc_s4_children.png" },
      { id: "soc_s5",       label: "Public Transport Access",      color: "#FB7185", file: "rasters/17_soc_s5_transit.png" },
      { id: "soc_s6",       label: "Public Service Amenities",     color: "#2DD4BF", file: "rasters/18_soc_s6_amenities.png" },
    ],
  },
];
