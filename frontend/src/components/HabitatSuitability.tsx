import { useState, useEffect, useRef } from 'react';
import { Map, Thermometer, CloudRain, Mountain, Trees, Leaf, Target, MapPin, Sparkles } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ResultsCard } from '@/components/shared/ResultsCard';
import { LoadingSpinner } from '@/components/shared/LoadingSpinner';
import { AlertBadge } from '@/components/shared/AlertBadge';
import { predictHabitatSuitability } from '@/lib/api';
import { toast } from '@/hooks/use-toast';
import type { HabitatPrediction } from '@/types';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import L from 'leaflet';

const SPECIES_LIST = ['Tiger', 'Elephant', 'Lion', 'Leopard', 'Deer', 'Bear', 'Wolf', 'Fox', 'Hare', 'Boar'];
const REGIONS = [
  'Himalayas', 'Western Ghats', 'Northeast', 'Dry Forests',
  'Central India', 'Sundarbans', 'Ranthambore', 'Kaziranga',
];

const SPECIES_DEFAULTS: Record<string, { temperature: number; rainfall: number; elevation: number; forestCover: number; ndvi: number }> = {
  Tiger: { temperature: 27, rainfall: 1800, elevation: 400, forestCover: 70, ndvi: 0.65 },
  Elephant: { temperature: 27, rainfall: 2000, elevation: 300, forestCover: 60, ndvi: 0.60 },
  Lion: { temperature: 30, rainfall: 600, elevation: 400, forestCover: 25, ndvi: 0.30 },
  Leopard: { temperature: 26, rainfall: 1200, elevation: 800, forestCover: 55, ndvi: 0.55 },
  Bear: { temperature: 15, rainfall: 1500, elevation: 2000, forestCover: 70, ndvi: 0.60 },
  Wolf: { temperature: 12, rainfall: 900, elevation: 1500, forestCover: 40, ndvi: 0.40 },
  Deer: { temperature: 21, rainfall: 1200, elevation: 600, forestCover: 50, ndvi: 0.50 },
  Fox: { temperature: 20, rainfall: 800, elevation: 800, forestCover: 30, ndvi: 0.35 },
  Hare: { temperature: 17, rainfall: 700, elevation: 700, forestCover: 20, ndvi: 0.30 },
  Boar: { temperature: 22, rainfall: 1200, elevation: 500, forestCover: 45, ndvi: 0.45 },
};

const REGION_OVERRIDES: Record<string, Partial<{ temperature: number; rainfall: number; elevation: number; forestCover: number; ndvi: number }>> = {
  Himalayas: { temperature: 10, rainfall: 1200, elevation: 2500, forestCover: 55, ndvi: 0.50 },
  'Western Ghats': { temperature: 26, rainfall: 2500, elevation: 600, forestCover: 75, ndvi: 0.70 },
  Northeast: { temperature: 24, rainfall: 2200, elevation: 400, forestCover: 70, ndvi: 0.65 },
  'Dry Forests': { temperature: 32, rainfall: 700, elevation: 300, forestCover: 30, ndvi: 0.30 },
  'Central India': { temperature: 28, rainfall: 1100, elevation: 400, forestCover: 55, ndvi: 0.50 },
  Sundarbans: { temperature: 28, rainfall: 1800, elevation: 10, forestCover: 65, ndvi: 0.60 },
  Ranthambore: { temperature: 30, rainfall: 700, elevation: 350, forestCover: 40, ndvi: 0.40 },
  Kaziranga: { temperature: 25, rainfall: 2000, elevation: 80, forestCover: 65, ndvi: 0.60 },
};

function getPreset(species: string, region: string) {
  const sd = SPECIES_DEFAULTS[species] ?? SPECIES_DEFAULTS['Tiger'];
  const ro = REGION_OVERRIDES[region] ?? {};
  return {
    temperature: ro.temperature !== undefined ? Math.round((sd.temperature + ro.temperature) / 2) : sd.temperature,
    rainfall: ro.rainfall !== undefined ? Math.round((sd.rainfall + ro.rainfall) / 2) : sd.rainfall,
    elevation: ro.elevation !== undefined ? Math.round((sd.elevation + ro.elevation) / 2) : sd.elevation,
    forestCover: ro.forestCover !== undefined ? Math.round((sd.forestCover + ro.forestCover) / 2) : sd.forestCover,
    ndvi: ro.ndvi !== undefined ? Math.round(((sd.ndvi + ro.ndvi) / 2) * 100) / 100 : sd.ndvi,
  };
}

