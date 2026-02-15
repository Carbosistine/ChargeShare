/**
 * ChargeShare Application Script
 * Separated Mobile and Desktop Logic
 */

// ==================== SHARED DATA & UTILS ====================

class StationManager {
    constructor() {
        this.stations = [
            { name: "School Canteen", lat: 12.667599141285237, lng: 123.88106065789424, distance: null },
            { name: "Library", lat: 12.667828642353323, lng: 123.88142728340732, distance: null },
            { name: "ICT Building", lat: 12.667455809209827, lng: 123.8816142627787, distance: null },
            { name: "CCB Building", lat: 12.66732476935383, lng: 123.8822385087018, distance: null }
        ];
    }

    getStations() {
        return this.stations;
    }

    calculateDistance(lat1, lng1, lat2, lng2) {
        const R = 6371e3; // Earth radius in meters
        const φ1 = lat1 * Math.PI / 180;
        const φ2 = lat2 * Math.PI / 180;
        const Δφ = (lat2 - lat1) * Math.PI / 180;
        const Δλ = (lng2 - lng1) * Math.PI / 180;

        const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
            Math.cos(φ1) * Math.cos(φ2) *
            Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

        return R * c;
    }

    sortStationsByDistance(userLat, userLng) {
        this.stations.forEach(station => {
            station.distance = this.calculateDistance(userLat, userLng, station.lat, station.lng);
        });
        return [...this.stations].sort((a, b) => a.distance - b.distance);
    }
}

// ==================== MOBILE CONTROLLER ====================

class MobileController {
    constructor(stationManager) {
        this.stationManager = stationManager;
        this.map = null;
        this.userMarker = null;
        this.qrScanner = null;
        this.isScanning = false;
        this.currentConnection = null;
    }

    init() {
        console.log("Initializing Mobile Controller...");
        this.initMap();
        this.setupEventListeners();
    }

