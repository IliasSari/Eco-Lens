// 1. Αρχική τοποθεσία & αρχικοποίηση χάρτη
const DEFAULT_LOCATION = {
    lat: 40.6401,
    lon: 22.9444,
    name: 'Θεσσαλονίκη'
};

let selectedLocation = { ...DEFAULT_LOCATION };
let selectionRequestId = 0;

const map = L.map('map').setView([selectedLocation.lat, selectedLocation.lon], 14);

L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19
}).addTo(map);

// Layers
const markersLayer = L.layerGroup().addTo(map);

const locationIcon = L.divIcon({
    className: '',
    html: '<div class="selected-location-pin"></div>',
    iconSize: [18, 18],
    iconAnchor: [9, 9]
});

const locationMarker = L.marker([selectedLocation.lat, selectedLocation.lon], {
    icon: locationIcon,
    draggable: true
}).addTo(map);

locationMarker.bindTooltip('Αφετηρία αναζήτησης (σύρε με για μετακίνηση)');

const searchCircle = L.circle([selectedLocation.lat, selectedLocation.lon], {
    radius: getSearchRadius(document.getElementById('time-select').value),
    color: '#27ae60',
    weight: 1.5,
    fillColor: '#27ae60',
    fillOpacity: 0.08
}).addTo(map);

// Στοιχεία UI
const locationInput = document.getElementById('location-input');
const searchLocationBtn = document.getElementById('search-location-btn');
const locationResultsList = document.getElementById('location-results');
const locateMeBtn = document.getElementById('locate-me-btn');
const selectedLocationText = document.getElementById('selected-location-text');
const moodSelect = document.getElementById('mood-select');
const timeSelect = document.getElementById('time-select');
const generateBtn = document.getElementById('generate-btn');
const statusMessage = document.getElementById('status-message');

// --- Βοηθητικές συναρτήσεις UI ---
function setStatus(message, type = 'info') {
    statusMessage.textContent = message;
    statusMessage.className = `status-${type}`;
}

function getSearchRadius(minutes) {
    const mapRadius = {
        '30': 1200,
        '60': 2000,
        '120': 3000
    };
    return mapRadius[String(minutes)] || 2000;
}

function updateSelectedLocationText(name) {
    selectedLocationText.textContent = 'Επιλεγμένη: ';
    const strong = document.createElement('strong');
    strong.textContent = name;
    selectedLocationText.appendChild(strong);
}

function clearLocationResults() {
    locationResultsList.textContent = '';
    locationResultsList.hidden = true;
}

function formatShortPlaceName(displayName) {
    if (!displayName) return 'Επιλεγμένο σημείο';
    const parts = displayName.split(',').map(p => p.trim()).filter(Boolean);
    return parts.slice(0, 2).join(', ');
}

function setSelectedLocation(lat, lon, name, moveMap = true) {
    selectedLocation = { lat, lon, name };
    locationMarker.setLatLng([lat, lon]);
    searchCircle.setLatLng([lat, lon]);
    searchCircle.setRadius(getSearchRadius(timeSelect.value));
    updateSelectedLocationText(name);
    clearLocationResults();

    if (moveMap) {
        map.setView([lat, lon], Math.max(map.getZoom(), 14));
    }
}

