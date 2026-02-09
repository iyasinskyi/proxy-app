# Proxy app

A NestJS reverse proxy that forwards requests to a configurable upstream website, appends ™ to every exactly-6-letter 
word in visible HTML text nodes, and rewrites internal links so navigation stays on the proxy. 
Non-HTML assets (JS, CSS, images) are streamed through unchanged.

## Configuration
| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `TARGET_URL` | Yes | — | Upstream site URL (e.g., `https://docs.nestjs.com`) |
| `PORT` | No | `3000` | Proxy listen port |
| `UPSTREAM_TIMEOUT_MS` | No | `10000` | Upstream request timeout in ms |
| `LOG_LEVEL` | No | `info` | Log verbosity |

## To start with Docker

### 1. Create .env file
```bash
cp .env.example .env
```
### 2. Build and run with Docker Compose
```bash
# Build and run with Docker Compose
docker compose up --build
```


### Run tests
```bash
docker exec -it proxy_app npm run test
```
### Run e2e tests
```bash
docker exec -it proxy_app npm run test:e2e
```
### Run lint
```bash
docker exec -it proxy_app npm run lint
```


## Run app without docker
```bash
# Install dependencies
npm install

# Create .env file
cp .env.example .env
# build app
npm run build

# Start app
npm run start
# Start in development mode
npm run start:dev

# Open http://localhost:3000 in your browser
```
