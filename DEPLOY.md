# Putting the game online

Just want friends to play from your own PC for now? See
[HOSTING.md](HOSTING.md): `npm run host` and share the link. This page is
for a server that stays online on its own.

The game is one Node.js process. It runs the world at 20 ticks per second,
serves the built client, and accepts WebSockets on `/ws`, all on one port.
Putting it online therefore means: get a machine, run `npm run build` and
`npm start` on it, and keep it running.

Useful facts:

- `PORT` sets the port (default 8081). `MAX_PLAYERS` sets the player cap
  (default 50, about the size of a moomoo server).
- `GET /health` returns `{"ok":true,"players":3,...}` for uptime monitors.
- The client connects to `/ws` on whatever host served the page, and over
  `wss://` when the page is `https://`, so HTTPS needs no extra setup in the
  game itself.
- A real-time game wants a server that never sleeps. Free tiers that sleep
  when idle (like Render's) are bad: the first player waits 30 seconds and
  the world resets every time it sleeps.

## Option A: a small VPS (recommended)

A 1 vCPU / 1-2 GB machine is plenty for one 50-player world. Hetzner,
DigitalOcean, Vultr and OVH all have one for about $4-6 a month. Pick a
region close to where you and your friends play.

On a fresh Ubuntu 24.04 machine, logged in over SSH:

```bash
# Node.js 22 and git
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs git

# The game
git clone https://github.com/xVladdddddddddd/upperworld.git
cd upperworld
npm ci
npm run build
PORT=80 sudo -E npm start      # quick test: open http://<server-ip>/
```

To keep it running after you log out and after reboots, make it a systemd
service (Ctrl+C the test first):

```bash
sudo tee /etc/systemd/system/upperworld.service > /dev/null <<EOF
[Unit]
Description=Upperworld game server
After=network.target

[Service]
WorkingDirectory=$HOME/upperworld
ExecStart=/usr/bin/npm start
Environment=PORT=8081
Restart=always
User=$USER

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl enable --now upperworld
sudo systemctl status upperworld     # should say "active (running)"
journalctl -u upperworld -f          # live logs
```

### HTTPS and a domain (optional, but browsers like it)

Buy a domain, point an `A` record at the server's IP, then let Caddy fetch a
certificate and forward traffic to the game (WebSockets included):

```bash
sudo apt-get install -y caddy
echo 'play.example.com {
  reverse_proxy localhost:8081
}' | sudo tee /etc/caddy/Caddyfile
sudo systemctl restart caddy
```

Now `https://play.example.com` is the game.

### Updating

```bash
cd ~/upperworld
git pull
npm ci
npm run build
sudo systemctl restart upperworld
```

A restart resets the world (buildings, tribes, scores), the same as a
moomoo server restart.

## Option B: Docker

The `Dockerfile` builds an image with everything in it, listening on port
8080. Use it on hosts that run containers and don't sleep (Railway, Fly.io,
or your own VPS with Docker installed):

```bash
docker build -t upperworld .
docker run -d --restart=always -p 80:8080 --name upperworld upperworld
```