// --- Geocoding (Nominatim / OpenStreetMap) ---
async function searchLocation(query) {
    const trimmed = query.trim();
    if (!trimmed) {
        setStatus('Πληκτρολόγησε μια πόλη, περιοχή ή διεύθυνση.', 'error');
        return;
    }

    searchLocationBtn.disabled = true;
    clearLocationResults();
    setStatus(`Αναζήτηση τοποθεσίας «${trimmed}»...`, 'info');

    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&accept-language=el,en&q=${encodeURIComponent(trimmed)}`;

    try {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        const results = await response.json();
        if (!results.length) {
            setStatus(`Δεν βρέθηκε τοποθεσία για «${trimmed}». Δοκίμασε πιο γενικό όνομα.`, 'error');
            return;
        }

        if (results.length === 1) {
            const place = results[0];
            const lat = Number(place.lat);
            const lon = Number(place.lon);
            const shortName = formatShortPlaceName(place.display_name);
            selectionRequestId++;
            setSelectedLocation(lat, lon, shortName, true);
            setStatus(`Ορίστηκε η τοποθεσία: ${shortName}.`, 'success');
            return;
        }

        // Αν υπάρχουν πολλαπλά αποτελέσματα, δείξε λίστα επιλογής
        results.forEach(place => {
            const li = document.createElement('li');
            li.textContent = place.display_name;
            li.addEventListener('click', () => {
                const lat = Number(place.lat);
                const lon = Number(place.lon);
                const shortName = formatShortPlaceName(place.display_name);
                selectionRequestId++;
                setSelectedLocation(lat, lon, shortName, true);
                locationInput.value = shortName;
                setStatus(`Ορίστηκε η τοποθεσία: ${shortName}.`, 'success');
            });
            locationResultsList.appendChild(li);
        });

        locationResultsList.hidden = false;
        setStatus(`Βρέθηκαν ${results.length} επιλογές. Διάλεξε από τη λίστα.`, 'info');
    } catch (error) {
        console.error('Σφάλμα geocoding:', error);
        setStatus('Αδυναμία σύνδεσης με την υπηρεσία αναζήτησης τοποθεσίας.', 'error');
    } finally {
        searchLocationBtn.disabled = false;
    }
}

async function reverseGeocode(lat, lon) {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&accept-language=el,en&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`;
    try {
        const response = await fetch(url);
        if (!response.ok) return null;
        const data = await response.json();
        return data.display_name ? formatShortPlaceName(data.display_name) : null;
    } catch {
        return null;
    }
}

async function selectLocationFromCoords(lat, lon, moveMap = false) {
    const requestId = ++selectionRequestId;
    const coordsLabel = `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
    setSelectedLocation(lat, lon, coordsLabel, moveMap);
    setStatus('Εντοπισμός ονόματος περιοχής...', 'info');

    const placeName = await reverseGeocode(lat, lon);
    if (requestId !== selectionRequestId) return; // Έχει γίνει νεότερη επιλογή

    if (placeName) {
        selectedLocation.name = placeName;
        updateSelectedLocationText(placeName);
        setStatus(`Ορίστηκε η τοποθεσία: ${placeName}.`, 'success');
    } else {
        setStatus(`Ορίστηκε σημείο στις συντεταγμένες ${coordsLabel}.`, 'success');
    }
}

// --- Overpass API: Ανάκτηση Points of Interest ---
async function fetchPOIs(lat, lon, mood, radius) {
    let queryFilter = '';

    if (mood === 'nature') {
        queryFilter = `
            node["leisure"="park"](around:${radius}, ${lat}, ${lon});
            way["leisure"="park"](around:${radius}, ${lat}, ${lon});
            node["landuse"="grass"](around:${radius}, ${lat}, ${lon});
        `;
    } else if (mood === 'history') {
        queryFilter = `
            node["historic"](around:${radius}, ${lat}, ${lon});
            way["historic"](around:${radius}, ${lat}, ${lon});
            node["tourism"="attraction"](around:${radius}, ${lat}, ${lon});
        `;
    } else {
        queryFilter = `
            node["amenity"="cafe"](around:${radius}, ${lat}, ${lon});
            node["amenity"="restaurant"](around:${radius}, ${lat}, ${lon});
        `;
    }

    const query = `
        [out:json][timeout:25];
        (${queryFilter});
        out center;
    `;

    const url = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`;

    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    return data.elements || [];
}

// --- Εμφάνιση POIs στον χάρτη ---
function createPopupContent(name, subtitle) {
    const container = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = name;
    container.appendChild(title);
    container.appendChild(document.createElement('br'));
    const sub = document.createElement('span');
    sub.textContent = subtitle;
    container.appendChild(sub);
    return container;
}

