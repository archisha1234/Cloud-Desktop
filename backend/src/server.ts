import express, { Request, Response, NextFunction } from 'express';
import { exec } from 'child_process';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import mongoose, { Schema } from 'mongoose';
import { createServer } from 'http';
import { Server } from 'socket.io';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import winston from 'winston';
import { createClient } from 'redis';
import Joi from 'joi';
import dotenv from 'dotenv';
import net from 'net'; 
import { register, httpRequestDuration, containerLaunches, activeSessions, authFailures } from './metrics';

dotenv.config();

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: '*' } });

const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [new winston.transports.Console()]
});

const redisClient = createClient({ socket: { host: 'redis', port: 6379 } });
redisClient.connect()
  .then(() => logger.info('Redis connected'))
  .catch((err: Error) => logger.error('Redis error', { error: err.message }));

app.use(helmet());
app.use(express.json());
app.use(cors());

// ── Prometheus request duration middleware ──
app.use((req: Request, res: Response, next: NextFunction) => {
  const end = httpRequestDuration.startTimer();
  res.on('finish', () => {
    end({ method: req.method, route: req.path, status: res.statusCode });
  });
  next();
});

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: { error: 'Too many requests, please try again later' }
});
app.use(limiter);

mongoose.connect(process.env.MONGODB_URI as string)
  .then(() => logger.info('MongoDB connected'))
  .catch((err: Error) => logger.error('MongoDB error', { error: err.message }));

const sessionSchema = new Schema({
  username: String,
  app: String,
  containerId: String,
  startTime: { type: Date, default: Date.now },
  endTime: Date
});
const Session = mongoose.model('Session', sessionSchema);

const JWT_SECRET = process.env.JWT_SECRET || 'secret123';

interface User {
  id: number;
  username: string;
  password: string;
}

const users: User[] = [
  { id: 1, username: 'admin@clouddesktop.com', password: bcrypt.hashSync('password123', 10) }
];

const auth = (req: Request, res: Response, next: NextFunction): void => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) { res.status(401).json({ error: 'No token' }); return; }
  try {
    (req as any).user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
};

const apps: Record<string, string> = {
  gedit: 'DISPLAY=:1 gedit',
  firefox: 'DISPLAY=:1 google-chrome --no-sandbox --disable-dev-shm-usage',
  terminal: 'DISPLAY=:1 xterm'
};

// ── Helper: Container ki unique internal IP target karke websockify check karna ──
const waitForPort = (port: number, host: string, timeoutMs = 15000): Promise<boolean> => {
  return new Promise((resolve) => {
    const startTime = Date.now();
    
    const checkPort = () => {
      const socket = new net.Socket();
      
      socket.setTimeout(1000);
      socket.on('connect', () => {
        socket.destroy();
        resolve(true); 
      });
      
      socket.on('error', () => {
        socket.destroy();
        if (Date.now() - startTime > timeoutMs) {
          resolve(false); 
        } else {
          setTimeout(checkPort, 500); // Pool internal container network pipe frames every 500ms
        }
      });
      
      socket.connect(port, host); 
    };
    
    checkPort();
  });
};

app.get('/health', async (req: Request, res: Response) => {
  const mongoStatus = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
  const redisStatus = redisClient.isReady ? 'connected' : 'disconnected';
  res.json({
    status: 'ok',
    timestamp: new Date(),
    services: { mongodb: mongoStatus, redis: redisStatus }
  });
});

