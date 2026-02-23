import { useState, useEffect, useRef } from 'react';
import {
  Flame,
  Thermometer,
  Droplets,
  Wind,
  Leaf,
  Calendar,
  MapPin,
  AlertTriangle,
  TrendingUp,
  Filter,
  Sparkles,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ResultsCard } from '@/components/shared/ResultsCard';
import { LoadingSpinner } from '@/components/shared/LoadingSpinner';
import { AlertBadge } from '@/components/shared/AlertBadge';
import { predictFireRisk, predictFireRiskFromImage, listFireHotspots } from '@/lib/api';
import { ImageInputWithCamera } from '@/components/shared/ImageInputWithCamera';
import { toast } from '@/hooks/use-toast';
import type { FirePrediction, FireHotspot } from '@/types';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, Area, AreaChart } from 'recharts';
import { formatDistanceToNow } from 'date-fns';
import L from 'leaflet';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const INDIA_CENTER: L.LatLngExpression = [20.59, 78.96];
const INDIA_GEOJSON_URL =
  'https://gist.githubusercontent.com/jbrobst/56c13bbbf9d97d187fea01ca62ea5112/raw/e388c4cae20aa53cb5090210a42ebb9b765c0a36/india_states.geojson';

function getHotspotColor(riskLevel: FireHotspot['riskLevel']): string {
  switch (riskLevel) {
    case 'Critical': return '#dc2626';
    case 'High': return '#ea580c';
    case 'Medium': return '#ca8a04';
    default: return '#16a34a';
  }
}

function FireHotspotMap({ hotspots }: { hotspots: FireHotspot[] }) {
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
    hotspots.forEach((hotspot) => {
      const color = getHotspotColor(hotspot.riskLevel);
      const marker = L.circleMarker([hotspot.location.lat, hotspot.location.lon], {
        radius: 10, color, fillColor: color, fillOpacity: 0.75, weight: 2,
      });
      marker.bindPopup(
        `<div class="text-sm">
          <p class="font-medium">${hotspot.location.name}</p>
          <p class="text-muted-foreground">Risk: ${hotspot.riskLevel} · ${(hotspot.probability * 100).toFixed(0)}%</p>
          <p class="text-xs text-muted-foreground">${formatDistanceToNow(new Date(hotspot.timestamp), { addSuffix: true })}</p>
        </div>`,
        { className: 'fire-hotspot-popup' }
      ).addTo(layer);
    });
  }, [hotspots]);

  return <div ref={mapRef} className="h-full w-full rounded-lg z-0 min-h-[400px]" />;
}