    initMap() {
        const defaultLocation = [12.667599141285237, 123.88191589351497];
        this.map = L.map('map', { zoomControl: false }).setView(defaultLocation, 17);

        L.control.zoom({ position: 'bottomright' }).addTo(this.map);

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap contributors',
            maxZoom: 19
        }).addTo(this.map);

        // Add station markers
        this.stationManager.getStations().forEach(station => {
            L.marker([station.lat, station.lng])
                .addTo(this.map)
                .bindPopup(`<strong>${station.name}</strong><br>Charging Station Available`);
        });

        // Tap map to close drawers
        this.map.on('click', () => {
            this.closeAllDrawers();
        });
    }

    setupEventListeners() {
        // Navigation
        document.getElementById('findNavBtn')?.addEventListener('click', () => this.openDrawer('findDrawer'));
        document.getElementById('scanNavBtn')?.addEventListener('click', () => this.openDrawer('scanDrawer'));
        document.getElementById('statusNavBtn')?.addEventListener('click', () => this.openDrawer('statusDrawer'));

        // Drawer Close
        document.querySelectorAll('.close-drawer').forEach(btn => {
            btn.addEventListener('click', () => this.closeAllDrawers());
        });

        // Locate Me
        document.getElementById('locateMeBtn')?.addEventListener('click', () => this.locateUser());

        // Disconnect Button (Delegated or specific if exists)
        // Since button is dynamic, we'll handle it during render or use event delegation
        document.body.addEventListener('click', (e) => {
            if (e.target.closest('.disconnect-btn')) {
                this.disconnectPowerBank();
            }
        });

        // Swipe Gestures
        this.setupSwipeGestures();
    }

    setupSwipeGestures() {
        const drawers = document.querySelectorAll('.drawer');
        const threshold = 100; // Distance to trigger close

        drawers.forEach(drawer => {
            let startY = 0;
            let currentY = 0;
            let isDragging = false;

            const content = drawer.querySelector('.drawer-content');
            const header = drawer.querySelector('.drawer-header');

            drawer.addEventListener('touchstart', (e) => {
                // If drawer is not active, ignore
                if (!drawer.classList.contains('active')) return;

                const touch = e.touches[0];
                startY = touch.clientY;
                isDragging = false;

                // Stop any current transition
                drawer.style.transition = 'none';
            }, { passive: true });

            drawer.addEventListener('touchmove', (e) => {
                if (!drawer.classList.contains('active')) return;

                const touch = e.touches[0];
                currentY = touch.clientY;
                const deltaY = currentY - startY;

                // Logic:
                // 1. Header drag: Always move
                // 2. Content drag: Move only if scrolling UP (deltaY > 0) AND content at top

                const isHeader = header.contains(e.target) || e.target === header;
                const isContentAtTop = content ? content.scrollTop <= 0 : true;

                if (isHeader || (isContentAtTop && deltaY > 0)) {
                    if (deltaY > 0) { // Only allow dragging DOWN to close
                        isDragging = true;
                        drawer.style.transform = `translateY(${deltaY}px)`;
                    }
                }
            }, { passive: true });

            drawer.addEventListener('touchend', (e) => {
                if (!isDragging) {
                    drawer.style.transition = '';
                    return;
                }

                const deltaY = currentY - startY;
                drawer.style.transition = 'transform 0.3s ease';

                if (deltaY > threshold) {
                    this.closeAllDrawers();
                    setTimeout(() => {
                        drawer.style.transform = '';
                    }, 300); // 300ms matches transition
                } else {
                    drawer.style.transform = '';
                }

                isDragging = false;
            });
        });
    }

    openDrawer(drawerId) {
        this.closeAllDrawers(); // Close others first
        const drawer = document.getElementById(drawerId);
        if (drawer) {
            drawer.classList.add('active');

            // Update Nav State
            document.querySelectorAll('.nav-item').forEach(item => item.classList.remove('active'));
            if (drawerId === 'findDrawer') document.getElementById('findNavBtn').classList.add('active');
            if (drawerId === 'scanDrawer') {
                document.getElementById('scanNavBtn').classList.add('active');
                this.startScanner();
            }
            if (drawerId === 'statusDrawer') document.getElementById('statusNavBtn').classList.add('active');
        }
    }

    closeAllDrawers() {
        document.querySelectorAll('.drawer').forEach(drawer => drawer.classList.remove('active'));
        document.querySelectorAll('.nav-item').forEach(item => item.classList.remove('active'));
        this.stopScanner();
    }

    locateUser() {
        if (!navigator.geolocation) {
            alert('Geolocation is not supported by your browser.');
            return;
        }

        navigator.geolocation.getCurrentPosition(
            (position) => {
                const { latitude, longitude } = position.coords;
                const sortedStations = this.stationManager.sortStationsByDistance(latitude, longitude);

                // Update Map Bounds
                const bounds = L.latLngBounds();
                bounds.extend([latitude, longitude]);
                sortedStations.forEach(s => bounds.extend([s.lat, s.lng]));
                this.map.fitBounds(bounds, { padding: [50, 50] });

                // Update User Marker
                if (this.userMarker) {
                    this.userMarker.setLatLng([latitude, longitude]);
                } else {
                    const blueIcon = L.icon({
                        iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-blue.png',
                        shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
                        iconSize: [25, 41],
                        iconAnchor: [12, 41],
                        popupAnchor: [1, -34],
                        shadowSize: [41, 41]
                    });
                    this.userMarker = L.marker([latitude, longitude], { icon: blueIcon })
                        .addTo(this.map)
                        .bindPopup("You are here");
                }

                this.renderStationList(sortedStations);
            },
            () => alert('Unable to access your location.')
        );
    }

    renderStationList(stations) {
        const listContainer = document.getElementById('stationList');
        if (!listContainer) return;

        listContainer.innerHTML = '';
        stations.forEach((station, index) => {
            const distanceText = station.distance < 1000
                ? `${Math.round(station.distance)} meters`
                : `${(station.distance / 1000).toFixed(2)} km`;

            const item = document.createElement('div');
            item.className = 'station-item';
            item.innerHTML = `
                <div class="station-item-icon"><i class="fas fa-charging-station"></i></div>
                <div class="station-item-info">
                    <h3>${station.name}</h3>
                    <p>${distanceText} away${index === 0 ? ' (Nearest)' : ''}</p>
                </div>
            `;
            item.addEventListener('click', () => {
                this.map.setView([station.lat, station.lng], 18);
                this.closeAllDrawers();
            });
            listContainer.appendChild(item);
        });
    }

    async startScanner() {
        if (this.isScanning) return;

        try {
            this.qrScanner = new Html5Qrcode("qrReader");
            await this.qrScanner.start(
                { facingMode: "environment" },
                { fps: 10, qrbox: { width: 250, height: 250 } },
                (decodedText) => this.handleScan(decodedText),
                () => { }
            );
            this.isScanning = true;
        } catch (err) {
            console.error("Mobile Scanner Error:", err);
            alert("Camera access failed.");
        }
    }

    async stopScanner() {
        if (this.qrScanner && this.isScanning) {
            try {
                await this.qrScanner.stop();
                this.isScanning = false;
                this.qrScanner = null;
            } catch (err) {
                console.error("Error stopping mobile scanner:", err);
            }
        }
    }

    handleScan(decodedText) {
        this.stopScanner();
        try {
            const data = JSON.parse(decodedText);
            this.currentConnection = data;
            this.updateStatusUI(data);
            this.openDrawer('statusDrawer');
            alert(`Connected to ${data.station}`);
        } catch (e) {
            const data = { id: decodedText, station: "Unknown" };
            this.currentConnection = data;
            this.updateStatusUI(data);
            this.openDrawer('statusDrawer');
            alert(`Connected (ID: ${decodedText})`);
        }
    }

    updateStatusUI(data) {
        const container = document.getElementById('statusContainer');
        if (!container) return;

        if (data) {
            container.innerHTML = `
                <div class="status-icon"><i class="fas fa-plug-circle-check"></i></div>
                <h3>Connected</h3>
                <p>Power bank in use</p>
                <div class="status-details">
                    <div class="status-row"><span class="status-label">Station:</span><span class="status-value">${data.station}</span></div>
                    <div class="status-row"><span class="status-label">ID:</span><span class="status-value">${data.id}</span></div>
                    <div class="status-row"><span class="status-label">Status:</span><span class="status-value">Active</span></div>
                </div>
                <button class="disconnect-btn"><i class="fas fa-plug-circle-xmark"></i> Return Power Bank</button>
            `;
        } else {
            container.innerHTML = `
                <div class="status-icon"><i class="fas fa-plug-circle-xmark"></i></div>
                <h3>Not Connected</h3>
                <p>Scan a power bank QR code to get started</p>
            `;
        }
    }

    disconnectPowerBank() {
        if (confirm('Return power bank?')) {
            this.currentConnection = null;
            this.updateStatusUI(null);
            this.closeAllDrawers();
            alert('Power bank returned.');
        }
    }
}

