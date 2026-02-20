/**
 * Backend API base URL. Set VITE_API_URL in .env (e.g. http://localhost:8000).
 */
const API_BASE = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

function getJson<T>(url: string, init?: RequestInit): Promise<T> {
	return fetch(url, { ...init, headers: { ...(init?.headers ?? {}) } }).then(
		async (res) => {
			if (!res.ok) {
				const text = await res.text();
				throw new Error(text || `HTTP ${res.status}`);
			}
			return res.json();
		},
	);
}

export interface ListDetectionsResponse {
	items: Array<{
		id: string;
		species: string;
		confidence: number;
		bbox: [number, number, number, number];
		timestamp: string;
		location: { lat: number; lon: number; name: string };
		imageUrl?: string;
	}>;
	total: number;
}

/** GET /api/detections - list detection history with optional filters */
export async function listDetections(params?: {
	species?: string | null;
	search?: string | null;
	limit?: number;
	offset?: number;
}): Promise<ListDetectionsResponse> {
	const sp = new URLSearchParams();
	if (params?.species != null && params.species !== "")
		sp.set("species", params.species);
	if (params?.search != null && params.search !== "")
		sp.set("search", params.search);
	if (params?.limit != null) sp.set("limit", String(params.limit));
	if (params?.offset != null) sp.set("offset", String(params.offset));
	const qs = sp.toString();
	const url = `${API_BASE}/api/detections${qs ? `?${qs}` : ""}`;
	return getJson<ListDetectionsResponse>(url);
}

/** POST /api/detections - upload image and run wildlife detection */
export async function createDetections(form: {
	image: File;
	location_name?: string | null;
	lat?: number | null;
	lon?: number | null;
}): Promise<{
	detections: ListDetectionsResponse["items"];
	timestamp: string;
	location: { lat: number; lon: number; name: string };
}> {
	const body = new FormData();
	body.append("image", form.image);
	if (form.location_name != null && form.location_name !== "") {
		body.append("location_name", form.location_name);
	}
	if (form.lat != null) body.append("lat", String(form.lat));
	if (form.lon != null) body.append("lon", String(form.lon));

	const res = await fetch(`${API_BASE}/api/detections`, {
		method: "POST",
		body,
	});
	if (!res.ok) {
		const text = await res.text();
		throw new Error(text || `HTTP ${res.status}`);
	}
	return res.json();
}

// --- Poaching Detection ---

export type PoachingStatus =
	| "Pending"
	| "Reviewed"
	| "Confirmed"
	| "False Positive";

export interface PoachingAlert {
	id: string;
	isSuspicious: boolean;
	confidence: number;
	alertSent: boolean;
	detectedObjects: string[];
	status: PoachingStatus;
	timestamp: string;
	location: { lat: number; lon: number; name: string };
	imageUrl?: string;
}

export interface ListPoachingAlertsResponse {
	items: PoachingAlert[];
	total: number;
}

/** GET /api/poaching/alerts - list poaching alerts with optional filters */
export async function listPoachingAlerts(params?: {
	status?: string | null;
	search?: string | null;
	limit?: number;
	offset?: number;
}): Promise<ListPoachingAlertsResponse> {
	const sp = new URLSearchParams();
	if (params?.status != null && params.status !== "")
		sp.set("status", params.status);
	if (params?.search != null && params.search !== "")
		sp.set("search", params.search);
	if (params?.limit != null) sp.set("limit", String(params.limit));
	if (params?.offset != null) sp.set("offset", String(params.offset));
	const qs = sp.toString();
	const url = `${API_BASE}/api/poaching/alerts${qs ? `?${qs}` : ""}`;
	return getJson<ListPoachingAlertsResponse>(url);
}

/** POST /api/poaching/analyze - upload image and run poaching detection */
export async function createPoachingAnalysis(form: {
	image: File;
	location_name?: string | null;
	lat?: number | null;
	lon?: number | null;
	confidence?: number | null;
}): Promise<PoachingAlert> {
	const body = new FormData();
	body.append("image", form.image);
	if (form.location_name != null && form.location_name !== "") {
		body.append("location_name", form.location_name);
	}
	if (form.lat != null) body.append("lat", String(form.lat));
	if (form.lon != null) body.append("lon", String(form.lon));
	if (form.confidence != null)
		body.append("confidence", String(form.confidence));

	const res = await fetch(`${API_BASE}/api/poaching/analyze`, {
		method: "POST",
		body,
	});
	if (!res.ok) {
		const text = await res.text();
		throw new Error(text || `HTTP ${res.status}`);
	}
	return res.json();
}

