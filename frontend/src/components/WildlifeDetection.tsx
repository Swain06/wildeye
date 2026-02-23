import { useState, useEffect } from 'react';
import { PawPrint, Search, Download, Clock, MapPin, Filter, Sparkles } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ImageInputWithCamera } from '@/components/shared/ImageInputWithCamera';
import { ResultsCard } from '@/components/shared/ResultsCard';
import { LoadingSpinner } from '@/components/shared/LoadingSpinner';
import { AlertBadge } from '@/components/shared/AlertBadge';
import { createDetections, listDetections } from '@/lib/api';
import { toast } from '@/hooks/use-toast';
import type { Detection, WildlifeDetectionResult } from '@/types';
import { formatDistanceToNow } from 'date-fns';
import { useRef } from 'react';

export function WildlifeDetection() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState<WildlifeDetectionResult | null>(null);
  const [detectionHistory, setDetectionHistory] = useState<Detection[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [speciesFilter, setSpeciesFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [locationName, setLocationName] = useState('');
  const [imageDimensions, setImageDimensions] = useState<{ w: number; h: number } | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);

  const speciesOptions = [
    'All',
    ...Array.from(new Set(detectionHistory.map((d) => d.species).filter(Boolean))).sort((a, b) => a.localeCompare(b)),
  ];

  useEffect(() => {
    listDetections({ limit: 100 })
      .then((res) => setDetectionHistory(res.items))
      .catch(() => toast({ title: 'Failed to load history', description: 'Could not fetch detection history', variant: 'destructive' }))
      .finally(() => setHistoryLoading(false));
  }, []);

  const handleFileSelect = (file: File) => {
    setSelectedFile(file);
    const reader = new FileReader();
    reader.onload = () => setImagePreview(reader.result as string);
    reader.readAsDataURL(file);
    setResult(null);
  };

  const handleDetect = async () => {
    if (!selectedFile) {
      toast({ title: 'No image selected', description: 'Please upload an image first', variant: 'destructive' });
      return;
    }

    setIsProcessing(true);
    try {
      const detectionResult = await createDetections({
        image: selectedFile,
        location_name: locationName.trim() || undefined,
      });
      const detectionsWithPreview = detectionResult.detections.map(d => ({
        ...d,
        imageUrl: imagePreview || undefined,
      }));
      setResult({
        detections: detectionsWithPreview,
        timestamp: detectionResult.timestamp,
        location: detectionResult.location,
      });
      setDetectionHistory(prev => [...detectionsWithPreview, ...prev]);
      toast({
        title: 'Detection Complete',
        description: `Found ${detectionResult.detections.length} wildlife species`,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'An error occurred';
      toast({ title: 'Detection Failed', description: message, variant: 'destructive' });
    } finally {
      setIsProcessing(false);
    }
  };

  const exportToCSV = () => {
    const headers = ['ID', 'Species', 'Confidence', 'Timestamp', 'Location'];
    const rows = filteredDetections.map(d => [
      d.id,
      d.species,
      d.confidence.toFixed(1) + '%',
      new Date(d.timestamp).toLocaleString(),
      d.location.name,
    ]);
    const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wildlife_detections_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    toast({ title: 'Export Complete', description: 'CSV file downloaded' });
  };

  const filteredDetections = detectionHistory.filter(d => {
    const matchesSpecies = speciesFilter === 'All' || d.species === speciesFilter;
    const matchesSearch =
      d.location.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      d.species.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesSpecies && matchesSearch;
  });

  const bboxToPercent = (bbox: [number, number, number, number]) => {
    if (!imageDimensions) return { left: 0, top: 0, width: 100, height: 100 };
    const [x1, y1, x2, y2] = bbox;
    const { w, h } = imageDimensions;
    return {
      left: (x1 / w) * 100,
      top: (y1 / h) * 100,
      width: ((x2 - x1) / w) * 100,
      height: ((y2 - y1) / h) * 100,
    };
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Page Header */}
      <div className="relative overflow-hidden border-b bg-gradient-to-br from-primary/10 via-primary/5 to-background py-10">
        <div className="absolute top-0 right-0 h-48 w-48 rounded-full bg-primary/8 blur-3xl animate-float-slow" />
        <div className="absolute inset-0 dot-pattern opacity-50" />
        <div className="container relative mx-auto px-4">
          <div className="animate-fade-in-up">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary">
              <Sparkles className="h-3.5 w-3.5" />
              YOLOv8 · Open Images V7
            </div>
            <h1 className="flex items-center gap-3 text-3xl font-bold">
              <div className="rounded-xl bg-primary/10 p-2.5 animate-bounce-in">
                <PawPrint className="h-7 w-7 text-primary" />
              </div>
              <span className="gradient-text">Wildlife Detection</span>
            </h1>
            <p className="mt-2 text-muted-foreground max-w-2xl">
              Upload a camera trap image to detect and identify wildlife species using Open Images V7 (YOLOv8).
            </p>
          </div>
        </div>
      </div>

      <div className="container mx-auto px-4 py-8">
        <div className="grid gap-8 lg:grid-cols-2">
          {/* Upload Section */}
          <div className="space-y-6 animate-slide-in-left">
            <Card className="card-hover border-border/60 overflow-hidden">
              <div className="h-1 bg-gradient-to-r from-primary to-primary/30" />
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <PawPrint className="h-5 w-5 text-primary" />
                  Upload Image
                </CardTitle>
                <CardDescription>
                  Upload a camera trap image for wildlife detection
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <ImageInputWithCamera
                  onFileSelect={handleFileSelect}
                  label="Upload Camera Trap Image"
                  description="Drag and drop or click to upload (Open Images V7 — Tiger, Lion, Leopard, etc.)"
                />
                <div className="space-y-2">
                  <label className="text-sm font-medium flex items-center gap-2 text-muted-foreground">
                    <MapPin className="h-4 w-4" />
                    Location / camera trap name (optional)
                  </label>
                  <Input
                    placeholder="e.g. North Trail Cam 1"
                    value={locationName}
                    onChange={(e) => setLocationName(e.target.value)}
                    className="transition-all focus:border-primary/50 focus:shadow-sm focus:shadow-primary/10"
                  />
                </div>
                <Button
                  className="w-full group shadow-md shadow-primary/20 hover:shadow-primary/35 transition-all duration-300"
                  size="lg"
                  onClick={handleDetect}
                  disabled={!selectedFile || isProcessing}
                >
                  {isProcessing ? (
                    <>
                      <LoadingSpinner size="sm" />
                      <span className="ml-2">Analyzing…</span>
                    </>
                  ) : (
                    <>
                      <PawPrint className="mr-2 h-5 w-5 transition-transform duration-300 group-hover:rotate-12" />
                      Detect Wildlife
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>

            {/* Results Section */}
            {result && (
              <div className="animate-bounce-in">
                <ResultsCard title="Detection Results" icon={PawPrint} variant="success">
                  <div className="space-y-4">
                    {imagePreview && (
                      <div className="relative w-fit max-w-full overflow-hidden rounded-xl border border-success/30 shadow-lg shadow-success/10">
                        <img
                          ref={imageRef}
                          src={imagePreview}
                          alt="Detection result"
                          className="max-w-full object-contain"
                          onLoad={(e) => {
                            const img = e.currentTarget;
                            setImageDimensions({ w: img.naturalWidth, h: img.naturalHeight });
                          }}
                        />
                        <div className="absolute inset-0">
                          {result.detections.map((det) => {
                            const pct = bboxToPercent(det.bbox);
                            return (
                              <div
                                key={det.id}
                                className="absolute border-2 border-primary rounded animate-scale-in"
                                style={{
                                  left: `${pct.left}%`,
                                  top: `${pct.top}%`,
                                  width: `${pct.width}%`,
                                  height: `${pct.height}%`,
                                  boxShadow: '0 0 0 1px hsla(95,58%,20%,0.3)',
                                }}
                              >
                                <span className="absolute -top-6 left-0 rounded bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground whitespace-nowrap shadow">
                                  {det.species} ({det.confidence.toFixed(1)}%)
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="space-y-2 stagger-children">
                      <h4 className="font-semibold text-sm text-muted-foreground uppercase tracking-wide">Detected Species</h4>
                      {result.detections.map((det) => (
                        <div
                          key={det.id}
                          className="flex items-center justify-between rounded-xl bg-muted/60 p-3 border border-border/40 hover:bg-muted transition-colors duration-150"
                        >
                          <div className="flex items-center gap-3">
                            <div className="rounded-lg bg-primary/10 p-1.5">
                              <PawPrint className="h-4 w-4 text-primary" />
                            </div>
                            <span className="font-medium">{det.species}</span>
                          </div>
                          <div className="flex items-center gap-3 text-sm text-muted-foreground">
                            <span className="font-bold text-success">{det.confidence.toFixed(1)}%</span>
                            <span className="flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5" />
                              {formatDistanceToNow(new Date(det.timestamp), { addSuffix: true })}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </ResultsCard>
              </div>
            )}
          </div>

          {/* History Section */}
          <div className="space-y-6 animate-slide-in-right">
            <Card className="card-hover border-border/60 overflow-hidden">
              <div className="h-1 bg-gradient-to-r from-success/50 to-primary/30" />
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>Detection History</CardTitle>
                    <CardDescription>{filteredDetections.length} detections recorded</CardDescription>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={exportToCSV}
                    className="gap-1.5 hover:bg-primary/5 hover:border-primary/40 hover:text-primary transition-colors"
                  >
                    <Download className="h-4 w-4" />
                    Export CSV
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {/* Filters */}
                <div className="mb-4 flex gap-3">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder="Search by location or species..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-9 transition-all focus:border-primary/40"
                    />
                  </div>
                  <Select value={speciesFilter} onValueChange={setSpeciesFilter}>
                    <SelectTrigger className="w-[160px]">
                      <Filter className="mr-2 h-4 w-4" />
                      <SelectValue placeholder="Filter species" />
                    </SelectTrigger>
                    <SelectContent>
                      {speciesOptions.map((species) => (
                        <SelectItem key={species} value={species}>{species}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Table */}
                <div className="max-h-[500px] overflow-auto rounded-xl border border-border/60">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/40 hover:bg-muted/40">
                        <TableHead>Species</TableHead>
                        <TableHead>Confidence</TableHead>
                        <TableHead>Location</TableHead>
                        <TableHead>Time</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {historyLoading ? (
                        <TableRow>
                          <TableCell colSpan={4} className="text-center text-muted-foreground py-10">
                            <LoadingSpinner size="sm" />
                          </TableCell>
                        </TableRow>
                      ) : filteredDetections.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={4} className="text-center text-muted-foreground py-10">
                            <PawPrint className="mx-auto h-8 w-8 mb-2 opacity-25" />
                            No detections yet. Upload an image to get started.
                          </TableCell>
                        </TableRow>
                      ) : (
                        filteredDetections.map((detection) => (
                          <TableRow key={detection.id} className="hover:bg-muted/30 transition-colors">
                            <TableCell className="font-medium">
                              <div className="flex items-center gap-2">
                                <PawPrint className="h-4 w-4 text-primary" />
                                {detection.species}
                              </div>
                            </TableCell>
                            <TableCell>
                              <div className="flex items-center gap-2">
                                <AlertBadge status={detection.confidence >= 90 ? 'High' : detection.confidence >= 75 ? 'Medium' : 'Low'} />
                                <span className="text-sm font-medium">{detection.confidence.toFixed(1)}%</span>
                              </div>
                            </TableCell>
                            <TableCell>
                              <div className="flex items-center gap-1 text-sm text-muted-foreground">
                                <MapPin className="h-3 w-3" />
                                {detection.location.name}
                              </div>
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">
                              {formatDistanceToNow(new Date(detection.timestamp), { addSuffix: true })}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