// ==================== DESKTOP CONTROLLER ====================

class DesktopController {
    constructor(stationManager) {
        this.stationManager = stationManager;
        this.map = null;
        this.userMarker = null;
        this.qrScanner = null;
        this.isScanning = false;
        this.currentConnection = null;
    }

    init() {
        console.log("Initializing Desktop Controller...");
        this.initMap();
        this.setupEventListeners();
    }

    initMap() {
        const defaultLocation = [12.667599141285237, 123.88191589351497];
        this.map = L.map('desktopMap', { zoomControl: true }).setView(defaultLocation, 17);

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap contributors',
            maxZoom: 19
        }).addTo(this.map);

        this.stationManager.getStations().forEach((station, index) => {
            const marker = L.marker([station.lat, station.lng])
                .addTo(this.map)
                .bindPopup(`<strong>${station.name}</strong><br>Charging Station Available`);

            // Link marker click to sidebar card? Optional.
        });
    }

    setupEventListeners() {
        document.getElementById('desktopLocateBtn')?.addEventListener('click', () => this.locateUser());
        document.getElementById('desktopScanBtn')?.addEventListener('click', () => this.openScanModal());
        document.querySelector('.close-modal')?.addEventListener('click', () => this.closeScanModal());

        const modal = document.getElementById('desktopScanModal');
        modal?.addEventListener('click', (e) => {
            if (e.target === modal) this.closeScanModal();
        });

        // Station Cards Interaction
        document.querySelectorAll('.station-card').forEach((card) => {
            card.addEventListener('click', (e) => {
                const stationIdx = card.getAttribute('data-station');
                const station = this.stationManager.getStations()[stationIdx];
                if (station) {
                    this.map.setView([station.lat, station.lng], 18);
                    document.querySelectorAll('.station-card').forEach(c => c.classList.remove('active'));
                    card.classList.add('active');
                }
            });
        });

        // Disconnect Button Delegation
        document.getElementById('desktopStatus')?.addEventListener('click', (e) => {
            if (e.target.closest('.desktop-disconnect-btn')) {
                this.disconnectPowerBank();
            }
        });
    }

    locateUser() {
        if (!navigator.geolocation) return;

        navigator.geolocation.getCurrentPosition((position) => {
            const { latitude, longitude } = position.coords;
            const sortedStations = this.stationManager.sortStationsByDistance(latitude, longitude);

            const bounds = L.latLngBounds();
            bounds.extend([latitude, longitude]);
            sortedStations.forEach(s => bounds.extend([s.lat, s.lng]));
            this.map.fitBounds(bounds, { padding: [50, 50] });

            if (this.userMarker) {
                this.userMarker.setLatLng([latitude, longitude]);
            } else {
                const blueIcon = L.icon({
                    iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-blue.png',
                    shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
                    iconSize: [25, 41],
                    iconAnchor: [12, 41],
                    popupAnchor: [1, -34],
                    shadowSize: [41, 41]
                });
                this.userMarker = L.marker([latitude, longitude], { icon: blueIcon })
                    .addTo(this.map)
                    .bindPopup("You are here");
            }

            this.updateStationListDistances(sortedStations);
        });
    }

    updateStationListDistances(sortedStations) {
        const cards = document.querySelectorAll('.station-card');
        const allStations = this.stationManager.getStations();

        sortedStations.forEach((station, index) => {
            // Find the original index to update the correct card
            const originalIndex = allStations.findIndex(s => s.name === station.name);
            const card = cards[originalIndex];
            if (card) {
                const distText = station.distance < 1000
                    ? `${Math.round(station.distance)} meters`
                    : `${(station.distance / 1000).toFixed(2)} km`;

                const distEl = card.querySelector('.station-distance');
                if (distEl) distEl.textContent = `${distText} away${index === 0 ? ' (Nearest)' : ''}`;
            }
        });
    }

    openScanModal() {
        document.getElementById('desktopScanModal')?.classList.add('active');
        this.startScanner();
    }

    closeScanModal() {
        document.getElementById('desktopScanModal')?.classList.remove('active');
        this.stopScanner();
    }

    async startScanner() {
        if (this.isScanning) return;
        try {
            this.qrScanner = new Html5Qrcode("desktopQrReader");
            await this.qrScanner.start(
                { facingMode: "environment" },
                { fps: 10, qrbox: { width: 250, height: 250 } },
                (decodedText) => this.handleScan(decodedText),
                () => { }
            );
            this.isScanning = true;
        } catch (err) {
            console.error("Desktop Scanner Error:", err);
            alert("Camera access failed.");
        }
    }

    async stopScanner() {
        if (this.qrScanner && this.isScanning) {
            try {
                await this.qrScanner.stop();
                this.isScanning = false;
                this.qrScanner = null;
            } catch (err) {
                console.error("Error stopping desktop scanner:", err);
            }
        }
    }

    handleScan(decodedText) {
        this.closeScanModal(); // Stop scanner handled here
        try {
            const data = JSON.parse(decodedText);
            this.currentConnection = data;
            this.updateStatusUI(data);
            this.highlightStatus();
            alert(`Connected to ${data.station}`);
        } catch (e) {
            const data = { id: decodedText, station: "Unknown" };
            this.currentConnection = data;
            this.updateStatusUI(data);
            this.highlightStatus();
            alert(`Connected (ID: ${decodedText})`);
        }
    }

    updateStatusUI(data) {
        const container = document.getElementById('desktopStatus');
        if (!container) return;

        if (data) {
            container.innerHTML = `
                <div class="status-badge connected">
                    <i class="fas fa-plug-circle-check"></i> <span>Connected</span>
                </div>
                <div class="connection-details">
                    <div class="detail-row"><span class="detail-label">Station:</span><span class="detail-value">${data.station}</span></div>
                    <div class="detail-row"><span class="detail-label">ID:</span><span class="detail-value">${data.id}</span></div>
                    <div class="detail-row"><span class="detail-label">Status:</span><span class="detail-value">Active</span></div>
                </div>
                <button class="desktop-disconnect-btn"><i class="fas fa-plug-circle-xmark"></i> Return Power Bank</button>
            `;
        } else {
            container.innerHTML = `
                <div class="status-badge disconnected">
                    <i class="fas fa-plug-circle-xmark"></i> <span>Not Connected</span>
                </div>
            `;
        }
    }

    highlightStatus() {
        const section = document.getElementById('desktopStatusSection');
        if (section) {
            section.scrollIntoView({ behavior: 'smooth', block: 'center' });
            const statusBox = document.getElementById('desktopStatus');
            if (statusBox) {
                statusBox.style.transition = 'background-color 0.5s';
                statusBox.style.backgroundColor = '#e3f2fd';
                setTimeout(() => statusBox.style.backgroundColor = '', 2000);
            }
        }
    }

    disconnectPowerBank() {
        if (confirm('Return power bank?')) {
            this.currentConnection = null;
            this.updateStatusUI(null);
            alert('Power bank returned.');
        }
    }
}

