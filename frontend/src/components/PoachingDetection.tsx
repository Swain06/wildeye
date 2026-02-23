import { useState, useEffect } from 'react';
import {
  Shield,
  AlertTriangle,
  Clock,
  MapPin,
  Check,
  X,
  Eye,
  Filter,
  Search,
  Settings,
  Bell,
  Save,
  Mail,
  Phone,
  Sparkles,
  ShieldAlert,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ImageInputWithCamera } from '@/components/shared/ImageInputWithCamera';
import { ResultsCard } from '@/components/shared/ResultsCard';
import { LoadingSpinner } from '@/components/shared/LoadingSpinner';
import { AlertBadge } from '@/components/shared/AlertBadge';
import {
  createPoachingAnalysis,
  listPoachingAlerts,
  updatePoachingAlertStatus,
  type PoachingStatus,
} from '@/lib/api';
import { toast } from '@/hooks/use-toast';
import type { PoachingAlert, AlertConfig } from '@/types';
import { formatDistanceToNow } from 'date-fns';

const STATUS_OPTIONS = ['All', 'Pending', 'Reviewed', 'Confirmed', 'False Positive'];

export function PoachingDetection() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState<PoachingAlert | null>(null);
  const [alerts, setAlerts] = useState<PoachingAlert[]>([]);
  const [alertsLoading, setAlertsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [showConfig, setShowConfig] = useState(false);
  const [config, setConfig] = useState<AlertConfig>({
    emailRecipients: 'ranger@wildlife.org, admin@park.gov',
    smsRecipients: '+91 98765 43210',
    confidenceThreshold: 75,
  });

  useEffect(() => {
    listPoachingAlerts({ limit: 100 })
      .then((res) => setAlerts(res.items))
      .catch(() => toast({ title: 'Failed to load alerts', description: 'Could not fetch poaching alert history', variant: 'destructive' }))
      .finally(() => setAlertsLoading(false));
  }, []);

  const handleFileSelect = (file: File) => {
    setSelectedFile(file);
    const reader = new FileReader();
    reader.onload = () => setImagePreview(reader.result as string);
    reader.readAsDataURL(file);
    setResult(null);
  };

  const handleAnalyze = async () => {
    if (!selectedFile) {
      toast({ title: 'No image selected', description: 'Please upload an image first', variant: 'destructive' });
      return;
    }
    setIsProcessing(true);
    try {
      const analysisResult = await createPoachingAnalysis({ image: selectedFile, confidence: config.confidenceThreshold });
      const withPreview: PoachingAlert = { ...analysisResult, imageUrl: imagePreview || undefined };
      setResult(withPreview);
      setAlerts((prev) => [withPreview, ...prev]);
      if (analysisResult.isSuspicious) {
        toast({ title: '⚠️ Suspicious Activity Detected!', description: `Confidence: ${analysisResult.confidence.toFixed(1)}% — Alert dispatched`, variant: 'destructive' });
      } else {
        toast({ title: 'Analysis Complete', description: 'No suspicious activity detected' });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Analysis failed';
      toast({ title: 'Analysis Failed', description: message, variant: 'destructive' });
    } finally { setIsProcessing(false); }
  };

  const updateAlertStatus = (alertId: string, newStatus: PoachingStatus) => {
    updatePoachingAlertStatus(alertId, newStatus)
      .then((updated) => {
        setAlerts((prev) => prev.map((a) => (a.id === alertId ? { ...a, status: updated.status } : a)));
        toast({ title: 'Status Updated', description: `Alert marked as ${newStatus}` });
      })
      .catch((err) => {
        const message = err instanceof Error ? err.message : 'Update failed';
        toast({ title: 'Update Failed', description: message, variant: 'destructive' });
      });
  };

  const saveConfig = () => {
    toast({ title: 'Settings Saved', description: 'Alert configuration has been updated' });
    setShowConfig(false);
  };

  const filteredAlerts = alerts.filter((alert) => {
    const matchesStatus = statusFilter === 'All' || alert.status === statusFilter;
    const matchesSearch =
      alert.location.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      alert.id.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesStatus && matchesSearch;
  });

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="relative overflow-hidden border-b hero-gradient-danger py-10">
        <div className="absolute top-0 right-0 h-64 w-64 rounded-full bg-destructive/8 blur-3xl animate-float" />
        <div className="absolute inset-0 dot-pattern opacity-40" />
        <div className="container relative mx-auto px-4 animate-fade-in-up">
          <div className="flex items-start justify-between">
            <div>
              <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-destructive/15 px-3 py-1.5 text-xs font-semibold text-destructive">
                <Sparkles className="h-3.5 w-3.5" />
                CNN · Real-time Surveillance
              </div>
              <h1 className="flex items-center gap-3 text-3xl font-bold">
                <div className="rounded-xl bg-destructive/15 p-2.5 animate-bounce-in">
                  <Shield className="h-7 w-7 text-destructive" />
                </div>
                <span className="gradient-text-danger">Poaching Detection</span>
              </h1>
              <p className="mt-2 text-muted-foreground max-w-xl">
                AI-powered surveillance to detect and prevent poaching activities in real-time
              </p>
            </div>

            {/* Config Toggle */}
            <Button
              variant={showConfig ? 'default' : 'outline'}
              onClick={() => setShowConfig(!showConfig)}
              className={`mt-2 transition-all duration-200 ${!showConfig ? 'hover:bg-destructive/10 hover:border-destructive/40 hover:text-destructive' : ''}`}
            >
              <Settings className={`mr-2 h-4 w-4 transition-transform duration-500 ${showConfig ? 'rotate-90' : ''}`} />
              Alert Settings
            </Button>
          </div>
        </div>
      </div>

      <div className="container mx-auto px-4 py-8">
        {/* Config Panel */}
        {showConfig && (
          <Card className="mb-8 animate-fade-in-down border-border/60 overflow-hidden">
            <div className="h-1 bg-gradient-to-r from-destructive to-warning/50" />
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bell className="h-5 w-5 text-destructive" />
                Alert Configuration
              </CardTitle>
              <CardDescription>Configure alert recipients and confidence thresholds</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-6 md:grid-cols-2">
                <div className="space-y-2">
                  <Label className="flex items-center gap-2 text-muted-foreground">
                    <Mail className="h-4 w-4" />
                    Email Recipients
                  </Label>
                  <Input
                    value={config.emailRecipients}
                    onChange={(e) => setConfig({ ...config, emailRecipients: e.target.value })}
                    placeholder="email1@example.com, email2@example.com"
                    className="transition-all focus:border-destructive/40"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="flex items-center gap-2 text-muted-foreground">
                    <Phone className="h-4 w-4" />
                    SMS Recipients
                  </Label>
                  <Input
                    value={config.smsRecipients}
                    onChange={(e) => setConfig({ ...config, smsRecipients: e.target.value })}
                    placeholder="+91 98765 43210"
                    className="transition-all focus:border-destructive/40"
                  />
                </div>
              </div>
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>Confidence Threshold for Alerts</Label>
                  <span className="text-sm font-bold">{config.confidenceThreshold}%</span>
                </div>
                <Slider
                  value={[config.confidenceThreshold]}
                  onValueChange={([val]) => setConfig({ ...config, confidenceThreshold: val })}
                  min={50}
                  max={100}
                  step={5}
                />
                <p className="text-xs text-muted-foreground">
                  Only send alerts when confidence exceeds this threshold
                </p>
              </div>
              <Button onClick={saveConfig} className="shadow-sm hover:shadow-md transition-shadow">
                <Save className="mr-2 h-4 w-4" />
                Save Settings
              </Button>
            </CardContent>
          </Card>
        )}

        <div className="grid gap-8 lg:grid-cols-2">
          {/* Upload Section */}
          <div className="space-y-6 animate-slide-in-left">
            <Card className="card-hover-danger border-border/60 overflow-hidden">
              <div className="h-1 bg-gradient-to-r from-destructive to-destructive/40" />
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ShieldAlert className="h-5 w-5 text-destructive" />
                  Upload Surveillance Image
                </CardTitle>
                <CardDescription>
                  Upload camera trap or drone footage for poaching detection
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <ImageInputWithCamera
                  onFileSelect={handleFileSelect}
                  label="Upload Surveillance Image"
                  description="Camera trap, drone footage, or patrol images"
                />
                <Button
                  className="w-full group shadow-md shadow-destructive/20 hover:shadow-destructive/40 transition-all duration-300"
                  size="lg"
                  onClick={handleAnalyze}
                  disabled={!selectedFile || isProcessing}
                >
                  {isProcessing ? (
                    <><LoadingSpinner size="sm" /><span className="ml-2">Analyzing…</span></>
                  ) : (
                    <><Shield className="mr-2 h-5 w-5 transition-transform duration-300 group-hover:scale-110" />Analyze for Poaching</>
                  )}
                </Button>
              </CardContent>
            </Card>

            {/* Results */}
            {result && (
              <div className="animate-bounce-in">
                <ResultsCard title="Analysis Results" icon={Shield} variant={result.isSuspicious ? 'danger' : 'success'}>
                  <div className="space-y-4">
                    {/* Image preview */}
                    {imagePreview && (
                      <div className="relative rounded-xl overflow-hidden border border-border/60 shadow-md">
                        <img src={imagePreview} alt="Analysis result" className="w-full object-contain" />
                        {result.isSuspicious && (
                          <div className="absolute top-2 right-2 animate-bounce-in">
                            <AlertBadge status="High" />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Status grid */}
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className={`rounded-xl p-4 text-center border ${result.isSuspicious ? 'bg-destructive/10 border-destructive/30' : 'bg-success/10 border-success/30'}`}>
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">Suspicious Activity</p>
                        <p className={`text-2xl font-extrabold ${result.isSuspicious ? 'text-destructive' : 'text-success'}`}>
                          {result.isSuspicious ? 'YES' : 'NO'}
                        </p>
                      </div>
                      <div className="rounded-xl bg-muted/60 border border-border/40 p-4 text-center">
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1">Confidence</p>
                        <p className="text-2xl font-extrabold">{result.confidence.toFixed(1)}%</p>
                      </div>
                    </div>

                    {/* Alert Status */}
                    <div className={`flex items-center justify-between rounded-xl p-4 border ${result.alertSent ? 'bg-destructive/8 border-destructive/30' : 'bg-muted/50 border-border/40'}`}>
                      <span className="text-sm font-medium">Alert Status</span>
                      <span className={`flex items-center gap-2 text-sm font-semibold ${result.alertSent ? 'text-destructive' : 'text-success'}`}>
                        {result.alertSent ? (
                          <><Bell className="h-4 w-4 animate-pulse-slow" />Alert Dispatched</>
                        ) : (
                          <><Check className="h-4 w-4" />No Alert</>
                        )}
                      </span>
                    </div>

                    {/* Detected Objects */}
                    {result.detectedObjects.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-sm font-semibold text-destructive">Detected Objects:</p>
                        <div className="flex flex-wrap gap-2">
                          {result.detectedObjects.map((obj) => (
                            <span key={obj} className="rounded-full bg-destructive/15 border border-destructive/30 px-3 py-1 text-sm font-medium text-destructive">
                              {obj}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Location */}
                    <div className="flex items-center gap-2 text-sm text-muted-foreground rounded-lg bg-muted/40 px-3 py-2">
                      <MapPin className="h-4 w-4" />
                      {result.location.name}
                    </div>
                  </div>
                </ResultsCard>
              </div>
            )}
          </div>

          {/* Alerts Table */}
          <div className="space-y-6 animate-slide-in-right">
            <Card className="border-border/60 overflow-hidden">
              <div className="h-1 bg-gradient-to-r from-warning to-destructive/40" />
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <AlertTriangle className="h-5 w-5 text-warning" />
                      Alert History
                    </CardTitle>
                    <CardDescription>{filteredAlerts.length} alerts recorded</CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {/* Filters */}
                <div className="mb-4 flex gap-3">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder="Search by ID or location..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-9 transition-all focus:border-destructive/30"
                    />
                  </div>
                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger className="w-[150px]">
                      <Filter className="mr-2 h-4 w-4" />
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {STATUS_OPTIONS.map((status) => (
                        <SelectItem key={status} value={status}>{status}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Table */}
                <div className="max-h-[520px] overflow-auto rounded-xl border border-border/60">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/40 hover:bg-muted/40">
                        <TableHead>Alert ID</TableHead>
                        <TableHead>Confidence</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Time</TableHead>
                        <TableHead>Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {alertsLoading ? (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center text-muted-foreground py-10">
                            <LoadingSpinner size="sm" />
                          </TableCell>
                        </TableRow>
                      ) : filteredAlerts.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center text-muted-foreground py-10">
                            <Shield className="mx-auto h-8 w-8 mb-2 opacity-25" />
                            No alerts yet. Upload an image and run analysis.
                          </TableCell>
                        </TableRow>
                      ) : (
                        filteredAlerts.map((alert) => (
                          <TableRow key={alert.id} className="hover:bg-muted/30 transition-colors">
                            <TableCell>
                              <div className="font-medium text-xs">{alert.id.slice(0, 8)}…</div>
                              <div className="flex items-center gap-1 text-xs text-muted-foreground mt-0.5">
                                <MapPin className="h-3 w-3" />
                                {alert.location.name}
                              </div>
                            </TableCell>
                            <TableCell>
                              <span className={`font-bold text-sm ${alert.confidence >= 80 ? 'text-destructive' : alert.confidence >= 60 ? 'text-warning' : 'text-muted-foreground'
                                }`}>
                                {alert.confidence.toFixed(1)}%
                              </span>
                            </TableCell>
                            <TableCell>
                              <AlertBadge status={alert.status} />
                            </TableCell>
                            <TableCell>
                              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                                <Clock className="h-3 w-3" />
                                {formatDistanceToNow(new Date(alert.timestamp), { addSuffix: true })}
                              </div>
                            </TableCell>
                            <TableCell>
                              <div className="flex items-center gap-1">
                                {alert.status === 'Pending' && (
                                  <>
                                    <Button variant="ghost" size="icon" className="h-7 w-7 hover:bg-primary/10 hover:text-primary transition-colors" onClick={() => updateAlertStatus(alert.id, 'Reviewed')} title="Mark as Reviewed">
                                      <Eye className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button variant="ghost" size="icon" className="h-7 w-7 hover:bg-success/10 hover:text-success transition-colors" onClick={() => updateAlertStatus(alert.id, 'Confirmed')} title="Confirm Alert">
                                      <Check className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button variant="ghost" size="icon" className="h-7 w-7 hover:bg-destructive/10 hover:text-destructive transition-colors" onClick={() => updateAlertStatus(alert.id, 'False Positive')} title="Mark as False Positive">
                                      <X className="h-3.5 w-3.5" />
                                    </Button>
                                  </>
                                )}
                                {alert.status === 'Reviewed' && (
                                  <>
                                    <Button variant="ghost" size="icon" className="h-7 w-7 hover:bg-success/10 hover:text-success transition-colors" onClick={() => updateAlertStatus(alert.id, 'Confirmed')} title="Confirm Alert">
                                      <Check className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button variant="ghost" size="icon" className="h-7 w-7 hover:bg-muted/80 transition-colors" onClick={() => updateAlertStatus(alert.id, 'False Positive')} title="Mark as False Positive">
                                      <X className="h-3.5 w-3.5" />
                                    </Button>
                                  </>
                                )}
                              </div>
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
