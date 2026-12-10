# HK PARK FINDER & RENEWAL DASHBOARD

Dual-mode interactive GIS web platform for the 112 Hong Kong study parks, integrating **Resident Explorer** (bilingual origin search, 9-preference park recommendation, 4-mode Walk/Bus/MTR/Drive routing, and synchronized World Imagery detail map) and **Planner Workspace** (16-scenario park audit & renewal strategy lookup + 18-indicator Hong Kong thematic surface viewer).

## Quick Local Launch
Double-click `start_dashboard.bat` or run:
```powershell
cd "c:\Users\Lenovo\Desktop\6007\individual project\dashboard"
python -m http.server 8765
```
Then open `http://localhost:8765/` in your browser.

## Online Deployment (GitHub Pages / Vercel / Cloudflare Pages)
This is a **zero-build static web app** (ES Modules + ArcGIS Maps SDK for JavaScript 4.30 CDN):
- Push the entire `dashboard/` folder (excluding `scripts/` and `agol_upload/` to keep repo lightweight) to GitHub and enable **GitHub Pages**, or drag-and-drop into **Vercel / Netlify / Cloudflare Pages**.

## Optional: Connect to ArcGIS Online Hosted Feature Layers
Out of the box, the Dashboard runs directly from local WGS84 GeoJSON files in `data/`.  
To stream the full 62,590 building footprints or core layers from ArcGIS Online:
1. Upload `agol_upload/Dashboard_Core_WebLayers.gdb.zip` and `agol_upload/Dashboard_Building_Footprints.gdb.zip` to ArcGIS Online → **My Content** → publish as Hosted Feature Layers (Share: Everyone).
2. Paste the published `FeatureServer/<layerIndex>` URLs into `AGOL_LAYER_URLS` inside `js/config.js`.
