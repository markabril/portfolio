# Portfolio

A Nuxt 4 portfolio with a password-protected admin at `/admin`. It runs as a
plain Node server and keeps its content in three small files on disk.

**How content works, because it surprises people:** `portfolio.json` is the
**seed and the export target, not the live content.** The first time the
server boots with an empty data directory it copies `portfolio.json` into the
datastore. After that, editing `portfolio.json` changes nothing on the running
site. Edit at `/admin` instead, and use its **Export content as JSON** button
to get a readable copy back out.

Commands below are marked **(owner step)** where nobody has run them on a real
server, domain or deploy. Everything else was run in this repo; see
"What has and has not been verified" at the bottom.

---

## Read this before you deploy

These five mistakes each cost an evening, and none of them shows an error that
points at the cause.

### 1. "The login page says the admin password is not configured" (`.env` not read)

**`.env` is not read in production.** `npm start` runs
`node .output/server/index.mjs`, which does not load `.env` (only
`npm run dev` does). `NUXT_ADMIN_PASSWORD_HASH`, `NUXT_ADMIN_SESSION_SECRET`,
`NUXT_TRUST_PROXY` and `DATA_DIR` must be real process environment variables.

What you see: the sign-in page says "The admin password is not configured on
this server", and the server log says `[admin] login refused: not configured.
Missing: NUXT_ADMIN_PASSWORD_HASH, NUXT_ADMIN_SESSION_SECRET`.

Simplest fix: put the variables in one file outside the repo and let Node load
it: `node --env-file=/etc/portfolio.env .output/server/index.mjs` (the systemd
unit below does exactly this).

### 2. "Login works, then I am back on the sign-in page" (plain HTTP)

**HTTPS is required, not advisory.** The session cookie is marked `Secure`. Over
`http://` on any host other than `localhost`, the browser silently drops it.

What you see: you type the right password, the server answers success, `/admin`
bounces you straight back to the sign-in page, and there is no error anywhere.
It works fine on `http://localhost`, which is why testing locally will not warn
you. Put the site behind HTTPS (nginx or Caddy below) before you try to log in.

### 3. "The right password is always rejected" (`$` in the hash)

**The password hash contains `$` characters.** A shell, docker-compose, or any
environment loader that interpolates variables eats parts of it. The hash looks
like `scrypt$N=131072,r=8,p=1$<salt>$<hash>`, and `$N`, `$<salt>` etc. get
replaced with nothing.

What you see: the correct password gets "That password was not correct", every
time. Ten of those lock you out for 15 minutes, which makes it look worse.

Store the line exactly as `npm run admin:hash` prints it. Wherever a shell or
compose file reads it, single-quote it (`'...'`; in a compose YAML file write
each `$` as `$$`, which has not been run). To check what the server actually
received, the value must start with `scrypt$N=131072,r=8,p=1$` and be **185
characters** long. A double-quoted shell export of the real hash comes out
around 179 characters starting `scrypt=131072`. Loading the value with
`node --env-file=` does not expand `$`.

### 4. `NUXT_TRUST_PROXY`: lockout that is useless, or that locks you out

The login lockout counts failures per client IP. Behind a reverse proxy the app
only sees the proxy's address, so you must tell it to read the forwarded
address, and getting that wrong fails in either direction.

Set `NUXT_TRUST_PROXY=true` **only** when all of these hold:

- The app is reachable **only** through a reverse proxy on the same host or a
  private network, and the proxy appends the real client IP as the **last**
  `X-Forwarded-For` hop (nginx `$proxy_add_x_forwarded_for`) or overwrites the
  header.
- **Docker:** with a published port, direct public connections can arrive from
  the Docker bridge gateway, which is a private address, so a forged header
  would be trusted. That is a real bypass. Publish the port on loopback only
  (`127.0.0.1:3000:3000`) or put it on an internal network the proxy shares.

Not supported, and what happens:

- A proxy on a **public** address (Cloudflare straight in front of a public
  origin, a separate edge host). The header is ignored and every visitor shares
  one lockout bucket, so anyone can lock you out with 10 bad passwords.
- A proxy that writes `ip:port` or bracketed IPv6 into `X-Forwarded-For`.
  Everyone collapses into the shared bucket too.