export function FirePrediction() {
  const [latitude, setLatitude] = useState('22.5');
  const [longitude, setLongitude] = useState('78.5');
  const [temperature, setTemperature] = useState([32]);
  const [humidity, setHumidity] = useState([45]);
  const [windSpeed, setWindSpeed] = useState([15]);
  const [ndvi, setNdvi] = useState([0.5]);
  const [month, setMonth] = useState('March');
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState<FirePrediction | null>(null);
  const [hotspots, setHotspots] = useState<FireHotspot[]>([]);
  const [hotspotsLoading, setHotspotsLoading] = useState(true);
  const [riskFilter, setRiskFilter] = useState<string>('All');
  const [imageFile, setImageFile] = useState<File | null>(null);

  const fetchHotspots = async () => {
    try {
      const { items } = await listFireHotspots({ limit: 100 });
      setHotspots(items);
    } catch { setHotspots([]); }
    finally { setHotspotsLoading(false); }
  };

  useEffect(() => { fetchHotspots(); }, []);

  const handlePredict = async () => {
    setIsProcessing(true);
    try {
      const prediction = await predictFireRisk({
        latitude: parseFloat(latitude),
        longitude: parseFloat(longitude),
        temperature: temperature[0],
        humidity: humidity[0],
        windSpeed: windSpeed[0],
        ndvi: ndvi[0],
        month,
      });
      setResult(prediction);
      await fetchHotspots();
      toast({
        title: 'Prediction Complete',
        description: `Fire risk level: ${prediction.riskLevel}`,
        variant: prediction.riskLevel === 'Critical' || prediction.riskLevel === 'High' ? 'destructive' : 'default',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Prediction failed';
      toast({ title: 'Prediction Failed', description: message, variant: 'destructive' });
    } finally { setIsProcessing(false); }
  };

  const handlePredictFromImage = async () => {
    if (!imageFile) {
      toast({ title: 'No image selected', description: 'Upload an image first', variant: 'destructive' });
      return;
    }
    setIsProcessing(true);
    try {
      const prediction = await predictFireRiskFromImage({
        image: imageFile,
        latitude: parseFloat(latitude) || undefined,
        longitude: parseFloat(longitude) || undefined,
      });
      setResult(prediction);
      await fetchHotspots();
      toast({
        title: 'Prediction Complete',
        description: `Fire risk: ${prediction.riskLevel} (${(prediction.probability * 100).toFixed(0)}%)`,
        variant: prediction.riskLevel === 'Critical' || prediction.riskLevel === 'High' ? 'destructive' : 'default',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Prediction failed';
      toast({ title: 'Prediction Failed', description: message, variant: 'destructive' });
    } finally { setIsProcessing(false); }
  };

  const getRiskColor = (risk: string) => {
    switch (risk) {
      case 'Critical': return 'text-destructive';
      case 'High': return 'text-accent';
      case 'Medium': return 'text-warning';
      default: return 'text-success';
    }
  };

  const getRiskBgColor = (risk: string) => {
    switch (risk) {
      case 'Critical': return 'bg-destructive/15 border border-destructive/30';
      case 'High': return 'bg-accent/15 border border-accent/30';
      case 'Medium': return 'bg-warning/15 border border-warning/30';
      default: return 'bg-success/15 border border-success/30';
    }
  };

  const filteredHotspots = hotspots.filter((h) => riskFilter === 'All' || h.riskLevel === riskFilter);

  const sliderParams = [
    { label: 'Temperature', icon: Thermometer, iconColor: 'text-accent', value: temperature, setValue: setTemperature, max: 50, min: 0, step: 1, unit: '°C' },
    { label: 'Humidity', icon: Droplets, iconColor: 'text-primary', value: humidity, setValue: setHumidity, max: 100, min: 0, step: 5, unit: '%' },
    { label: 'Wind Speed', icon: Wind, iconColor: 'text-muted-foreground', value: windSpeed, setValue: setWindSpeed, max: 60, min: 0, step: 5, unit: 'km/h' },
    { label: 'NDVI', icon: Leaf, iconColor: 'text-success', value: ndvi, setValue: setNdvi, max: 1, min: 0, step: 0.05, unit: '', decimals: 2 },
  ];

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="relative overflow-hidden border-b hero-gradient-fire py-10">
        <div className="absolute top-0 right-0 h-64 w-64 rounded-full bg-accent/10 blur-3xl animate-float" />
        <div className="absolute inset-0 dot-pattern opacity-40" />
        <div className="container relative mx-auto px-4 animate-fade-in-up">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-accent/15 px-3 py-1.5 text-xs font-semibold text-accent">
            <Sparkles className="h-3.5 w-3.5" />
            XGBoost · LSTM · CNN
          </div>
          <h1 className="flex items-center gap-3 text-3xl font-bold">
            <div className="rounded-xl bg-accent/15 p-2.5 animate-bounce-in">
              <Flame className="h-7 w-7 text-accent" />
            </div>
            <span className="gradient-text-fire">Forest Fire Prediction</span>
          </h1>
          <p className="mt-2 text-muted-foreground max-w-xl">
            Predict fire risk levels using XGBoost/LSTM models and real-time environmental data
          </p>
        </div>
      </div>

      <div className="container mx-auto px-4 py-8">
        <Tabs defaultValue="predict" className="space-y-6">
          <TabsList className="grid w-full max-w-sm grid-cols-2 animate-fade-in-down">
            <TabsTrigger value="predict">Predict Risk</TabsTrigger>
            <TabsTrigger value="hotspots">Fire Hotspots</TabsTrigger>
          </TabsList>

          {/* Predict Tab */}
          <TabsContent value="predict" className="space-y-6">
            <div className="grid gap-8 lg:grid-cols-2">
              {/* Input Form */}
              <Card className="card-hover-fire border-border/60 overflow-hidden animate-slide-in-left">
                <div className="h-1 bg-gradient-to-r from-accent to-destructive/60" />
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Thermometer className="h-5 w-5 text-accent" />
                    Environmental Conditions
                  </CardTitle>
                  <CardDescription>Enter current conditions to predict fire risk</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  {/* Coordinates */}
                  <div className="grid gap-4 sm:grid-cols-2">
                    {[
                      { label: 'Latitude', value: latitude, setter: setLatitude, placeholder: 'e.g., 22.5' },
                      { label: 'Longitude', value: longitude, setter: setLongitude, placeholder: 'e.g., 78.5' },
                    ].map(({ label, value, setter, placeholder }) => (
                      <div key={label} className="space-y-2">
                        <Label className="flex items-center gap-2 text-muted-foreground">
                          <MapPin className="h-4 w-4" />
                          {label}
                        </Label>
                        <Input
                          type="number"
                          value={value}
                          onChange={(e) => setter(e.target.value)}
                          placeholder={placeholder}
                          step="0.001"
                          className="transition-all focus:border-accent/40"
                        />
                      </div>
                    ))}
                  </div>

                  {/* Sliders */}
                  <div className="space-y-5">
                    {sliderParams.map(({ label, icon: Icon, iconColor, value, setValue, max, min, step, unit, decimals }) => (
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
                          onValueChange={setValue}
                          max={max}
                          min={min}
                          step={step}
                          className="[&>[role=slider]]:border-accent [&>[role=slider]]:ring-accent/30"
                        />
                      </div>
                    ))}

                    <div className="space-y-2">
                      <Label className="flex items-center gap-2">
                        <Calendar className="h-4 w-4 text-muted-foreground" />
                        Month
                      </Label>
                      <Select value={month} onValueChange={setMonth}>
                        <SelectTrigger className="transition-all focus:border-accent/40">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {MONTHS.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <Button
                    className="w-full group shadow-md shadow-accent/20 hover:shadow-accent/40 transition-all duration-300"
                    size="lg"
                    onClick={handlePredict}
                    disabled={isProcessing}
                  >
                    {isProcessing ? (
                      <><LoadingSpinner size="sm" /><span className="ml-2">Analyzing…</span></>
                    ) : (
                      <><Flame className="mr-2 h-5 w-5 transition-transform duration-300 group-hover:scale-110" />Predict Fire Risk</>
                    )}
                  </Button>

                  <div className="border-t pt-5">
                    <p className="text-sm font-medium mb-3 text-muted-foreground">Or predict from image (CNN model)</p>
                    <ImageInputWithCamera
                      onFileSelect={setImageFile}
                      label="Upload forest/satellite image"
                      description="Uses WildfirePrediction.pth"
                    />
                    <Button
                      className="w-full mt-3 hover:bg-accent/10 hover:border-accent/50 hover:text-accent transition-all"
                      variant="outline"
                      size="lg"
                      onClick={handlePredictFromImage}
                      disabled={!imageFile || isProcessing}
                    >
                      <Flame className="mr-2 h-5 w-5" />
                      Predict from Image
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {/* Results */}
              {result && (
                <div className="space-y-6 animate-bounce-in">
                  <ResultsCard
                    title="Fire Risk Assessment"
                    icon={Flame}
                    variant={
                      result.riskLevel === 'Critical' || result.riskLevel === 'High'
                        ? 'danger'
                        : result.riskLevel === 'Medium'
                          ? 'warning'
                          : 'success'
                    }
                  >
                    <div className="space-y-6">
                      {/* Risk Badge */}
                      <div className="text-center">
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">Risk Level</p>
                        <div className={`inline-flex items-center justify-center rounded-2xl px-8 py-4 text-3xl font-bold ${getRiskBgColor(result.riskLevel)} ${getRiskColor(result.riskLevel)} shadow-sm`}>
                          {result.riskLevel === 'Critical' && <AlertTriangle className="mr-2 h-7 w-7 animate-pulse-slow" />}
                          {result.riskLevel}
                        </div>
                        <div className="mt-5">
                          <p className="text-xs text-muted-foreground uppercase tracking-wide">Fire Probability</p>
                          <p className="text-5xl font-extrabold mt-1">{(result.probability * 100).toFixed(1)}<span className="text-2xl text-muted-foreground">%</span></p>
                        </div>
                      </div>

                      {/* Progress Bar */}
                      <div className="space-y-2">
                        <div className="h-3 w-full rounded-full bg-muted overflow-hidden">
                          <div
                            className={`h-full rounded-full progress-bar-animated ${result.probability > 0.7 ? 'bg-destructive'
                              : result.probability > 0.5 ? 'bg-accent'
                                : result.probability > 0.3 ? 'bg-warning'
                                  : 'bg-success'
                              }`}
                            style={{ width: `${result.probability * 100}%` }}
                          />
                        </div>
                        <div className="flex justify-between text-xs text-muted-foreground">
                          <span>Low</span><span>Medium</span><span>High</span><span>Critical</span>
                        </div>
                      </div>

                      {/* 7-Day Forecast */}
                      <div className="space-y-2">
                        <p className="text-sm font-semibold flex items-center gap-2">
                          <TrendingUp className="h-4 w-4 text-accent" />
                          7-Day Risk Forecast
                        </p>
                        <div className="h-44 rounded-xl bg-muted/30 p-2">
                          <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={result.forecast}>
                              <defs>
                                <linearGradient id="fireGradient" x1="0" y1="0" x2="0" y2="1">
                                  <stop offset="5%" stopColor="hsl(var(--accent))" stopOpacity={0.4} />
                                  <stop offset="95%" stopColor="hsl(var(--accent))" stopOpacity={0} />
                                </linearGradient>
                              </defs>
                              <XAxis dataKey="day" tickFormatter={(d) => `D${d}`} tick={{ fontSize: 11 }} />
                              <YAxis domain={[0, 1]} tickFormatter={(v) => `${(v * 100).toFixed(0)}%`} tick={{ fontSize: 11 }} />
                              <Tooltip
                                content={({ active, payload }) => {
                                  if (active && payload && payload.length) {
                                    return (
                                      <div className="rounded-lg bg-popover p-2 shadow-lg border text-xs">
                                        <p className="font-medium">Day {payload[0].payload.day}</p>
                                        <p className="text-muted-foreground">Risk: {((payload[0].value as number) * 100).toFixed(1)}%</p>
                                      </div>
                                    );
                                  }
                                  return null;
                                }}
                              />
                              <Area type="monotone" dataKey="probability" stroke="hsl(var(--accent))" fill="url(#fireGradient)" strokeWidth={2.5} />
                            </AreaChart>
                          </ResponsiveContainer>
                        </div>
                      </div>

                      {/* Recommendations */}
                      <div className="rounded-xl bg-muted/50 border border-border/60 p-4">
                        <p className="text-sm font-semibold mb-1.5 flex items-center gap-1.5">
                          <AlertTriangle className="h-4 w-4 text-warning" />
                          Recommendations
                        </p>
                        <p className="text-sm text-muted-foreground">{result.recommendations}</p>
                      </div>
                    </div>
                  </ResultsCard>
                </div>
              )}
            </div>
          </TabsContent>

          {/* Hotspots Tab */}
          <TabsContent value="hotspots" className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-3">
              <Card className="lg:col-span-2 border-border/60 overflow-hidden animate-fade-in-up">
                <div className="h-1 bg-gradient-to-r from-destructive to-accent/60" />
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <MapPin className="h-5 w-5 text-destructive" />
                        Fire Hotspot Map
                      </CardTitle>
                      <CardDescription>Current fire risk zones across regions</CardDescription>
                    </div>
                    <Select value={riskFilter} onValueChange={setRiskFilter}>
                      <SelectTrigger className="w-[150px]">
                        <Filter className="mr-2 h-4 w-4" />
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="All">All Levels</SelectItem>
                        <SelectItem value="Critical">Critical</SelectItem>
                        <SelectItem value="High">High</SelectItem>
                        <SelectItem value="Medium">Medium</SelectItem>
                        <SelectItem value="Low">Low</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </CardHeader>
                <CardContent>
                  {hotspotsLoading ? (
                    <div className="flex items-center justify-center h-[400px] rounded-xl border bg-muted/20">
                      <LoadingSpinner size="lg" />
                    </div>
                  ) : (
                    <div className="relative h-[400px] rounded-xl border overflow-hidden bg-muted/20 shadow-inner">
                      <FireHotspotMap hotspots={filteredHotspots} />
                    </div>
                  )}
                  <div className="mt-4 flex flex-wrap items-center gap-5 text-sm">
                    {[
                      { color: 'bg-destructive', label: 'Critical' },
                      { color: 'bg-accent', label: 'High' },
                      { color: 'bg-warning', label: 'Medium' },
                      { color: 'bg-success', label: 'Low' },
                    ].map(({ color, label }) => (
                      <div key={label} className="flex items-center gap-2">
                        <div className={`h-3 w-3 rounded-full ${color}`} />
                        <span className="text-muted-foreground">{label}</span>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Active Alerts */}
              <div className="space-y-4 animate-slide-in-right">
                <h3 className="font-semibold flex items-center gap-2">
                  <AlertTriangle className="h-5 w-5 text-warning" />
                  Active Alerts ({filteredHotspots.length})
                </h3>
                {!hotspotsLoading && filteredHotspots.length === 0 && (
                  <div className="rounded-xl border border-dashed border-border/60 p-6 text-center text-sm text-muted-foreground">
                    <Flame className="mx-auto h-8 w-8 mb-2 opacity-25" />
                    No fire alerts yet. Run a prediction to generate hotspots.
                  </div>
                )}
                <div className="space-y-3 max-h-[520px] overflow-auto pr-1 stagger-children">
                  {filteredHotspots.map((hotspot) => (
                    <Card
                      key={hotspot.id}
                      className={`card-hover-fire transition-all overflow-hidden ${hotspot.riskLevel === 'Critical'
                        ? 'border-destructive/40 bg-destructive/5'
                        : hotspot.riskLevel === 'High'
                          ? 'border-accent/40 bg-accent/5'
                          : 'border-border/60'
                        }`}
                    >
                      <div className={`h-0.5 ${hotspot.riskLevel === 'Critical' ? 'bg-destructive' : hotspot.riskLevel === 'High' ? 'bg-accent' : hotspot.riskLevel === 'Medium' ? 'bg-warning' : 'bg-success'}`} />
                      <CardContent className="p-4">
                        <div className="flex items-start justify-between">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <MapPin className="h-4 w-4 text-muted-foreground" />
                              <span className="font-medium text-sm">{hotspot.location.name}</span>
                            </div>
                            <p className="text-xs text-muted-foreground">Probability: {(hotspot.probability * 100).toFixed(0)}%</p>
                            <p className="text-xs text-muted-foreground">{formatDistanceToNow(new Date(hotspot.timestamp), { addSuffix: true })}</p>
                          </div>
                          <AlertBadge status={hotspot.riskLevel} />
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