function displayPOIsOnMap(pois) {
    markersLayer.clearLayers();
    let renderedCount = 0;

    pois.forEach(poi => {
        const lat = poi.lat ?? poi.center?.lat ?? null;
        const lon = poi.lon ?? poi.center?.lon ?? null;

        if (lat === null || lon === null) return;

        const name = poi.tags?.name || 'Σημείο Ενδιαφέροντος';
        const marker = L.marker([lat, lon]).addTo(markersLayer);
        marker.bindPopup(createPopupContent(name, 'EcoLens Micro-Adventure'));
        renderedCount++;
    });

    return renderedCount;
}

// --- Event Listeners ---

// Αναζήτηση με κουμπί ή Enter
searchLocationBtn.addEventListener('click', () => searchLocation(locationInput.value));
locationInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        e.preventDefault();
        searchLocation(locationInput.value);
    }
});

// Επιλογή τοποθεσίας με κλικ στον χάρτη
map.on('click', (e) => {
    selectLocationFromCoords(e.latlng.lat, e.latlng.lng, false);
});

// Μετακίνηση της αφετηρίας με drag & drop
locationMarker.on('dragend', (e) => {
    const pos = e.target.getLatLng();
    selectLocationFromCoords(pos.lat, pos.lng, false);
});

// Χρήση τρέχουσας τοποθεσίας (GPS)
locateMeBtn.addEventListener('click', () => {
    if (!navigator.geolocation) {
        setStatus('Ο browser δεν υποστηρίζει εντοπισμό τοποθεσίας.', 'error');
        return;
    }

    locateMeBtn.disabled = true;
    setStatus('Αναζήτηση τρέχουσας τοποθεσίας...', 'info');

    navigator.geolocation.getCurrentPosition(
        async (position) => {
            locateMeBtn.disabled = false;
            await selectLocationFromCoords(
                position.coords.latitude,
                position.coords.longitude,
                true
            );
        },
        (error) => {
            locateMeBtn.disabled = false;
            if (error.code === error.PERMISSION_DENIED) {
                setStatus('Απορρίφθηκε η άδεια τοποθεσίας. Αναζήτησε πόλη ή κάνε κλικ στον χάρτη.', 'error');
            } else {
                setStatus('Δεν ήταν δυνατός ο εντοπισμός της τοποθεσίας σου.', 'error');
            }
        },
        { enableHighAccuracy: true, timeout: 10000 }
    );
});

// Ζωντανή αλλαγή ακτίνας στον χάρτη όταν αλλάζει ο διαθέσιμος χρόνος
timeSelect.addEventListener('change', () => {
    searchCircle.setRadius(getSearchRadius(timeSelect.value));
});

// Δημιουργία διαδρομής / αναζήτηση δραστηριοτήτων
generateBtn.addEventListener('click', async () => {
    const selectedMood = moodSelect.value;
    const selectedTime = timeSelect.value;
    const radius = getSearchRadius(selectedTime);

    generateBtn.disabled = true;
    setStatus(`Αναζήτηση σημείων κοντά σε: ${selectedLocation.name}...`, 'info');

    try {
        const pois = await fetchPOIs(selectedLocation.lat, selectedLocation.lon, selectedMood, radius);
        const count = displayPOIsOnMap(pois);

        if (count === 0) {
            setStatus('Δεν βρέθηκαν σημεία για αυτή τη διάθεση σε αυτή την περιοχή.', 'error');
        } else {
            setStatus(`Βρέθηκαν ${count} σημεία κοντά σε: ${selectedLocation.name}!`, 'success');
        }
    } catch (error) {
        console.error('Σφάλμα κατά την ανάκτηση των POIs:', error);
        setStatus('Ο server του Overpass είναι προσωρινά φορτωμένος. Δοκίμασε ξανά σε λίγο.', 'error');
    } finally {
        generateBtn.disabled = false;
    }
});