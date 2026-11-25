// 1. Αρχικοποίηση του χάρτη (συντεταγμένες: [πλάτος, μήκος], επίπεδο zoom: 14)
const map = L.map('map').setView([40.6401, 22.9444], 14);

// 2. Προσθήκη του οπτικού χάρτη (OpenStreetMap)
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19
}).addTo(map);


// --- ΣΥΝΑΡΤΗΣΗ: Φέρνει Points of Interest (POIs) από το Overpass API ---
async function fetchPOIs(lat, lon, mood) {
    let queryFilter = '';

    if (mood === 'nature') {
        queryFilter = `
            node["leisure"="park"]["name"](around:1500, ${lat}, ${lon});
            way["leisure"="park"]["name"](around:1500, ${lat}, ${lon});
            node["leisure"="garden"]["name"](around:1500, ${lat}, ${lon});
        `;
    } else if (mood === 'history') {
        queryFilter = `
            node["historic"]["name"](around:1500, ${lat}, ${lon});
            way["historic"]["name"](around:1500, ${lat}, ${lon});
            node["tourism"="museum"]["name"](around:1500, ${lat}, ${lon});
        `;
    } else {
        // Cozy / Cafes (όχι αμέτρητα εστιατόρια, μόνο επιλεγμένα καφέ/βιβλιοκαφέ)
        queryFilter = `
            node["amenity"="cafe"]["name"](around:1000, ${lat}, ${lon});
        `;
    }

    const query = `
        [out:json][timeout:25];
        (${queryFilter});
        out center body;
    `;

    const url = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`;

    try {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const data = await response.json();
        return data.elements || [];
    } catch (error) {
        console.error('Σφάλμα κατά την ανάκτηση των POIs:', error);
        alert('Ο server του Overpass είναι προσωρινά φορτωμένος. Δοκίμασε ξανά σε λίγο!');
        return [];
    }
}

// --- ΣΥΝΑΡΤΗΣΗ: Καθαρίζει και εμφανίζει τα markers στον χάρτη ---
let markersLayer = L.layerGroup().addTo(map); // Layer για να διαχειριζόμαστε τα pins


function curatePOIs(pois, maxResults = 6) {
    const seenNames = new Set();

    const scored = pois
        .map((poi) => {
            const lat = poi.lat ?? poi.center?.lat;
            const lon = poi.lon ?? poi.center?.lon;
            const tags = poi.tags || {};
            const name = (tags['name:el'] || tags.name || '').trim();

            if (!name || typeof lat !== 'number' || typeof lon !== 'number') {
                return null;
            }

            // Αποφυγή διπλότυπων ονομάτων
            const normalizedName = name.toLowerCase();
            if (seenNames.has(normalizedName)) {
                return null;
            }
            seenNames.add(normalizedName);

            // Βαθμολογία ποιότητας πληροφοριών (όσο πιο πλήρες το POI, τόσο πιο ψηλά)
            let score = 1;
            if (tags['addr:street']) score += 3;
            if (tags['addr:housenumber']) score += 1;
            if (tags.opening_hours) score += 2;
            if (tags.website || tags['contact:website']) score += 2;
            if (tags.description || tags['description:el'] || tags.wikipedia) score += 3;
            if (tags.outdoor_seating === 'yes') score += 1;

            return { poi, score };
        })
        .filter(Boolean)
        .sort((a, b) => b.score - a.score);

    return scored.slice(0, maxResults).map((item) => item.poi);
}


function displayPOIsOnMap(pois) {
    markersLayer.clearLayers();
    const bounds = [];

    pois.forEach((poi) => {
        const lat = poi.lat ?? poi.center?.lat;
        const lon = poi.lon ?? poi.center?.lon;

        if (typeof lat === 'number' && typeof lon === 'number') {
            const tags = poi.tags || {};
            const name = tags.name || tags['name:el'] || 'Σημείο Ενδιαφέροντος';
            const address = formatAddress(tags);
            const hasDirectAddress = Boolean(tags['addr:street'] || tags['addr:place']);

            const marker = L.marker([lat, lon]).addTo(markersLayer);
            marker.bindPopup(`
                <div style="min-width: 170px;">
                    <b>${name}</b><br>
                    <span>📍 ${address}</span>
                </div>
            `);

            marker.on('popupopen', async () => {
                if (hasDirectAddress) return;

                marker.setPopupContent(`
                    <div style="min-width: 170px;">
                        <b>${name}</b><br>
                        <small>Αναζήτηση διεύθυνσης...</small>
                    </div>
                `);

                try {
                    const resolvedAddress = await fetchReverseGeocode(lat, lon);
                    marker.setPopupContent(`
                        <div style="min-width: 170px;">
                            <b>${name}</b><br>
                            <span>📍 ${resolvedAddress}</span>
                        </div>
                    `);
                } catch {
                    marker.setPopupContent(`
                        <div style="min-width: 170px;">
                            <b>${name}</b><br>
                            <span>📍 ${address}</span>
                        </div>
                    `);
                }
            });

            bounds.push([lat, lon]);
        }
    });
}
//ΒΟΗΘΗΤΙΚΗ ΣΥΝΑΡΤΗΣΗ Η ΟΠΟΙΑ ΔΙΑΒΑΖΕΙ ΤΑ addr:* ΠΕΔΙΑ ΤΟΥ ΣΗΜΕΙΟΥ, ΚΑΙ ΑΝ ΔΕΝ ΥΠΑΡΧΕΙ ΒΑΖΕΙ ΕΝΑ ΚΑΘΑΡΟ FALLBACK(ΟΤΙ ΔΕΝ ΕΧΕΙ ΚΑΤΑΧΩΡΗΘΕΙ ΔΙΕΥΘΥΝΣΗ ΚΛΠ) !!!SOS!!! ΠΡΙΝ ΤΗΝ ΣΥΝΑΡΤΗΣΗ displayPOIsOnMap

function formatAddress(tags = {}) {
    const street = tags['addr:street'] || tags['addr:place'] || '';
    const houseNumber = tags['addr:housenumber'] || '';
    const suburb = tags['addr:suburb'] || tags['addr:neighbourhood'] || '';
    const city = tags['addr:city'] || '';

    const streetLine = [street, houseNumber].filter(Boolean).join(' ').trim();
    const areaLine = [suburb, city].filter(Boolean).join(', ').trim();
    const fullAddress = [streetLine, areaLine].filter(Boolean).join(', ').trim();

    if (fullAddress) {
        return fullAddress;
    }

    // Αν δεν υπάρχει διεύθυνση στο OSM, μπορούμε να δείξουμε κατηγορία ή ένδειξη
    const category = tags.leisure || tags.historic || tags.amenity || tags.tourism;
    return category
        ? `Δεν υπάρχει καταχωρημένη διεύθυνση (${category})`
        : 'Δεν υπάρχει καταχωρημένη διεύθυνση';
}
// --- 3. Διαχείριση κλικ στο κουμπί δημιουργίας διαδρομής ---
document.getElementById('generate-btn').addEventListener('click', async () => {
    const selectedMood = document.getElementById('mood-select').value;
    const selectedTime = document.getElementById('time-select').value;

    const currentLat = 40.6401;
    const currentLon = 22.9444;

    console.log(`Ο AI Agent ξεκινάει! Διάθεση: ${selectedMood}, Χρόνος: ${selectedTime} min`);

    // Φέρνουμε τα σημεία από το Overpass API
    const pois = await fetchPOIs(currentLat, currentLon, selectedMood);
    
    // Εμφανίζουμε τα σημεία στον χάρτη!
    displayPOIsOnMap(pois);

    alert(`Επιτυχία! Βρέθηκαν και σχεδιάστηκαν ${pois.length} σημεία στον χάρτη.`);
});


const addressCache = new Map();

async function fetchReverseGeocode(lat, lon) {
    const key = `${lat.toFixed(5)},${lon.toFixed(5)}`;
    if (addressCache.has(key)) {
        return addressCache.get(key);
    }

    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&accept-language=el`;
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Nominatim error: ${response.status}`);
    }

    const data = await response.json();
    const road = data.address?.road || '';
    const houseNumber = data.address?.house_number || '';
    const suburb = data.address?.suburb || data.address?.city_district || '';
    const city = data.address?.city || data.address?.town || '';

    const formatted =
        [ [road, houseNumber].filter(Boolean).join(' '), [suburb, city].filter(Boolean).join(', ') ]
            .filter(Boolean)
            .join(', ') || data.display_name || 'Δεν βρέθηκε διεύθυνση';

    addressCache.set(key, formatted);
    return formatted;
}