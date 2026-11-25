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
        // Ψάχνουμε για πάρκα, δάση ή χώρους πρασίνου
        queryFilter = `
            node["leisure"="park"](around:3000, ${lat}, ${lon});
            way["leisure"="park"](around:3000, ${lat}, ${lon});
            node["landuse"="grass"](around:3000, ${lat}, ${lon});
        `;
    } else if (mood === 'history') {
        // Ψάχνουμε για ιστορικά σημεία ή μνημεία
        queryFilter = `
            node["historic"](around:3000, ${lat}, ${lon});
            way["historic"](around:3000, ${lat}, ${lon});
            node["tourism"="attraction"](around:3000, ${lat}, ${lon});
        `;
    } else {
        // Cozy / Cafes
        queryFilter = `
            node["amenity"="cafe"](around:3000, ${lat}, ${lon});
            node["amenity"="restaurant"](around:3000, ${lat}, ${lon});
        `;
    }

    const query = `
        [out:json][timeout:25];
        (${queryFilter});
        out body;
        >;
        out skel qt;
    `;

    const url = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`;

    try {
        console.log('Αποστολή ευέλικτου αιτήματος στο Overpass API...');
        const response = await fetch(url);
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        const data = await response.json();
        console.log(`Βρέθηκαν ${data.elements.length} σημεία!`, data.elements);
        return data.elements;
    } catch (error) {
        console.error('Σφάλμα κατά την ανάκτηση των POIs:', error);
        alert('Ο server του Overpass είναι προσωρινά φορτωμένος. Δοκίμασε ξανά σε λίγο!');
        return [];
    }
}

// --- ΣΥΝΑΡΤΗΣΗ: Καθαρίζει και εμφανίζει τα markers στον χάρτη ---
let markersLayer = L.layerGroup().addTo(map); // Layer για να διαχειριζόμαστε τα pins

function displayPOIsOnMap(pois) {
    // Καθαρίζουμε τα παλιά markers αν υπήρχαν
    markersLayer.clearLayers();
    const bounds = [];

    pois.forEach((poi) => {
        const lat = poi.lat ?? poi.center?.lat;
        const lon = poi.lon ?? poi.center?.lon;

        if (typeof lat === 'number' && typeof lon === 'number') {
            const tags = poi.tags || {};
            const name = tags.name || tags['name:el'] || 'Σημείο Ενδιαφέροντος';
            const address = formatAddress(tags);
            
            // Δημιουργία marker στο Leaflet
            const marker = L.marker([lat, lon]).addTo(markersLayer);            
            // Προσθήκη popup με το όνομα όταν ο χρήστης κάνει κλικ στο pin
            marker.bindPopup(`
                <div style="min-width: 170px;">
                    <b>${name}</b><br>
                    <span>📍 ${address}</span>
                </div>
            `);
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