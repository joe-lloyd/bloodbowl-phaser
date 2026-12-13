# The house bot

A computer coach that joins online games on the production backend, so
you can play an online match without a second person. It is a Node
program with no browser. It signs in like any coach, and it plays with the
same Hard coach as the computer opponent. It runs on hasaki.

The bot is a friend you invite. Add it on the Friends page with its friend
code, and it accepts the request by itself. Then host a game, invite House
Bot from the lobby, and it joins, picks a random computer team and readies
up. You host, so the game type, team value range, turn timer, timeout
bank and the rest of the settings are yours. Start the match when you are
ready.

## How it works

- The bot is an ordinary coach account with an email and password. On its
  first run it makes up a password and keeps it in
  `~/.bb-house-bot/credentials.json`, readable only by its user. It signs in
  with the Firebase client SDK and creates the account (coach name House
  Bot) the first time. The address is `lead.mushroom+housebot@gmail.com`,
  which reaches Joe's inbox.
- `scripts/house-bot/main.ts` keeps the bot online, accepts every incoming
  friend request, and joins the first fresh match invite whenever it is not
  already seated. On start it goes back to any match or lobby it was
  already in, and closes any lobby it still hosts from when it hosted its
  own.
- In a lobby (`lobbySeat.ts`) it builds a random computer team from every
  template that plays the lobby's game type inside its team value range
  (`src/social/houseBotTeam.ts`), in Matched Play so it owes no skill pick,
  and picks again when the host changes either setting. If no template
  fits, it says so in `bot.log` and cannot ready up. It commits and reveals
  its half of the match seed, and leaves the seat if the host has not
  started after twenty minutes.
- In a match (`match.ts`) it runs the same `createOnlineMatch` as the web
  app, with the Hard coach (`createThreadSearchCoach`) on 3 worker threads.
  Both peers execute the same commands and check their resulting states.
  The bot also does what the match page does for a coach: it sends a
  heartbeat every 6 seconds, readies up for the weather and the coin toss,
  receives when it wins the toss, starts its own turn clock, pauses while
  the other coach is away or on a timeout, agrees when the other coach ends
  the match early, and rolls its MVP when progression is on.
- The online code reads `localStorage` and `sessionStorage`, so the bot runs
  Node with `--experimental-webstorage`, backed by
  `node_modules/.house-bot-storage`.

## Match results

The bot writes one JSON line per match to
`~/.bb-house-bot/logs/matches.jsonl`, next to `bot.log`:

```json
{"code":"QZ2229","startedAt":"2026-12-09T20:01:02.000Z","endedAt":"2026-12-09T20:41:13.000Z","ending":"finished","teams":[{"team":"Gouged Eye","roster":"Orc","coach":"Joe","score":1},{"team":"Darkwood Stalkers","roster":"Wood Elf","coach":"House Bot","score":2}]}
```

- `teams` lists the host's team first. The bot's team has the coach
  `House Bot`; the other coach shows whatever their team builder says, or
  `null`.
- `ending` is `finished` at full time, `conceded` when a team conceded
  (with `concededBy`, the conceding team), `opponent left` when the match
  closed before full time, whether the bot agreed to end it or the other
  coach abandoned it, and `crash` when the match stopped with an error
  (with `error`). The score is the last one the bot saw.
- A match the bot resumes after a restart gets a second line with the same
  code.

## Running it on hasaki

It runs as the systemd user service `bb-house-bot`, from a clone of `main`
at `~/house-bot`. Each run moves that clone to the latest `main`, plays one
match and exits, and systemd starts the next 30 seconds later. The bot also
exits after a day with no invite, so it never lags the deployed protocol
for long.

```sh
git clone https://github.com/joe-lloyd/bloodbowl-phaser.git ~/house-bot
cp <production .env> ~/house-bot/.env
cp ~/house-bot/scripts/house-bot/bb-house-bot.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now bb-house-bot
```

`.env` holds the production Firebase web config, the same values the
deployed site ships. Copy `~/.bb-house-bot/credentials.json` from the
machine that ran the bot before, or the bot makes a new password the
existing account will not accept.

- Follow it with `tail -f ~/.bb-house-bot/logs/bot.log`, or
  `journalctl --user -u bb-house-bot -f` for install and crash output.
- Stop it with `systemctl --user stop bb-house-bot`. `disable` keeps it off
  after a reboot.

To run it by hand instead, stop the service first and use a checkout of
`main` that matches the deployed site: the online protocol refuses a coach
on a different version.

```sh
pnpm house-bot   # joins games until stopped
```

- `HOUSE_BOT_MATCHES=1` stops after one match.
- `HOUSE_BOT_THREADS` changes the Hard search threads from 3.
- `HOUSE_BOT_HOME` changes where the login and `logs/` live, from
  `~/.bb-house-bot`.