const INDIA_CENTER: L.LatLngExpression = [20.59, 78.96];
const INDIA_GEOJSON_URL =
  'https://gist.githubusercontent.com/jbrobst/56c13bbbf9d97d187fea01ca62ea5112/raw/e388c4cae20aa53cb5090210a42ebb9b765c0a36/india_states.geojson';

const REGION_DATA: Record<string, { center: [number, number]; species: string[]; suitability: string }> = {
  Himalayas: { center: [30.5, 79.0], species: ['Bear', 'Wolf', 'Deer'], suitability: 'High' },
  'Western Ghats': { center: [12.0, 76.0], species: ['Tiger', 'Elephant', 'Deer'], suitability: 'High' },
  Northeast: { center: [26.0, 93.0], species: ['Elephant', 'Tiger', 'Deer'], suitability: 'Medium' },
  'Dry Forests': { center: [20.0, 78.0], species: ['Lion', 'Deer', 'Boar'], suitability: 'Medium' },
  'Central India': { center: [22.0, 80.0], species: ['Tiger', 'Bear', 'Boar'], suitability: 'High' },
  Sundarbans: { center: [21.8, 88.9], species: ['Tiger', 'Deer'], suitability: 'High' },
  Ranthambore: { center: [26.0, 76.5], species: ['Tiger', 'Bear', 'Deer'], suitability: 'High' },
  Kaziranga: { center: [26.6, 93.4], species: ['Elephant', 'Tiger', 'Deer'], suitability: 'High' },
};

function getSuitabilityColor(s: string) {
  switch (s) {
    case 'High': return '#16a34a';
    case 'Medium': return '#ca8a04';
    default: return '#dc2626';
  }
}

function HabitatSuitabilityMap({ result, region }: { result: HabitatPrediction | null; region: string }) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    const container = mapRef.current;
    if (!container || mapInstanceRef.current) return;
    const map = L.map(container, { center: INDIA_CENTER, zoom: 5, scrollWheelZoom: true });
    mapInstanceRef.current = map;
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    fetch(INDIA_GEOJSON_URL)
      .then((res) => (res.ok ? res.json() : null))
      .then((geojson) => {
        if (geojson && mapInstanceRef.current) {
          L.geoJSON(geojson as GeoJSON.GeoJsonObject, {
            style: { color: 'hsl(var(--border))', weight: 1.5, fillColor: 'hsl(var(--muted))', fillOpacity: 0.15 },
          }).addTo(mapInstanceRef.current);
        }
      }).catch(() => { });
    return () => { map.remove(); mapInstanceRef.current = null; markersLayerRef.current = null; };
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (markersLayerRef.current) map.removeLayer(markersLayerRef.current);
    const layer = L.layerGroup().addTo(map);
    markersLayerRef.current = layer;
    Object.entries(REGION_DATA).forEach(([regionName, data]) => {
      const isPredictedRegion = result != null && region === regionName;
      const suitability = isPredictedRegion ? result.suitability : data.suitability;
      const color = getSuitabilityColor(suitability);
      const marker = L.circleMarker(data.center as L.LatLngExpression, {
        radius: isPredictedRegion ? 14 : 10,
        color, fillColor: color, fillOpacity: 0.8, weight: isPredictedRegion ? 3 : 2,
      });
      const popupContent = isPredictedRegion
        ? `<div class="text-sm">
            <p class="font-semibold">${regionName} (your prediction)</p>
            <p>Species: ${result.species}</p>
            <p>Suitability: <strong>${result.suitability}</strong></p>
            <p class="text-xs opacity-70">Confidence: ${result.confidence.toFixed(1)}%</p>
           </div>`
        : `<div class="text-sm">
            <p class="font-medium">${regionName}</p>
            <p>Typical: ${data.suitability}</p>
            <p class="text-xs opacity-70">Species: ${data.species.join(', ')}</p>
           </div>`;
      marker.bindPopup(popupContent, { className: 'habitat-popup' }).addTo(layer);
    });
  }, [result, region]);

  return <div ref={mapRef} className="h-full w-full rounded-lg z-0 min-h-[400px]" />;
}