// ==================== INITIALIZATION ====================

document.addEventListener('DOMContentLoaded', () => {
    const stationsManager = new StationManager();
    const isMobile = window.innerWidth < 768;

    // In a real usage scenario where user might resize, we might want to listen to resize events.
    // However, usually these apps are loaded effectively in one mode.
    // For safety, we will instantiate BOTH, but they will only act if their elements are visible/interactive
    // or we can just instantiate the relevant one.
    // Since the HTML contains elements for BOTH, let's instantiate BOTH to be safe, so if user resizes, it might still work 
    // partially, or we could strict reload. 

    // Better approach matching the previous logic: Initialize based on current width.
    // But duplicate IDs are not allowed in HTML5. The HTML provided has unique IDs for mobile vs desktop logic 
    // (e.g. desktopLocateBtn vs locateMeBtn). So we can run both controllers side-by-side.

    const mobileController = new MobileController(stationsManager);
    const desktopController = new DesktopController(stationsManager);

    if (isMobile) {
        mobileController.init();
    } else {
        desktopController.init();
    }

    // Optional: Handle Resize?
    let lastWidth = window.innerWidth;
    window.addEventListener('resize', () => {
        const newWidth = window.innerWidth;
        const newIsMobile = newWidth < 768;
        const wasMobile = lastWidth < 768;

        if (newIsMobile !== wasMobile) {
            location.reload(); // Simplest way to switch modes cleanly
        }
        lastWidth = newWidth;
    });
});