- More than one app process. Cluster mode or pm2 with several instances splits
  the in-memory lockout counter and multiplies the attempts allowed. That is
  the minor consequence. The one that hurts is the content store: each process
  keeps its own in-memory copy of the content, and a save made through one is
  never seen by the others, so the site and the editor start disagreeing, and
  one process's next save can silently overwrite the other's. It looks like
  saves vanishing at random. Run **one** process.

What you see when it is wrong: the log lines `[admin] failed login from <x>`
show the proxy's address (or `unknown`) for every visitor. With the flag unset
behind a proxy, one person's typos lock out everyone, you included.

### 5. "My content vanished after a restart" (`DATA_DIR` not absolute)

The default `DATA_DIR=data` is relative to the directory the process **starts
in**. Start the service from anywhere else (systemd without `WorkingDirectory`,
pm2 from another folder, a different shell) and the app quietly creates a fresh
`data/` there and seeds it from `portfolio.json`. Your edits are not gone; they
are in the old folder, and the site looks like it reverted.

Set `DATA_DIR` to an absolute path (for example `/var/lib/portfolio`) and
confirm it before the first real edit.

---

## Requirements

Node `^20.19.0 || >=22.12.0` (see `engines` in `package.json`).

`nuxt` is pinned at exactly `4.4.5` on purpose: 4.4.6+ drops Node 20 support.
Do not bump it without first moving this project to a newer Node: the releases
that fix its advisories need Node `^22.19` (4.5.x) or `^22.22.3` (4.6.1), see
"Known vulnerabilities".

**That pin has a cost:** `nuxt@4.4.5` has known unauthenticated advisories in the
shipped runtime. See "Known vulnerabilities" below. The real remediation is
Node 22 (22.22.3 or newer for `nuxt` 4.6.1), not staying on Node 20.

## Environment

| Variable | What it does |
| --- | --- |
| `PORT` | Port to listen on. Default `3000`. |
| `HOST` | Address to bind. Default is all interfaces; set `127.0.0.1` when a proxy on the same machine is the only way in. |
| `DATA_DIR` | Folder for `content.db`, `revisions.db` and `sessions.db`. **Absolute path in production** (warning 5). Must be writable by the service user. |
| `NUXT_ADMIN_PASSWORD_HASH` | scrypt hash from `npm run admin:hash`. Contains `$` (warning 3). Without it the admin refuses everything (503). |
| `NUXT_ADMIN_SESSION_SECRET` | Random secret that signs session cookies. Without it the admin refuses everything (503). Changing it signs everyone out. |
| `NUXT_TRUST_PROXY` | `true` only in the setup described in warning 4. Leave unset otherwise. |
| `NUXT_RESEND_API_KEY` | Resend API key for the contact form. |
| `NUXT_CONTACT_FROM` | Verified Resend sender, e.g. `Portfolio <hello@yourdomain.com>`. |
| `NUXT_CONTACT_TO` | Where contact form messages are delivered. |

`.env.example` lists the same variables. For `npm run dev`, copy it to `.env`.
In production none of this comes from `.env` (warning 1).

## First run

```bash
npm ci
npm run admin:hash          # type a password of 12+ characters; typing should not be echoed
openssl rand -hex 32        # the value for NUXT_ADMIN_SESSION_SECRET
npm run build
npm start
```

`npm run admin:hash` prints a `NUXT_ADMIN_PASSWORD_HASH=...` line. Put that line
and the other variables where your server will read them (warning 1) **before**
`npm start`, and set `DATA_DIR` to an absolute path.

The build validates `portfolio.json` first and fails on invalid content. The
build output is `.output/` (server in `.output/server`, static assets in
`.output/public`). `portfolio.json` is compiled **into** that build as the seed,
so changing it requires a rebuild.

On first boot the datastore seeds itself from `portfolio.json`. Then open
`/admin/login`.

## Running it for real (owner step)

None of this section has been run on a real server. It is the shape of a
working setup, not a tested one.

