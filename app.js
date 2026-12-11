const locateBtn = document.getElementById("locate-btn");
const radiusSelect = document.getElementById("radius-select");
const statusMsg = document.getElementById("status-msg");
const cafeListEl = document.getElementById("cafe-list");

let lastKnownCoords = null;
let userLayer = null;
let cafeMarkers = [];

// Initialize map centered on Pune by default before geolocation runs
const map = L.map("map", { zoomControl: true }).setView([18.5204, 73.8567], 13);

L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; CARTO',
  subdomains: "abcd",
  maxZoom: 19,
}).addTo(map);

const markersLayer = L.layerGroup().addTo(map);

function calculateDistanceMeters(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDistance(meters) {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function formatAddress(tags) {
  const parts = [
    tags["addr:housenumber"],
    tags["addr:street"],
    tags["addr:suburb"] || tags["addr:neighbourhood"],
    tags["addr:city"],
  ].filter(Boolean);

  return parts.length > 0 ? parts.join(", ") : "Address details not listed on OSM";
}

function setActiveCard(index) {
  document.querySelectorAll(".cafe-card").forEach((card, i) => {
    card.classList.toggle("active", i === index);
  });
}

function focusCafe(cafe, marker, index) {
  setActiveCard(index);
  map.flyTo([cafe.lat, cafe.lng], 16, { duration: 0.6 });
  marker.openPopup();
}

function renderCafes(cafes) {
  cafeListEl.innerHTML = "";
  markersLayer.clearLayers();
  cafeMarkers = [];

  const bounds = L.latLngBounds([[lastKnownCoords.lat, lastKnownCoords.lng]]);

  cafes.forEach((cafe, index) => {
    const directionsUrl = `https://www.openstreetmap.org/directions?from=${lastKnownCoords.lat},${lastKnownCoords.lng}&to=${cafe.lat},${cafe.lng}`;

    const marker = L.circleMarker([cafe.lat, cafe.lng], {
      radius: 8,
      fillColor: "#ff9f0a",
      color: "#ffffff",
      weight: 2,
      opacity: 1,
      fillOpacity: 0.9,
    }).addTo(markersLayer);

    marker.bindPopup(`
      <div class="popup-card">
        <h3>${cafe.name}</h3>
        <p>${formatDistance(cafe.distance)} away • ${cafe.address}</p>
        ${cafe.openingHours ? `<p>Hours: ${cafe.openingHours}</p>` : ""}
        <a href="${directionsUrl}" target="_blank" rel="noopener">Get Directions →</a>
      </div>
    `);

    marker.on("click", () => setActiveCard(index));
    cafeMarkers.push(marker);
    bounds.extend([cafe.lat, cafe.lng]);

    const tagsHtml = [
      cafe.openingHours ? `<span class="tag">${cafe.openingHours}</span>` : "",
      cafe.wifi ? `<span class="tag">Wi-Fi</span>` : "",
      cafe.outdoor ? `<span class="tag">Outdoor Seating</span>` : "",
    ]
      .filter(Boolean)
      .join("");

    const li = document.createElement("li");
    li.className = "cafe-card";
    li.innerHTML = `
      <div class="cafe-card-header">
        <span class="cafe-name">${cafe.name}</span>
        <span class="cafe-distance">${formatDistance(cafe.distance)}</span>
      </div>
      <p class="cafe-meta">${cafe.address}</p>
      ${tagsHtml ? `<div class="cafe-tags">${tagsHtml}</div>` : ""}
      <a class="cafe-link" href="${directionsUrl}" target="_blank" rel="noopener">Directions →</a>
    `;

    li.addEventListener("click", (e) => {
      if (e.target.tagName === "A") return;
      focusCafe(cafe, marker, index);
    });

    cafeListEl.appendChild(li);
  });

  map.fitBounds(bounds, { padding: [40, 40] });
}

async function searchNearbyCafes(coords) {
  const radius = Number(radiusSelect.value);
  statusMsg.textContent = `Searching for cafes within ${radius / 1000} km...`;

  if (userLayer) map.removeLayer(userLayer);
  userLayer = L.layerGroup([
    L.circle([coords.lat, coords.lng], {
      radius,
      color: "#0a84ff",
      fillColor: "#0a84ff",
      fillOpacity: 0.08,
      weight: 1,
    }),
    L.circleMarker([coords.lat, coords.lng], {
      radius: 8,
      fillColor: "#0a84ff",
      color: "#ffffff",
      weight: 2,
      fillOpacity: 1,
    }).bindPopup("You are here"),
  ]).addTo(map);

  const query = `
    [out:json][timeout:25];
    (
      node["amenity"="cafe"](around:${radius},${coords.lat},${coords.lng});
      way["amenity"="cafe"](around:${radius},${coords.lat},${coords.lng});
      relation["amenity"="cafe"](around:${radius},${coords.lat},${coords.lng});
    );
    out center;
  `;

  try {
    const response = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `data=${encodeURIComponent(query)}`,
    });

    if (!response.ok) throw new Error("Overpass API rate limit or network error.");

    const data = await response.json();
    const cafes = (data.elements || [])
      .map((el) => {
        const lat = el.lat ?? el.center?.lat;
        const lng = el.lon ?? el.center?.lon;
        const tags = el.tags || {};
        if (!lat || !lng) return null;

        return {
          id: el.id,
          name: tags.name || "Unnamed Cafe",
          lat,
          lng,
          address: formatAddress(tags),
          openingHours: tags.opening_hours || "",
          wifi: tags.internet_access === "wlan" || tags.internet_access === "yes",
          outdoor: tags.outdoor_seating === "yes",
          distance: calculateDistanceMeters(coords.lat, coords.lng, lat, lng),
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.distance - b.distance);

    if (cafes.length === 0) {
      cafeListEl.innerHTML = "";
      markersLayer.clearLayers();
      statusMsg.textContent = "No cafes found in this radius. Try expanding the distance.";
      return;
    }

    renderCafes(cafes);
    statusMsg.textContent = `Found ${cafes.length} cafes nearby.`;
  } catch (error) {
    console.error(error);
    statusMsg.textContent = "Unable to fetch cafes right now. Try again in a few seconds.";
  }
}

function handleFindCafes() {
  if (!navigator.geolocation) {
    statusMsg.textContent = "Geolocation is not supported by your browser.";
    return;
  }

  locateBtn.disabled = true;
  statusMsg.textContent = "Requesting your location...";

  navigator.geolocation.getCurrentPosition(
    async (position) => {
      lastKnownCoords = {
        lat: position.coords.latitude,
        lng: position.coords.longitude,
      };
      await searchNearbyCafes(lastKnownCoords);
      locateBtn.disabled = false;
    },
    () => {
      statusMsg.textContent = "Location access denied. Please allow location permissions.";
      locateBtn.disabled = false;
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

locateBtn.addEventListener("click", handleFindCafes);
radiusSelect.addEventListener("change", () => {
  if (lastKnownCoords) searchNearbyCafes(lastKnownCoords);
});
