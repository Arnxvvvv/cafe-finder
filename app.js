const locateBtn = document.getElementById("locate-btn");
const radiusSelect = document.getElementById("radius-select");
const searchInput = document.getElementById("search-input");
const filterWifiBtn = document.getElementById("filter-wifi");
const filterOutdoorBtn = document.getElementById("filter-outdoor");
const filterSavedBtn = document.getElementById("filter-saved");
const statusMsg = document.getElementById("status-msg");
const cafeListEl = document.getElementById("cafe-list");

const STORAGE_KEY = "cafe_finder_saved_ids";

let lastKnownCoords = null;
let userLayer = null;
let allCafes = [];
let savedIds = new Set(JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]"));

const filters = {
  query: "",
  wifi: false,
  outdoor: false,
  saved: false,
};

const map = L.map("map", { zoomControl: true }).setView([18.5204, 73.8567], 13);

L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; CARTO',
  subdomains: "abcd",
  maxZoom: 19,
}).addTo(map);

const markersLayer = L.layerGroup().addTo(map);

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (char) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[char];
  });
}

function saveFavoritesToStorage() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify([...savedIds]));
}

function toggleFavorite(cafeId) {
  const key = String(cafeId);
  if (savedIds.has(key)) {
    savedIds.delete(key);
  } else {
    savedIds.add(key);
  }
  saveFavoritesToStorage();
  applyFilters(false);
}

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

function renderCafes(cafes, fitMapBounds = true) {
  cafeListEl.innerHTML = "";
  markersLayer.clearLayers();

  if (!lastKnownCoords) return;

  const bounds = L.latLngBounds([[lastKnownCoords.lat, lastKnownCoords.lng]]);

  cafes.forEach((cafe, index) => {
    const isSaved = savedIds.has(String(cafe.id));
    const directionsUrl = `https://www.openstreetmap.org/directions?from=${lastKnownCoords.lat},${lastKnownCoords.lng}&to=${cafe.lat},${cafe.lng}`;

    const marker = L.circleMarker([cafe.lat, cafe.lng], {
      radius: 8,
      fillColor: isSaved ? "#ffd60a" : "#ff9f0a",
      color: "#ffffff",
      weight: 2,
      opacity: 1,
      fillOpacity: 0.95,
    }).addTo(markersLayer);

    marker.bindPopup(`
      <div class="popup-card">
        <h3>${escapeHtml(cafe.name)}</h3>
        <p>${formatDistance(cafe.distance)} away • ${escapeHtml(cafe.address)}</p>
        ${cafe.openingHours ? `<p>Hours: ${escapeHtml(cafe.openingHours)}</p>` : ""}
        <a href="${directionsUrl}" target="_blank" rel="noopener">Get Directions →</a>
      </div>
    `);

    marker.on("click", () => setActiveCard(index));
    bounds.extend([cafe.lat, cafe.lng]);

    const tagsHtml = [
      cafe.openingHours ? `<span class="tag">${escapeHtml(cafe.openingHours)}</span>` : "",
      cafe.wifi ? `<span class="tag">Wi-Fi</span>` : "",
      cafe.outdoor ? `<span class="tag">Outdoor Seating</span>` : "",
    ]
      .filter(Boolean)
      .join("");

    const li = document.createElement("li");
    li.className = "cafe-card";
    li.innerHTML = `
      <div class="cafe-card-header">
        <span class="cafe-name">${escapeHtml(cafe.name)}</span>
        <div class="cafe-actions">
          <span class="cafe-distance">${formatDistance(cafe.distance)}</span>
          <button
            type="button"
            class="fav-btn ${isSaved ? "saved" : ""}"
            title="${isSaved ? "Remove from saved" : "Save cafe"}"
            aria-label="Save cafe"
          >${isSaved ? "★" : "☆"}</button>
        </div>
      </div>
      <p class="cafe-meta">${escapeHtml(cafe.address)}</p>
      ${tagsHtml ? `<div class="cafe-tags">${tagsHtml}</div>` : ""}
      <a class="cafe-link" href="${directionsUrl}" target="_blank" rel="noopener">Directions →</a>
    `;

    li.querySelector(".fav-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      toggleFavorite(cafe.id);
    });

    li.addEventListener("click", (e) => {
      if (e.target.tagName === "A") return;
      focusCafe(cafe, marker, index);
    });

    cafeListEl.appendChild(li);
  });

  if (fitMapBounds && cafes.length > 0) {
    map.fitBounds(bounds, { padding: [40, 40] });
  }
}

function applyFilters(fitMapBounds = false) {
  if (allCafes.length === 0) return;

  const filtered = allCafes.filter((cafe) => {
    if (filters.wifi && !cafe.wifi) return false;
    if (filters.outdoor && !cafe.outdoor) return false;
    if (filters.saved && !savedIds.has(String(cafe.id))) return false;
    if (filters.query) {
      const q = filters.query.toLowerCase();
      const matchesName = cafe.name.toLowerCase().includes(q);
      const matchesAddress = cafe.address.toLowerCase().includes(q);
      if (!matchesName && !matchesAddress) return false;
    }
    return true;
  });

  renderCafes(filtered, fitMapBounds);

  if (filtered.length === allCafes.length) {
    statusMsg.textContent = `Found ${allCafes.length} cafes nearby.`;
  } else {
    statusMsg.textContent = `Showing ${filtered.length} of ${allCafes.length} cafes.`;
  }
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
    allCafes = (data.elements || [])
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

    if (allCafes.length === 0) {
      cafeListEl.innerHTML = "";
      markersLayer.clearLayers();
      statusMsg.textContent = "No cafes found in this radius. Try expanding the distance.";
      return;
    }

    applyFilters(true);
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

searchInput.addEventListener("input", (e) => {
  filters.query = e.target.value.trim();
  applyFilters(false);
});

filterWifiBtn.addEventListener("click", () => {
  filters.wifi = !filters.wifi;
  filterWifiBtn.classList.toggle("active", filters.wifi);
  applyFilters(false);
});

filterOutdoorBtn.addEventListener("click", () => {
  filters.outdoor = !filters.outdoor;
  filterOutdoorBtn.classList.toggle("active", filters.outdoor);
  applyFilters(false);
});

filterSavedBtn.addEventListener("click", () => {
  filters.saved = !filters.saved;
  filterSavedBtn.classList.toggle("active", filters.saved);
  applyFilters(false);
});