Put the variables in a file owned by the service user, mode `600`, for example
`/etc/portfolio.env` (the process reads it as that user), one `NAME=value` per
line and **no quotes** around the hash (Node's loader takes it literally):

```
PORT=3000
HOST=127.0.0.1
DATA_DIR=/var/lib/portfolio
NUXT_ADMIN_PASSWORD_HASH=<the line printed by npm run admin:hash>
NUXT_ADMIN_SESSION_SECRET=<openssl rand -hex 32>
NUXT_TRUST_PROXY=true
NUXT_RESEND_API_KEY=...
NUXT_CONTACT_FROM=...
NUXT_CONTACT_TO=...
```

systemd, `/etc/systemd/system/portfolio.service` (`which node` for the path;
create `/var/lib/portfolio` owned by the service user first):

```ini
[Unit]
Description=Portfolio
After=network.target

[Service]
User=portfolio
WorkingDirectory=/srv/portfolio
ExecStart=/usr/bin/node --env-file=/etc/portfolio.env /srv/portfolio/.output/server/index.mjs
Restart=always

[Install]
WantedBy=multi-user.target
```

`sudo systemctl enable --now portfolio`, then `journalctl -u portfolio -f` shows
the `Listening on ...` line and the `[admin]` login log.

With pm2 instead, keep **one** instance and the same flag:
`pm2 start .output/server/index.mjs --name portfolio --node-args="--env-file=/etc/portfolio.env"`
(never `-i`/cluster mode, warning 4).

TLS (warning 2). nginx, with certificates from certbot:

```nginx
limit_req_zone $binary_remote_addr zone=contact:10m rate=5r/m;
limit_req_status 429;   # default is 503, which the contact form reports as a mail failure

server {
    listen 443 ssl;
    server_name example.com;
    # ssl_certificate / ssl_certificate_key: let certbot --nginx fill these in

    location /api/contact {
        limit_req zone=contact burst=3 nodelay;
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

Caddy is shorter and overwrites `X-Forwarded-For` with the real client address
itself: `example.com { reverse_proxy 127.0.0.1:3000 }`.

The `limit_req` block is a first line of defence: the app also limits
`POST /api/contact` itself (5 accepted sends per client per 15 minutes), but a
limit at the proxy stops a flood before it reaches Node at all.

### Docker (owner step)

Nothing here has been run; there is no Dockerfile in the repo. If you write
one, build with `npm ci && npm run build` and start with
`node .output/server/index.mjs`.

**The data directory must be a mounted volume. This is not optional.** The
container filesystem is thrown away on every restart or redeploy, and without a
volume the datastore is re-seeded from `portfolio.json` each time: every edit
you made in the admin silently reverts.

This is a **fragment, not a complete file**: the service also needs your own
`build: .` (or `image:`) and, usually, `restart: unless-stopped`.

```yaml
services:
  portfolio:
    # build: .  or  image: ...   <- you supply this
    ports:
      - "127.0.0.1:3000:3000"        # loopback only (warning 4)
    volumes:
      - portfolio-data:/data
    environment:
      DATA_DIR: /data                 # absolute, matches the mount
      NUXT_TRUST_PROXY: "true"
      NUXT_ADMIN_SESSION_SECRET: "..."
      # each $ written as $$ so compose does not interpolate it (warning 3)
      NUXT_ADMIN_PASSWORD_HASH: "scrypt$$N=131072,r=8,p=1$$<salt>$$<hash>"
volumes:
  portfolio-data:
```

Check what the container received before you debug logins:
`docker compose exec portfolio printenv NUXT_ADMIN_PASSWORD_HASH` must start
`scrypt$N=131072,r=8,p=1$`.

## Backups

The files in `DATA_DIR` are the only live copy of your content. Two layers:

**1. Copy the data directory daily.** Archive it (a `tar` of the live files
taken while the server was running was restored cleanly):

```bash
mkdir -p /var/backups/portfolio
tar -czf /var/backups/portfolio/data-$(date +%F).tar.gz -C /var/lib/portfolio .
find /var/backups/portfolio -name 'data-*.tar.gz' -mtime +30 -delete
```

As a cron entry (owner step), note that **`%` must be written `\%` in crontab**:

```
15 3 * * * tar -czf /var/backups/portfolio/data-$(date +\%F).tar.gz -C /var/lib/portfolio . && find /var/backups/portfolio -name 'data-*.tar.gz' -mtime +30 -delete
```

Copy those archives off the machine too; a backup on the same disk dies with it.

**2. Export a readable copy.** In `/admin`, **Backup and history** panel, click
**Export content as JSON**. It downloads `portfolio.json`. Commit it over the
repo's `portfolio.json` so the seed stays current and your content has version
history.

## Editing content

Go to `/admin/login`, sign in, pick a section from the nav: **Site & SEO**,
**Profile**, **About**, **Skills**, **Projects**, **Experience**, **Education**,
**Certifications**, **Contact**, **Theme**. Each section saves on its own, and
the public site updates immediately with no rebuild. Every save is kept: the
**Backup and history** panel lists the last 20 versions.

Notes on specific fields:

- `projects[].featured` decides whether a project appears on the home page
  bento grid. Non-featured projects still get their own page at
  `/projects/<slug>`, reachable from the "All work" tile.
- `projects[].size` controls tile size on the home grid: `wide` spans two
  columns, `tall` spans two rows, `standard` fills one cell. It is ignored for
  non-featured projects.
- `projects[].slug` must be lowercase kebab-case; the editor shows the error
  against the field.
- `experience[].end` set to `null` renders as "Present".
- `projects[].body` and `about.body` are Markdown. Raw HTML in them is
  discarded, by design, so a pasted `<script>` or `<img onerror=...>` just
  disappears.
- `theme.accent` and `theme.accentAlt` drive the whole gradient palette.
- `meta.locale` sets the `<html lang>` attribute on every page.
- `meta.ogImage` and each project's cover image are resolved as absolute URLs
  against `meta.url` for social-preview crawlers, which ignore relative
  `og:image` paths.
- The top nav is derived from content, not hand-maintained: "About" appears
  only when `about.body` is set, "Work" only when at least one project
  exists, "Stack" only when a skills group exists, and "Experience" only when
  there is experience or education content. "Contact" always shows.

Editing `portfolio.json` by hand is only useful for the next fresh install
(see Recovering). To check it: `npm run validate:content` prints the exact path
of any problem, e.g. `projects.1.slug: slug must be lowercase kebab-case`.

## Recovering

**A bad edit.** `/admin` > **Backup and history** > **Earlier versions** >
**Restore** next to the version you want, then confirm the dialog. It goes live
at once. What it replaced is kept as the newest entry in the list, so you can
undo a restore by restoring that entry.

**The data directory is lost or corrupt, and you have an exported JSON.**
The seed is compiled into the build, so replacing the file is not enough. Run
this **from the repo root** (the folder containing `package.json`), with the
service stopped:

```bash
cp ~/Downloads/portfolio.json portfolio.json
npm run build
rm -rf "${DATA_DIR:?DATA_DIR is not set}"/*     # deletes the live content
```

Then start the service. **`DATA_DIR` is normally set only for the service (in
`/etc/portfolio.env`), not in your shell.** The `:?` makes `rm` abort with an
error when it is unset; without it an unset variable turns that line into
`rm -rf /*`. If you get the error, either type the real path in place of the
variable (`/var/lib/portfolio` in the examples above), or run `ls` on it first
to be sure it is the right folder.

The first boot re-seeds from the new `portfolio.json`. (Sessions are lost too,
so you sign in again.)

**The data directory is lost or corrupt, and you have a `tar` backup.** Stop
the service, empty `DATA_DIR`, `tar -xzf data-YYYY-MM-DD.tar.gz -C "$DATA_DIR"`,
start the service. This was run and the restored site showed the backed-up
content.

**Locked out (10 bad passwords, or a lost password).** The lock is in the
server's memory: **restarting the service clears it**. If you lost or changed
the password, run `npm run admin:hash` again, put the new line where the server
reads it (warning 1), and restart.

**Changing the password does not sign anyone out.** A session is checked against
its signature and `sessions.db`, never against the password hash, so every
session already issued keeps working for up to 7 days. If the old password may
have been seen, also rotate `NUXT_ADMIN_SESSION_SECRET` (`openssl rand -hex 32`;
every cookie stops verifying) or delete `sessions.db` from `DATA_DIR` with the
service stopped (every session row is gone), then restart.

## Contact form

`POST /api/contact` sends mail through Resend and needs `NUXT_RESEND_API_KEY`,
`NUXT_CONTACT_FROM` (a sender on a domain verified in Resend) and
`NUXT_CONTACT_TO`. The endpoint distinguishes two failure modes for the visitor:

- **400** — the visitor's own input failed server-side validation (bad email,
  empty message, honeypot tripped, etc). The form shows "Please check the
  fields above and try again," and what they typed is preserved.
- **5xx** — either the three environment variables are missing (503,
  "Contact form is unavailable") or Resend itself rejected the send (502,
  "Could not send message"). Either way the form falls back to showing the
  direct email address, so a visitor can always reach out even if mail is
  down. No secret, API key, or provider response body ever reaches the
  client in either case — only a generic status and message.

The endpoint is rate limited in code: **5 accepted submissions per client per
15 minutes**, then `429` (the form shows the direct email address, as for any
other failure). Only a submission that passed validation counts, so fixing a
typo never spends the budget. It has its own counter, separate from the login
lockout, and it is in memory and per process like that one (one process only,
warning 4). Request bodies over 16 KB are refused with `413` before they are
read; the login endpoint does the same above 8 KB. The nginx `limit_req` block
above is still worth having as a first line in front of the app.

## Security notes

- Password: hashed with scrypt (N=2^17, r=8, p=1), compared in constant time.
  The plaintext is never stored or logged.
- Session: a random id signed with HMAC and stored server-side (`sessions.db`),
  so it can be revoked (sign out) and expires after 7 days. The cookie is
  `HttpOnly`, `Secure` and `SameSite=Strict`, path `/`.
- Lockout: 10 failed logins per client IP within a rolling 15-minute window,
  then HTTP 429 until the oldest failure ages out. In memory, per process.
  Client IP comes from the socket unless `NUXT_TRUST_PROXY` says otherwise.
- Guard: every `/api/admin/*` request except login and logout needs a valid
  session, checked on the server. Hiding the page in the browser is not the
  control.
- Fails closed: if the hash or the secret is missing, the admin answers 503
  rather than letting anyone in.
- Search engines: `/admin` is `Disallow`ed in `robots.txt` and every admin page
  carries `noindex, nofollow`.
- Known limitation: the session id is not rotated on login. With a single user
  and a 7-day expiry this was judged acceptable.

## Before going public — owner checks

Nobody has run these, and tests cannot cover them. Each says what "good" is.

**Admin and deployment**

Do the first four on your **real HTTPS site, not on localhost.** On localhost
they pass even when TLS or the `Secure` cookie is broken, which is exactly the
failure warning 2 is about.

- [ ] Sign in, edit a field, save. **Good:** the public page shows the change
  with no rebuild. Make a project slug invalid and save. **Good:** a message
  next to the field, not an error page. Sign out and open `/admin`. **Good:**
  you land on the sign-in page.
- [ ] `curl -i https://YOUR-SITE/api/admin/content` with no cookie. **Good:**
  `401`, and the body contains no content.
- [ ] **Contact form, for real.** Submit a message from the live site. **Good:**
  it arrives at `NUXT_CONTACT_TO`, and replying goes to the visitor's address,
  not yours. If the form shows your direct email instead, the Resend variables
  did not reach the process (warning 1) or the sender domain is not verified in
  Resend.
- [ ] **Lockout through your proxy.** Send 11 wrong passwords, each with a
  different `X-Forwarded-For`:

  ```bash
  for i in $(seq 1 12); do
    curl -s -o /dev/null -w "$i:%{http_code} " -X POST https://YOUR-SITE/api/admin/login \
      -H 'content-type: application/json' -H "X-Forwarded-For: 198.51.100.$i" \
      -d '{"password":"wrong"}'
  done; echo
  ```

  **Good:** `1:401 ... 10:401 11:429 12:429`. If you see 401 all the way down,
  the lockout can be dodged by header spoofing in your setup (fix the proxy or
  `NUXT_TRUST_PROXY`, warning 4). This **locks out your own address for 15
  minutes**; `sudo systemctl restart portfolio` clears it at once. (Run against
  the app directly this printed exactly that; through your proxy it has not
  been run.)
- [ ] **Data survives a restart.** Save an edit in the admin, then restart the
  service (`sudo systemctl restart portfolio`). **Good:** the edit is still
  there, and `ls /var/lib/portfolio` shows `content.db`, `revisions.db` and
  `sessions.db`. If the site reverted, `DATA_DIR` is relative or not mounted
  (warning 5; Docker volume).
- [ ] **Backup drill.** After the first scheduled run, `ls -l /var/backups/portfolio`.
  **Good:** a non-empty `data-YYYY-MM-DD.tar.gz`, and `tar -tzf` on it lists
  the three `.db` files. A cron line that silently produces nothing (the `%`
  mistake) is the usual cause when it does not.
- [ ] `npm run admin:hash` in a real terminal. **Good:** nothing you type is
  echoed.
- [ ] Edit a field without saving, then press the browser Back button.
  **Good:** you are asked before leaving. (The code is there but the test
  harness cannot exercise it.)
- [ ] `npm audit --omit=dev`. **Good:** no critical or high advisories in
  anything that ships. **As of now this is not met, and the `nuxt` pin is the
  cause:** see "Known vulnerabilities" below.

**Accessibility and performance** (not yet run)

- [ ] **Lighthouse**, mobile: Performance >= 95, Accessibility 100.
- [ ] **Keyboard pass** on `/`, `/projects`, and `/projects/<slug>`: the skip
  link is the first focusable element and works, every interactive element
  shows a visible focus ring, and the contact form's honeypot field is
  never reachable by Tab.
- [ ] **Nav fits at 360px wide** without overflow or clipping.
- [ ] **Reduced motion**: with the OS "reduce motion" setting on, everything is
  still visible and none of it animates in.
- [ ] **JS disabled**: all content is still present and readable.
- [ ] **Contrast**: the muted text color on glass cards against the aurora
  background meets WCAG AA at the sizes actually used.

## Known vulnerabilities (read before putting this on the internet)

`npm audit --omit=dev` reports 17 advisories (5 critical, 10 high, 2 low). Do
not dismiss them as "dev tooling": Nuxt's runtime and Nitro's server are
**bundled inline** into `.output/server/chunks/_/nitro.mjs`, so they are absent
from `.output/server/package.json` yet still run in production.

`nuxt` is pinned at `4.4.5` only because Node 20 forces it (see Requirements).
That version has known, **unauthenticated** advisories in the shipped runtime:

- remote code execution through server-island props, plus unauthenticated CPU
  exhaustion and out-of-memory crashes in island parsing (all fixed in 4.5.1);
- a runtime payload cache that can disclose another visitor's server-rendered
  data (affects 4.4.0 to 4.5.0, which includes 4.4.5);
- a route-rule middleware bypass, and `navigateTo` / `NuxtLink` cross-site
  scripting and open redirects (fixed in 4.4.7).

The island endpoint is live in the production build: on this build
`GET /__nuxt_island/Foo.json?props=%7B%7D` answers `204`.

**The real fix is to move the server to Node 22 and upgrade `nuxt` to 4.6.1 or
later.** The fixed versions need Node `^22.19` (4.5.x) or `^22.22.3` (4.6.1);
check with `npm view nuxt@4.6.1 engines`. Then `npm install nuxt@4.6.1`, rerun
`npm test` and `npm run build`, and update `engines` in `package.json` and the
Requirements section. Until then, treat the public site as exposed to those
advisories. This upgrade has not been done or tested.

One advisory can be fixed on its own today: `source-map-js` (high, denial of
service). `npm audit` reports a non-breaking fix, and `npm update source-map-js`
took it from 1.2.1 to 1.2.2 and the count from 17 to 16 in a scratch copy. It
was **not** applied to this repo's lockfile.

## Development

```bash
npm install
npm run dev
npm test
```

`npm run dev` reads `.env` and keeps its data in `data/` (gitignored).

## What has and has not been verified

Run in this repo on Windows with Node 20.19.0, against the production build:
`npm test`, `npm run build`, `npm start`, `npm run validate:content`,
`npm run admin:hash` (with piped input, so not the hidden-typing behaviour),
`npm ci` in a clean copy followed by build and start, and `openssl rand -hex 32`.
Behaviour confirmed with `curl`: `.env` is not loaded by `npm start` and
`node --env-file` does load it (including the `$` hash); a mangled hash gives a
401 with the correct password; a Secure cookie set over plain HTTP on a
non-localhost name is discarded; the unauthenticated 401; edit then public
change with no rebuild; 422 on an invalid slug; the 429 lockout on the 11th
attempt, with and without `NUXT_TRUST_PROXY`, and a restart clearing it; a
relative `DATA_DIR` creating a new empty store in the working directory; `HOST`
binding; the tar backup, wipe, reseed and restore; the island endpoint answering
204 on the production build; `npm update source-map-js` in a scratch copy; the
`${DATA_DIR:?...}` expansion aborting when the variable is unset (checked with
`echo`, the `rm` itself was not run).

**Not run:** the Node 22 / `nuxt` 4.6.1 upgrade, the contact-form send, the
lockout loop through a proxy, the systemd unit, pm2, nginx, Caddy, certbot, cron, Docker and the
compose file, anything on a real server or domain, and the browser-only items
in the checklist above. The Secure-cookie behaviour was shown with `curl`, not
a browser.
