# Cloud Desktop

Run Linux apps directly in your browser — no installation required.

## Architecture

```
Browser (React)
      ↓
  Nginx (Port 80)
      ↓
Node.js Backend (Port 3000)
  ↙         ↘
MongoDB      Redis
      ↓
Docker Container (Ubuntu 20.04)
  ↙      ↓        ↘
Xvfb  x11vnc   Linux App
                   ↓
            websockify (6080)
                   ↓
            noVNC (browser iframe)
```

## Tech Stack
Docker, Docker Compose, Nginx, Node.js, TypeScript, Express, React, Socket.io, MongoDB, Redis, JWT, noVNC, Xvfb, Helmet.js, Winston, Joi

## Features
- Launch Linux apps (Chrome, Terminal, Gedit) in browser
- JWT authentication + bcrypt password hashing
- MongoDB session tracking + Redis token caching
- Real-time container status via Socket.io
- Nginx reverse proxy
- Rate limiting, input validation, structured logging
- Auto session timeout (30 min)

## Setup

```bash
# 1. Build Linux desktop image
docker build -t cloud-desktop .

# 2. Add .env in root
MONGODB_URI=your_mongodb_uri
JWT_SECRET=your_secret

# 3. Start all services
docker-compose up --build

# 4. Start frontend
cd frontend && npm install && npm start
```

Open `http://localhost:3001`

## API
| Method | Route | Description |
|--------|-------|-------------|
| POST | /login | Get JWT token |
| POST | /start | Launch container |
| POST | /stop | Stop container |
| GET | /sessions | Session history |
| GET | /health | Service health |