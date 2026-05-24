import { Registry, Counter, Histogram, Gauge, collectDefaultMetrics } from 'prom-client';

export const register = new Registry();
collectDefaultMetrics({ register });

export const containerLaunches = new Counter({
  name: 'cloud_desktop_container_launches_total',
  help: 'Total container launches',
  labelNames: ['app', 'status'],
  registers: [register],
});

export const activeSessions = new Gauge({
  name: 'cloud_desktop_active_sessions',
  help: 'Currently active container sessions',
  registers: [register],
});

export const httpRequestDuration = new Histogram({
  name: 'cloud_desktop_http_duration_seconds',
  help: 'HTTP request duration',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.05, 0.1, 0.3, 0.5, 1, 2],
  registers: [register],
});

export const authFailures = new Counter({
  name: 'cloud_desktop_auth_failures_total',
  help: 'Total failed login attempts',
  registers: [register],
});