export function HabitatSuitability() {
  const [species, setSpecies] = useState('Tiger');
  const [region, setRegion] = useState('Western Ghats');
  const initialPreset = getPreset('Tiger', 'Western Ghats');
  const [temperature, setTemperature] = useState([initialPreset.temperature]);
  const [rainfall, setRainfall] = useState([initialPreset.rainfall]);
  const [elevation, setElevation] = useState([initialPreset.elevation]);
  const [forestCover, setForestCover] = useState([initialPreset.forestCover]);
  const [ndvi, setNdvi] = useState([initialPreset.ndvi]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState<HabitatPrediction | null>(null);
  const [presetApplied, setPresetApplied] = useState(false);

  useEffect(() => {
    const preset = getPreset(species, region);
    setTemperature([preset.temperature]);
    setRainfall([preset.rainfall]);
    setElevation([preset.elevation]);
    setForestCover([preset.forestCover]);
    setNdvi([preset.ndvi]);
    setPresetApplied(true);
    setResult(null);
    const t = setTimeout(() => setPresetApplied(false), 2500);
    return () => clearTimeout(t);
  }, [species, region]);

  const handlePredict = async () => {
    setIsProcessing(true);
    try {
      const prediction = await predictHabitatSuitability({
        species, region,
        temperature: temperature[0],
        rainfall: rainfall[0],
        elevation: elevation[0],
        forestCover: forestCover[0],
        ndvi: ndvi[0],
      });
      setResult(prediction);
      toast({ title: 'Prediction Complete', description: `Habitat suitability for ${species}: ${prediction.suitability}` });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Prediction failed';
      toast({ title: 'Prediction Failed', description: message, variant: 'destructive' });
    } finally { setIsProcessing(false); }
  };

  const getFactorScore = (factor: string): number => {
    switch (factor) {
      case 'Optimal': case 'Sufficient': case 'Suitable': case 'Good': case 'Healthy': return 100;
      case 'Moderate': return 70;
      case 'Suboptimal': case 'Low': return 40;
      case 'Unsuitable': case 'Poor': return 20;
      default: return 50;
    }
  };

  const getFactorColor = (score: number) => {
    if (score >= 80) return 'hsl(var(--success))';
    if (score >= 50) return 'hsl(var(--warning))';
    return 'hsl(var(--destructive))';
  };

  const chartData = result ? [
    { name: 'Temperature', score: getFactorScore(result.factors.temperature), label: result.factors.temperature },
    { name: 'Rainfall', score: getFactorScore(result.factors.rainfall), label: result.factors.rainfall },
    { name: 'Elevation', score: getFactorScore(result.factors.elevation), label: result.factors.elevation },
    { name: 'Forest', score: getFactorScore(result.factors.forestCover), label: result.factors.forestCover },
    { name: 'NDVI', score: getFactorScore(result.factors.ndvi), label: result.factors.ndvi },
  ] : [];

  const sliders = [
    { label: 'Temperature', icon: Thermometer, iconColor: 'text-accent', value: temperature, setter: setTemperature, max: 45, step: 1, unit: '°C' },
    { label: 'Rainfall', icon: CloudRain, iconColor: 'text-primary', value: rainfall, setter: setRainfall, max: 3000, step: 50, unit: ' mm' },
    { label: 'Elevation', icon: Mountain, iconColor: 'text-secondary', value: elevation, setter: setElevation, max: 8000, step: 100, unit: ' m' },
    { label: 'Forest Cover', icon: Trees, iconColor: 'text-success', value: forestCover, setter: setForestCover, max: 100, step: 5, unit: '%' },
    { label: 'NDVI', icon: Leaf, iconColor: 'text-success', value: ndvi, setter: setNdvi, max: 1, step: 0.05, unit: '', decimals: 2 },
  ];

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="relative overflow-hidden border-b bg-gradient-to-br from-success/10 via-primary/5 to-background py-10">
        <div className="absolute top-0 right-0 h-64 w-64 rounded-full bg-success/8 blur-3xl animate-float-slow" />
        <div className="absolute inset-0 dot-pattern opacity-40" />
        <div className="container relative mx-auto px-4 animate-fade-in-up">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-success/15 px-3 py-1.5 text-xs font-semibold text-success">
            <Sparkles className="h-3.5 w-3.5" />
            Random Forest Model
          </div>
          <h1 className="flex items-center gap-3 text-3xl font-bold">
            <div className="rounded-xl bg-success/15 p-2.5 animate-bounce-in">
              <Map className="h-7 w-7 text-success" />
            </div>
            <span className="gradient-text-nature">Habitat Suitability Mapping</span>
          </h1>
          <p className="mt-2 text-muted-foreground max-w-xl">
            Predict habitat suitability for various wildlife species using Random Forest model
          </p>
        </div>
      </div>

      <div className="container mx-auto px-4 py-8">
        <Tabs defaultValue="predict" className="space-y-6">
          <TabsList className="grid w-full max-w-sm grid-cols-2 animate-fade-in-down">
            <TabsTrigger value="predict">Predict Suitability</TabsTrigger>
            <TabsTrigger value="maps">View Maps</TabsTrigger>
          </TabsList>

          {/* Predict Tab */}
          <TabsContent value="predict" className="space-y-6">
            <div className="grid gap-8 lg:grid-cols-2">
              <Card className="border-border/60 overflow-hidden animate-slide-in-left" style={{ transition: 'box-shadow 0.3s ease, transform 0.3s ease, border-color 0.3s ease' }}>
                <div className="h-1 bg-gradient-to-r from-success to-primary/60" />
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Map className="h-5 w-5 text-success" />
                    Environmental Parameters
                  </CardTitle>
                  <CardDescription>Enter habitat conditions to predict species suitability</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  {/* Preset notification */}
                  {presetApplied && (
                    <div className="flex items-center gap-2 rounded-xl bg-primary/10 border border-primary/20 px-4 py-2.5 text-sm text-primary animate-fade-in">
                      <Leaf className="h-4 w-4 shrink-0" />
                      Sliders auto-filled with typical {species} habitat conditions in {region}
                    </div>
                  )}

                  {/* Species & Region */}
                  <div className="grid gap-4 sm:grid-cols-2">
                    {[
                      { label: 'Species', value: species, setter: setSpecies, options: SPECIES_LIST },
                      { label: 'Region', value: region, setter: setRegion, options: REGIONS },
                    ].map(({ label, value, setter, options }) => (
                      <div key={label} className="space-y-2">
                        <Label className="text-muted-foreground">{label}</Label>
                        <Select value={value} onValueChange={setter}>
                          <SelectTrigger className="transition-all focus:border-success/40">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                    ))}
                  </div>

                  {/* Sliders */}
                  <div className="space-y-5">
                    {sliders.map(({ label, icon: Icon, iconColor, value, setter, max, step, unit, decimals }) => (
                      <div key={label} className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <Label className="flex items-center gap-2">
                            <Icon className={`h-4 w-4 ${iconColor}`} />
                            {label}
                          </Label>
                          <span className="text-sm font-semibold">
                            {decimals ? value[0].toFixed(decimals) : value[0]}{unit}
                          </span>
                        </div>
                        <Slider
                          value={value}
                          onValueChange={setter}
                          max={max}
                          min={0}
                          step={step}
                          className="[&>[role=slider]]:border-success [&>[role=slider]]:ring-success/30"
                        />
                      </div>
                    ))}
                  </div>

                  <Button
                    className="w-full group shadow-md shadow-success/20 hover:shadow-success/40 transition-all duration-300"
                    size="lg"
                    onClick={handlePredict}
                    disabled={isProcessing}
                  >
                    {isProcessing ? (
                      <><LoadingSpinner size="sm" /><span className="ml-2">Analyzing…</span></>
                    ) : (
                      <><Target className="mr-2 h-5 w-5 transition-transform duration-300 group-hover:rotate-12" />Predict Suitability</>
                    )}
                  </Button>
                </CardContent>
              </Card>

              {/* Results */}
              {result && (
                <div className="space-y-6 animate-bounce-in">
                  <ResultsCard
                    title="Prediction Results"
                    icon={Map}
                    variant={result.suitability === 'High' ? 'success' : result.suitability === 'Medium' ? 'warning' : 'danger'}
                  >
                    <div className="space-y-6">
                      <div className="text-center">
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">Habitat Suitability</p>
                        <div className={`inline-flex items-center justify-center rounded-2xl px-8 py-4 text-3xl font-bold shadow-sm ${result.suitability === 'High'
                            ? 'bg-success/15 text-success border border-success/30'
                            : result.suitability === 'Medium'
                              ? 'bg-warning/15 text-warning border border-warning/30'
                              : 'bg-destructive/15 text-destructive border border-destructive/30'
                          }`}>
                          {result.suitability}
                        </div>
                        <p className="mt-3 text-sm text-muted-foreground">
                          Confidence: <span className="font-bold text-foreground">{result.confidence.toFixed(1)}%</span>
                        </p>
                      </div>

                      <div className="space-y-2">
                        <p className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Environmental Factors</p>
                        <div className="h-64 rounded-xl bg-muted/30 p-2">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={chartData} layout="vertical">
                              <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} />
                              <YAxis type="category" dataKey="name" width={80} tick={{ fontSize: 11 }} />
                              <Tooltip
                                content={({ active, payload }) => {
                                  if (active && payload && payload.length) {
                                    return (
                                      <div className="rounded-lg bg-popover p-2 shadow-lg border text-xs">
                                        <p className="font-medium">{payload[0].payload.name}</p>
                                        <p className="text-muted-foreground">Status: {payload[0].payload.label}</p>
                                      </div>
                                    );
                                  }
                                  return null;
                                }}
                              />
                              <Bar dataKey="score" radius={[0, 6, 6, 0]}>
                                {chartData.map((entry, index) => (
                                  <Cell key={index} fill={getFactorColor(entry.score)} />
                                ))}
                              </Bar>
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    </div>
                  </ResultsCard>
                </div>
              )}
            </div>
          </TabsContent>

          {/* Maps Tab */}
          <TabsContent value="maps" className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-3">
              <Card className="lg:col-span-2 border-border/60 overflow-hidden animate-fade-in-up">
                <div className="h-1 bg-gradient-to-r from-success to-primary/50" />
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <MapPin className="h-5 w-5 text-success" />
                    Habitat Suitability Map
                  </CardTitle>
                  <CardDescription>
                    {result
                      ? `Your prediction for ${result.species} in ${region}: ${result.suitability} (${result.confidence.toFixed(1)}% confidence)`
                      : 'Run a prediction on the Predict tab to plot suitability on the map.'}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="relative h-[450px] rounded-xl overflow-hidden border bg-muted/20 shadow-inner">
                    <HabitatSuitabilityMap result={result} region={region} />
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-5 text-sm">
                    {[
                      { colorClass: 'bg-green-500', borderClass: 'border-green-600', label: 'High Suitability' },
                      { colorClass: 'bg-amber-500', borderClass: 'border-amber-600', label: 'Medium Suitability' },
                      { colorClass: 'bg-red-500', borderClass: 'border-red-600', label: 'Low Suitability' },
                    ].map(({ colorClass, borderClass, label }) => (
                      <div key={label} className="flex items-center gap-2">
                        <div className={`h-3.5 w-3.5 rounded-full border-2 ${colorClass} ${borderClass}`} />
                        <span className="text-muted-foreground">{label}</span>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Region Cards */}
              <div className="space-y-3 animate-slide-in-right">
                <h3 className="font-semibold flex items-center gap-2">
                  <Map className="h-4 w-4 text-success" />
                  Regions
                </h3>
                <div className="space-y-2.5 max-h-[560px] overflow-auto pr-1 stagger-children">
                  {REGIONS.map((regionName) => {
                    const data = REGION_DATA[regionName];
                    const isYourPrediction = result != null && region === regionName;
                    const suitability = isYourPrediction ? result.suitability : data.suitability;
                    return (
                      <Card
                        key={regionName}
                        className={`transition-all duration-200 overflow-hidden ${isYourPrediction ? 'ring-2 ring-primary border-primary/50 shadow-md shadow-primary/10' : 'border-border/60 hover:border-success/30 hover:shadow-sm'}`}
                      >
                        {isYourPrediction && <div className="h-0.5 bg-primary" />}
                        <CardContent className="p-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <h4 className="font-medium text-sm truncate">{regionName}</h4>
                                {isYourPrediction && (
                                  <span className="text-xs font-semibold text-primary whitespace-nowrap">● Predicted</span>
                                )}
                              </div>
                              <p className="text-xs text-muted-foreground mt-0.5 truncate">
                                {isYourPrediction && result
                                  ? `${result.species} · ${result.confidence.toFixed(1)}% conf.`
                                  : data.species.join(', ')}
                              </p>
                            </div>
                            <AlertBadge status={suitability as 'High' | 'Medium' | 'Low'} />
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