/** PATCH /api/poaching/alerts/{id} - update alert status */
export async function updatePoachingAlertStatus(
	alertId: string,
	status: PoachingStatus,
): Promise<PoachingAlert> {
	const res = await fetch(`${API_BASE}/api/poaching/alerts/${alertId}`, {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ status }),
	});
	if (!res.ok) {
		const text = await res.text();
		throw new Error(text || `HTTP ${res.status}`);
	}
	return res.json();
}

// --- Fire Prediction ---

export interface FirePredictionResponse {
	riskLevel: "Low" | "Medium" | "High" | "Critical";
	probability: number;
	forecast: { day: number; probability: number }[];
	recommendations: string;
	location: { lat: number; lon: number; name: string };
}

/** POST /api/fire/predict - predict fire risk from environmental conditions */
export async function predictFireRisk(params: {
	latitude: number;
	longitude: number;
	temperature: number;
	humidity: number;
	windSpeed: number;
	ndvi: number;
	month: string;
	location_name?: string | null;
}): Promise<FirePredictionResponse> {
	const body = new FormData();
	body.append("latitude", String(params.latitude));
	body.append("longitude", String(params.longitude));
	body.append("temperature", String(params.temperature));
	body.append("humidity", String(params.humidity));
	body.append("windSpeed", String(params.windSpeed));
	body.append("ndvi", String(params.ndvi));
	body.append("month", params.month);
	if (params.location_name != null && params.location_name !== "")
		body.append("location_name", params.location_name);

	const res = await fetch(`${API_BASE}/api/fire/predict`, {
		method: "POST",
		body,
	});
	if (!res.ok) {
		const text = await res.text();
		throw new Error(text || `HTTP ${res.status}`);
	}
	return res.json();
}

export interface FireHotspotItem {
	id: string;
	location: { lat: number; lon: number; name: string };
	riskLevel: "Low" | "Medium" | "High" | "Critical";
	probability: number;
	timestamp: string;
}

export interface ListFireHotspotsResponse {
	items: FireHotspotItem[];
	total: number;
}

/** GET /api/fire/hotspots - list saved fire hotspots (from predictions) */
export async function listFireHotspots(params?: {
	riskLevel?: string | null;
	limit?: number;
	offset?: number;
}): Promise<ListFireHotspotsResponse> {
	const sp = new URLSearchParams();
	if (params?.riskLevel != null && params.riskLevel !== "")
		sp.set("riskLevel", params.riskLevel);
	if (params?.limit != null) sp.set("limit", String(params.limit));
	if (params?.offset != null) sp.set("offset", String(params.offset));
	const qs = sp.toString();
	const url = `${API_BASE}/api/fire/hotspots${qs ? `?${qs}` : ""}`;
	return getJson<ListFireHotspotsResponse>(url);
}

// --- Habitat Suitability ---

export interface HabitatPredictionResponse {
	suitability: "High" | "Medium" | "Low";
	confidence: number;
	factors: {
		temperature: string;
		rainfall: string;
		elevation: string;
		forestCover: string;
		ndvi: string;
	};
	species: string;
	region: string;
}

/** POST /api/habitat/predict - predict habitat suitability (RandomForest from Colab) */
export async function predictHabitatSuitability(params: {
	species: string;
	region: string;
	temperature: number;
	rainfall: number;
	elevation: number;
	forestCover: number;
	ndvi: number;
}): Promise<HabitatPredictionResponse> {
	const body = new FormData();
	body.append("species", params.species);
	body.append("region", params.region);
	body.append("temperature", String(params.temperature));
	body.append("rainfall", String(params.rainfall));
	body.append("elevation", String(params.elevation));
	body.append("forestCover", String(params.forestCover));
	body.append("ndvi", String(params.ndvi));

	const res = await fetch(`${API_BASE}/api/habitat/predict`, {
		method: "POST",
		body,
	});
	if (!res.ok) {
		const text = await res.text();
		throw new Error(text || `HTTP ${res.status}`);
	}
	return res.json();
}

/** POST /api/fire/predict-image - predict wildfire risk from image (CNN) */
export async function predictFireRiskFromImage(form: {
	image: File;
	latitude?: number | null;
	longitude?: number | null;
	location_name?: string | null;
}): Promise<FirePredictionResponse> {
	const body = new FormData();
	body.append("image", form.image);
	if (form.latitude != null) body.append("latitude", String(form.latitude));
	if (form.longitude != null)
		body.append("longitude", String(form.longitude));
	if (form.location_name != null && form.location_name !== "")
		body.append("location_name", form.location_name);

	const res = await fetch(`${API_BASE}/api/fire/predict-image`, {
		method: "POST",
		body,
	});
	if (!res.ok) {
		const text = await res.text();
		throw new Error(text || `HTTP ${res.status}`);
	}
	return res.json();
}
