# Hosting the game from your own PC

This puts the game online from your computer with one command, using a free
**Cloudflare quick tunnel**. You get a public link like
`https://brave-otter-sample.trycloudflare.com` that anyone can open, with no
router setup, no domain and no account. Your home IP address stays hidden:
players connect to Cloudflare, and Cloudflare passes the traffic to your PC
through a connection your PC opened itself.

Think of it like a C++ program that dials out to a relay server and keeps the
socket open: since your PC starts the connection, your router lets it through,
and the relay forwards everyone else's traffic down that socket.

Things to know first:

- The game is online **only while your PC is on and the window is open**.
  Close the window, shut the lid or let the PC sleep, and the game goes
  offline.
- **Every run gives a new link.** Send your friends the fresh one each time.
- The world resets every time you stop it, like a moomoo server restart.
- Your upload speed limits how many players it handles. A normal home
  connection is fine for a group of friends; 50 players may be too much.
- Anyone with the link can join, so share it with the people you want.

## One-time setup

You need three things: Node.js, the game's code, and `cloudflared`.

### 1. Node.js

If `node -v` in a terminal prints `v20` or higher, skip this. Otherwise
install the **LTS** version from https://nodejs.org and open a new terminal.

### 2. The game's code

If you already cloned the repo, just update it:

```sh
cd upperworld
git pull
npm install
```

Otherwise:

```sh
git clone https://github.com/xVladdddddddddd/upperworld.git
cd upperworld
npm install
```

### 3. cloudflared

**Windows** (in PowerShell or Windows Terminal):

```powershell
winget install --id Cloudflare.cloudflared
```

**macOS** (needs [Homebrew](https://brew.sh)):

```sh
brew install cloudflared
```

**Linux** (Debian or Ubuntu):

```sh
curl -L -o cloudflared.deb https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb
sudo dpkg -i cloudflared.deb
```

Then **close the terminal and open a new one** (so it notices the new
program), and check it worked:

```sh
cloudflared --version
```

It should print something like `cloudflared version 2026.10.3`.

## Every time you want to host

From the `upperworld` folder:

```sh
npm run host
```

It builds the game, starts the server, opens the tunnel, and after a few
seconds prints a box like this:

```
=========================================================
    https://brave-otter-sample.trycloudflare.com
=========================================================
```

That is the link. Copy it and send it to your friends (Discord, WhatsApp,
anything). Open it yourself too and you will all be in the same world. If the
link says it can't be found, wait half a minute and refresh; new links take a
moment to reach everyone.

To check how many people are on, open `<your link>/health`. The main menu shows the same count next to the server.

## Stopping it

Click the terminal window and press **Ctrl+C**. That stops both the game and
the tunnel, and the link stops working.

## If something goes wrong

| What you see | What to do |
|---|---|
| `cloudflared is not installed` | Do step 3, then open a **new** terminal. |
| `the server did not answer /health` | Another copy of the game is running (maybe `npm run dev` in another window). Close it, or run on another port (below). |
| `cloudflared exited` with `no such host` or `timeout` | Your internet, a school network or a firewall is blocking Cloudflare. Try another network. |
| Friends get "connection lost" right away | Make sure they use the `https://` link from the box, not `localhost`. |
| Laggy for everyone | Your upload is the limit. Fewer players, or stop big downloads/uploads while hosting. |

Extra options:

```sh
npm run host -- --verbose    # show everything cloudflared says
npm run host -- --no-build   # skip the build if you just built
```

To use another port, set `PORT` first: `PORT=8082 npm run host` on macOS and
Linux, or `$env:PORT=8082; npm run host` in Windows PowerShell.

## Keeping the PC awake

If your PC sleeps after a few minutes, the game goes offline. While hosting,
set sleep to "Never" when plugged in:

- **Windows:** Settings, System, Power, Screen and sleep.
- **macOS:** System Settings, Battery (or Energy Saver), "Prevent automatic
  sleeping when the display is off", or run `caffeinate -i npm run host`.
- **Linux:** your desktop's power settings.

## Why this works with no changes to the game

The game is a single Node.js process that serves both the web page and the
WebSocket on one port. The page connects to `/ws` on whatever address it was
loaded from, and switches to secure `wss://` when the page is `https://`. So
behind the tunnel, the page comes from `https://…trycloudflare.com` and the
game socket goes to `wss://…trycloudflare.com/ws`, and Cloudflare forwards
both to `localhost:8081` on your PC.

## When you outgrow this

A quick tunnel is for playing with friends. For a game that's always online,
with a fixed link, see [DEPLOY.md](DEPLOY.md) (a $4-6/month server). A
middle ground is a free Cloudflare account with a *named* tunnel and your own
domain, which keeps the same link every time, but it still needs your PC on.