// ── Prometheus metrics endpoint ──
app.get('/metrics', async (req: Request, res: Response) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

app.post('/login', async (req: Request, res: Response) => {
  const schema = Joi.object({
    username: Joi.string().email().required(),
    password: Joi.string().min(6).required()
  });
  const { error } = schema.validate(req.body);
  if (error) { res.status(400).json({ error: error.details[0].message }); return; }

  const { username, password } = req.body;
  const user = users.find(u => u.username === username);
  if (!user || !bcrypt.compareSync(password, user.password)) {
    authFailures.inc(); 
    res.status(401).json({ error: 'Invalid credentials' }); return;
  }
  const token = jwt.sign({ id: user.id, username }, JWT_SECRET, { expiresIn: '1h' });
  await redisClient.setEx(`token:${user.id}`, 3600, token);
  logger.info(`User logged in: ${username}`);
  res.json({ token });
});

app.post('/start', auth, async (req: Request, res: Response) => {
  const appName = req.body.app || 'gedit';
  const appCmd = apps[appName] || apps.gedit;
  
  io.emit('container:status', { status: 'starting', app: appName });
  
  // Kill stale streaming layers before bringing up new layers
  exec('docker rm -f $(docker ps -aq --filter ancestor=cloud-desktop)', async () => {
    
    exec(`docker run -d -p 6080:6080 -e APP_CMD="${appCmd}" cloud-desktop`, async (err, stdout) => {
      if (err) {
        logger.error('Container start failed', { error: err.message });
        containerLaunches.inc({ app: appName, status: 'failure' }); 
        io.emit('container:status', { status: 'error', app: appName });
        res.status(500).json({ error: err.message }); return;
      }
      
      const containerId = stdout.trim();

      // 🚀 Inspect container to extract its accurate private IP on the docker bridged system network
      exec(`docker inspect -f "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}" ${containerId}`, async (ipErr, ipStdout) => {
        const containerIP = ipStdout.trim();
        // Fallback flag if docker orchestration layer maps context directly to host stack
        const targetHost = containerIP || 'host.docker.internal';

        await Session.create({ username: (req as any).user.username, app: appName, containerId });
        logger.info(`Container spin-up completed: ${containerId}. Targeting health checking routing node: ${targetHost}`);

        // Wait until streaming pipelines (Xvfb, x11vnc, websockify) are completely up on container port
        const ready = await waitForPort(6080, targetHost, 15000);

        if (ready) {
          logger.info(`Container networking pipelines up and listening on port 6080`);
          containerLaunches.inc({ app: appName, status: 'success' }); 
          activeSessions.inc(); 
          
          // Trigger websocket event so frontend dynamically mounts iframe
          io.emit('container:status', { status: 'running', app: appName, containerId });
        } else {
          logger.error(`Container up but downstream streaming subsystems timed out on port 6080.`);
          containerLaunches.inc({ app: appName, status: 'failure' });
          io.emit('container:status', { status: 'error', app: appName });
          
          // Purge broken container block to free memory hooks
          exec(`docker rm -f ${containerId}`);
          res.status(500).json({ error: 'Streaming subsystems failed to initialize in time.' });
          return;
        }
      });

      // Auto-kill cron scheduler
      setTimeout(() => {
        exec(`docker stop ${containerId} && docker rm ${containerId}`, () => {
          logger.info(`Container auto-killed after timeout: ${containerId}`);
          activeSessions.dec(); 
          io.emit('container:status', { status: 'stopped', containerId });
        });
      }, 30 * 60 * 1000);

      res.json({ containerId, url: 'http://localhost:6080/vnc.html?autoconnect=true&resize=scale' });
    });
  });
});

app.post('/stop', auth, async (req: Request, res: Response) => {
  const { containerId } = req.body;
  io.emit('container:status', { status: 'stopping', containerId });
  
  exec(`docker stop ${containerId} && docker rm ${containerId}`, async (err) => {
    if (err) { res.status(500).json({ error: err.message }); return; }
    await Session.findOneAndUpdate({ containerId }, { endTime: new Date() });
    logger.info(`Container stopped: ${containerId}`);
    activeSessions.dec(); 
    io.emit('container:status', { status: 'stopped', containerId });
    res.json({ stopped: true });
  });
});

app.get('/sessions', auth, async (req: Request, res: Response) => {
  const sessions = await Session.find({ username: (req as any).user.username }).sort({ startTime: -1 });
  res.json(sessions);
});

app.get('/status', auth, (req: Request, res: Response) => {
  exec('docker ps', (err, stdout) => res.json({ running: stdout }));
});

httpServer.listen(process.env.PORT || 3000, () => logger.info('Backend running'));