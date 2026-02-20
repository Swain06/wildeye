import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  PawPrint,
  Flame,
  Map,
  Shield,
  Activity,
  Clock,
  TrendingUp,
  ArrowRight,
  Zap,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { StatCard } from '@/components/shared/StatCard';
import { AlertBadge } from '@/components/shared/AlertBadge';
import { LoadingSpinner } from '@/components/shared/LoadingSpinner';
import { listDetections, listFireHotspots, listPoachingAlerts } from '@/lib/api';
import { formatDistanceToNow } from 'date-fns';
import type { ActivityEvent } from '@/types';

const HABITAT_REGIONS_COUNT = 8;

const modules = [
  {
    title: 'Wildlife Detection',
    description: 'AI-powered animal detection using YOLOv8 for real-time wildlife monitoring',
    icon: PawPrint,
    path: '/wildlife',
    color: 'bg-primary/10 text-primary',
    borderColor: 'hover:border-primary/50',
    glowColor: 'hover:shadow-primary/15',
    badge: 'YOLOv8',
    badgeColor: 'bg-primary/10 text-primary',
  },
  {
    title: 'Habitat Mapping',
    description: 'Random Forest model to predict habitat suitability for various species',
    icon: Map,
    path: '/habitat',
    color: 'bg-success/10 text-success',
    borderColor: 'hover:border-success/50',
    glowColor: 'hover:shadow-success/15',
    badge: 'Random Forest',
    badgeColor: 'bg-success/10 text-success',
  },
  {
    title: 'Fire Prediction',
    description: 'XGBoost/LSTM models for early forest fire risk assessment',
    icon: Flame,
    path: '/fire',
    color: 'bg-accent/10 text-accent',
    borderColor: 'hover:border-accent/50',
    glowColor: 'hover:shadow-accent/15',
    badge: 'XGBoost',
    badgeColor: 'bg-accent/10 text-accent',
  },
  {
    title: 'Poaching Detection',
    description: 'CNN-based suspicious activity detection to prevent poaching',
    icon: Shield,
    path: '/poaching',
    color: 'bg-destructive/10 text-destructive',
    borderColor: 'hover:border-destructive/50',
    glowColor: 'hover:shadow-destructive/15',
    badge: 'CNN',
    badgeColor: 'bg-destructive/10 text-destructive',
  },
];

