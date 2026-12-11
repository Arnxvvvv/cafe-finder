# Cafe Finder

A lightweight, zero-API-key web application that detects your current location and discovers nearby cafes in real time using OpenStreetMap data.

## Features
- **Live Geolocation & Radius Search:** Finds cafes within 1 km, 2.5 km, or 5 km of your current GPS coordinates, sorted by Haversine distance.
- **Interactive Map & Synced Cards:** Clicking a sidebar card pans to the cafe on a dark-themed Leaflet map and opens its details popup.
- **Instant Filtering:** Filter nearby spots by cafe name, street address, Wi-Fi availability, or outdoor seating.
- **Saved Bookmarks:** Star favorite cafes to persist them across sessions using `localStorage`.

## Tech Stack
- **Frontend:** Vanilla JavaScript (ES6+), HTML5, CSS3
- **Mapping:** Leaflet.js with CARTO Dark Matter tiles
- **Data Source:** OpenStreetMap via the Overpass API

## Running Locally
Because browsers restrict the Geolocation API on `file://` URLs, serve the folder over a local HTTP server:

```bash
git clone [https://github.com/Arnxvvvv/cafe-finder.git](https://github.com/Arnxvvvv/cafe-finder.git)
cd cafe-finder
python3 -m http.server 8000