export function Dashboard() {
  const [statsLoading, setStatsLoading] = useState(true);
  const [wildlifeTotal, setWildlifeTotal] = useState<number>(0);
  const [fireTotal, setFireTotal] = useState<number>(0);
  const [poaching24h, setPoaching24h] = useState<number>(0);
  const [activityEvents, setActivityEvents] = useState<ActivityEvent[]>([]);
  const [activityLoading, setActivityLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function fetchStats() {
      try {
        const [det, fire, poach] = await Promise.all([
          listDetections({ limit: 1 }),
          listFireHotspots({ limit: 1 }),
          listPoachingAlerts({ limit: 100 }),
        ]);
        if (cancelled) return;
        setWildlifeTotal(det.total);
        setFireTotal(fire.total);
        const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
        const last24h = poach.items.filter((a) => new Date(a.timestamp).getTime() >= oneDayAgo);
        setPoaching24h(last24h.length);
      } catch {
        if (!cancelled) {
          setWildlifeTotal(0);
          setFireTotal(0);
          setPoaching24h(0);
        }
      } finally {
        if (!cancelled) setStatsLoading(false);
      }
    }
    fetchStats();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function fetchActivity() {
      try {
        const [detRes, fireRes, poachRes] = await Promise.all([
          listDetections({ limit: 5 }),
          listFireHotspots({ limit: 5 }),
          listPoachingAlerts({ limit: 5 }),
        ]);
        if (cancelled) return;
        const events: ActivityEvent[] = [];
        detRes.items.forEach((d) => {
          events.push({
            id: d.id,
            type: 'wildlife',
            title: `${d.species} detected`,
            description: `${d.species} at ${d.location?.name ?? 'Unknown location'} (${d.confidence.toFixed(0)}% confidence)`,
            timestamp: d.timestamp,
            severity: 'info',
          });
        });
        fireRes.items.forEach((h) => {
          events.push({
            id: h.id,
            type: 'fire',
            title: `Fire risk: ${h.riskLevel}`,
            description: `${h.location?.name ?? 'Unknown'} — ${(h.probability * 100).toFixed(0)}% risk`,
            timestamp: h.timestamp,
            severity: h.riskLevel === 'Critical' || h.riskLevel === 'High' ? 'warning' : 'info',
          });
        });
        poachRes.items.forEach((p) => {
          events.push({
            id: p.id,
            type: 'poaching',
            title: p.isSuspicious ? 'Suspicious activity' : 'Alert reviewed',
            description: `${p.location?.name ?? 'Unknown'}${p.detectedObjects?.length ? ` — ${p.detectedObjects.join(', ')}` : ''}`,
            timestamp: p.timestamp,
            severity: p.isSuspicious ? 'danger' : 'info',
          });
        });
        events.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
        setActivityEvents(events.slice(0, 10));
      } catch {
        if (!cancelled) setActivityEvents([]);
      } finally {
        if (!cancelled) setActivityLoading(false);
      }
    }
    fetchActivity();
    return () => { cancelled = true; };
  }, []);

  const getEventIcon = (type: string) => {
    switch (type) {
      case 'wildlife': return PawPrint;
      case 'fire': return Flame;
      case 'poaching': return Shield;
      case 'habitat': return Map;
      default: return Activity;
    }
  };

  const getEventColors = (type: string, severity?: string) => {
    if (severity === 'danger') return { bg: 'bg-destructive/15', icon: 'text-destructive', ring: 'ring-destructive/20' };
    if (severity === 'warning') return { bg: 'bg-warning/15', icon: 'text-warning', ring: 'ring-warning/20' };
    switch (type) {
      case 'wildlife': return { bg: 'bg-primary/10', icon: 'text-primary', ring: 'ring-primary/20' };
      case 'fire': return { bg: 'bg-accent/10', icon: 'text-accent', ring: 'ring-accent/20' };
      case 'poaching': return { bg: 'bg-destructive/10', icon: 'text-destructive', ring: 'ring-destructive/20' };
      default: return { bg: 'bg-muted', icon: 'text-muted-foreground', ring: 'ring-border' };
    }
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Hero Section */}
      <section className="relative overflow-hidden hero-gradient py-16 md:py-24">
        {/* Decorative background blobs */}
        <div className="absolute top-0 left-0 h-72 w-72 rounded-full bg-primary/8 blur-3xl animate-float-slow" />
        <div className="absolute bottom-0 right-0 h-96 w-96 rounded-full bg-accent/6 blur-3xl animate-float" style={{ animationDelay: '2s' }} />
        <div className="absolute inset-0 dot-pattern opacity-60" />

        <div className="container relative mx-auto px-4">
          <div className="mx-auto max-w-4xl text-center">
            {/* Badge */}
            <div className="mb-6 inline-flex items-center gap-2 rounded-full glass px-4 py-2 animate-fade-in-down">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping-slow rounded-full bg-success opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
              </span>
              <PawPrint className="h-4 w-4 text-primary" />
              <span className="text-sm font-medium text-primary">AI-Powered Conservation · Live</span>
            </div>

            {/* Heading */}
            <h1 className="mb-6 text-4xl font-extrabold tracking-tight md:text-6xl lg:text-7xl animate-fade-in-up" style={{ animationDelay: '0.1s' }}>
              <span className="gradient-text">WildEye</span>
              <br />
              <span className="text-foreground/85">Wildlife Conservation</span>
              <br />
              <span className="text-foreground/60 text-3xl md:text-4xl lg:text-5xl font-semibold">Platform</span>
            </h1>

            <p className="mx-auto mb-10 max-w-2xl text-lg text-muted-foreground animate-fade-in-up" style={{ animationDelay: '0.2s' }}>
              Leveraging advanced AI and machine learning to protect endangered wildlife,
              predict forest fires, and prevent poaching activities across India's national parks.
            </p>

            {/* CTA Buttons */}
            <div className="flex flex-wrap justify-center gap-4 animate-fade-in-up" style={{ animationDelay: '0.3s' }}>
              <Button size="lg" asChild className="group shadow-lg shadow-primary/25 hover:shadow-primary/40 transition-all duration-300">
                <Link to="/wildlife">
                  <PawPrint className="mr-2 h-5 w-5 transition-transform duration-300 group-hover:rotate-12" />
                  Start Detection
                  <ArrowRight className="ml-2 h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                </Link>
              </Button>
              <Button size="lg" variant="outline" asChild className="group hover:bg-accent/10 hover:border-accent/50 hover:text-accent transition-all duration-300">
                <Link to="/fire">
                  <Flame className="mr-2 h-5 w-5 transition-transform duration-300 group-hover:scale-110" />
                  View Fire Alerts
                </Link>
              </Button>
            </div>

            {/* Feature pills */}
            <div className="mt-10 flex flex-wrap justify-center gap-3 animate-fade-in" style={{ animationDelay: '0.45s' }}>
              {['Real-time Monitoring', 'YOLOv8 Detection', 'Habitat Mapping', 'Poaching Alerts', 'Fire Prediction'].map((feat) => (
                <span key={feat} className="rounded-full bg-muted/80 px-3 py-1 text-xs font-medium text-muted-foreground border border-border/60">
                  {feat}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Stats Section */}
      <section className="container mx-auto -mt-8 px-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 stagger-children">
          <StatCard
            title="Wildlife Detections"
            value={statsLoading ? '—' : wildlifeTotal.toLocaleString()}
            icon={PawPrint}
            description="Total animals detected"
          />
          <StatCard
            title="Active Fire Alerts"
            value={statsLoading ? '—' : String(fireTotal)}
            icon={Flame}
            description="Regions under monitoring"
            variant={fireTotal > 0 ? 'warning' : undefined}
          />
          <StatCard
            title="Poaching Alerts (24h)"
            value={statsLoading ? '—' : String(poaching24h)}
            icon={Shield}
            description="Suspicious activities"
            variant={poaching24h > 0 ? 'danger' : undefined}
          />
          <StatCard
            title="Habitat Regions"
            value={String(HABITAT_REGIONS_COUNT)}
            icon={Map}
            description="Areas mapped"
            variant="success"
          />
        </div>
      </section>

      {/* Modules Grid */}
      <section className="container mx-auto px-4 py-16">
        <div className="mb-10 text-center animate-fade-in-up">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary">
            <Zap className="h-3.5 w-3.5" />
            AI Modules
          </div>
          <h2 className="text-3xl font-bold mb-2">Conservation Tools</h2>
          <p className="text-muted-foreground max-w-md mx-auto">
            Access our suite of AI-powered tools for wildlife protection and ecosystem monitoring
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-2 stagger-children">
          {modules.map((module) => (
            <Link key={module.path} to={module.path} className="group">
              <Card
                className={`h-full border transition-all duration-300 cursor-pointer
                  hover:shadow-xl ${module.glowColor} ${module.borderColor}
                  hover:-translate-y-1 overflow-hidden`}
              >
                {/* Subtle top gradient band */}
                <div className={`h-1 w-full opacity-70 ${module.color.replace('text-', 'bg-').split(' ')[0]}`}
                  style={{ background: undefined }}
                />
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between">
                    <div className={`rounded-xl p-3 ${module.color} transition-transform duration-300 group-hover:scale-110`}>
                      <module.icon className="h-6 w-6" />
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${module.badgeColor}`}>
                        {module.badge}
                      </span>
                      <TrendingUp className="h-5 w-5 text-muted-foreground opacity-0 transition-all duration-200 group-hover:opacity-100 group-hover:text-primary" />
                    </div>
                  </div>
                  <CardTitle className="mt-4 text-xl group-hover:text-primary transition-colors duration-200">
                    {module.title}
                  </CardTitle>
                  <CardDescription className="text-sm leading-relaxed">{module.description}</CardDescription>
                </CardHeader>
                <CardContent>
                  <Button
                    variant="ghost"
                    className={`group/btn gap-1.5 transition-all duration-200 group-hover:bg-primary/10 group-hover:text-primary`}
                  >
                    Open Module
                    <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover/btn:translate-x-1" />
                  </Button>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      {/* Recent Activity */}
      <section className="container mx-auto px-4 pb-20">
        <div className="mb-8 flex items-center gap-3 animate-fade-in-up">
          <div className="h-px flex-1 bg-border" />
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-primary" />
            <h2 className="text-2xl font-bold">Recent Activity</h2>
          </div>
          <div className="h-px flex-1 bg-border" />
        </div>
        <p className="text-center text-muted-foreground mb-6 -mt-4 text-sm animate-fade-in">
          Latest events from wildlife, fire, and poaching modules
        </p>

        <Card className="overflow-hidden border border-border/60 shadow-sm animate-fade-in-up">
          <CardContent className="p-0">
            {activityLoading ? (
              <div className="flex items-center justify-center gap-3 py-16 text-muted-foreground">
                <LoadingSpinner size="sm" />
                <span>Loading activity…</span>
              </div>
            ) : activityEvents.length === 0 ? (
              <div className="py-16 text-center text-muted-foreground">
                <Activity className="mx-auto h-12 w-12 mb-3 opacity-30" />
                <p className="font-medium">No recent activity yet.</p>
                <p className="text-sm mt-1 opacity-70">Run detections, fire predictions, or poaching analysis to see events here.</p>
              </div>
            ) : (
              <div className="divide-y divide-border/60 stagger-children">
                {activityEvents.map((event) => {
                  const Icon = getEventIcon(event.type);
                  const colors = getEventColors(event.type, event.severity);
                  return (
                    <div
                      key={event.id}
                      className="flex items-start gap-4 p-4 transition-colors duration-150 hover:bg-muted/40 group"
                    >
                      <div className={`rounded-lg p-2.5 ring-1 ${colors.bg} ${colors.ring} shrink-0 transition-transform duration-200 group-hover:scale-110`}>
                        <Icon className={`h-4 w-4 ${colors.icon}`} />
                      </div>
                      <div className="flex-1 space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-medium text-sm">{event.title}</p>
                          {event.severity === 'warning' && <AlertBadge status="Medium" />}
                          {event.severity === 'danger' && <AlertBadge status="High" />}
                        </div>
                        <p className="text-xs text-muted-foreground truncate">{event.description}</p>
                      </div>
                      <div className="flex items-center gap-1 text-xs text-muted-foreground shrink-0">
                        <Clock className="h-3 w-3" />
                        {formatDistanceToNow(new Date(event.timestamp), { addSuffix: true })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      {/* Footer */}
      <footer className="border-t bg-card/80 backdrop-blur-sm py-12">
        <div className="container mx-auto px-4">
          <div className="grid gap-8 md:grid-cols-3">
            <div>
              <div className="flex items-center gap-2 mb-3">
                <PawPrint className="h-6 w-6 text-primary" />
                <span className="text-xl font-bold gradient-text">WildEye</span>
              </div>
              <p className="text-sm text-muted-foreground leading-relaxed">
                AI-powered wildlife conservation platform protecting endangered species across India's national parks and reserves.
              </p>
            </div>
            <div>
              <h3 className="font-semibold mb-3">Quick Links</h3>
              <ul className="space-y-2 text-sm text-muted-foreground">
                {[
                  { label: 'Wildlife Detection', to: '/wildlife' },
                  { label: 'Habitat Mapping', to: '/habitat' },
                  { label: 'Fire Prediction', to: '/fire' },
                  { label: 'Poaching Detection', to: '/poaching' },
                ].map((link) => (
                  <li key={link.to}>
                    <Link
                      to={link.to}
                      className="hover:text-primary transition-colors duration-150 inline-flex items-center gap-1 group"
                    >
                      <span>{link.label}</span>
                      <ArrowRight className="h-3 w-3 opacity-0 -translate-x-1 transition-all duration-150 group-hover:opacity-100 group-hover:translate-x-0" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="font-semibold mb-3">SDG Goals</h3>
              <div className="flex gap-3">
                <div className="flex h-14 w-14 flex-col items-center justify-center rounded-xl bg-success/20 text-success font-bold text-lg border border-success/20 shadow-sm">
                  <span className="text-xs font-normal opacity-70">SDG</span>
                  13
                </div>
                <div className="flex h-14 w-14 flex-col items-center justify-center rounded-xl bg-primary/20 text-primary font-bold text-lg border border-primary/20 shadow-sm">
                  <span className="text-xs font-normal opacity-70">SDG</span>
                  15
                </div>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">Climate Action & Life on Land</p>
            </div>
          </div>
          <div className="mt-10 border-t pt-8 text-center text-sm text-muted-foreground">
            © {new Date().getFullYear()} WildEye Conservation Platform. Built for a greener planet. 🌿
          </div>
        </div>
      </footer>
    </div>
  );
}
