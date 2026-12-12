# Local Online multiplayer implementation

This first version runs on your Windows computer. No SSH connection, Debian installation, DNS change, or firewall change is needed for this stage.

## 1. Install the service dependency

In PowerShell, from the game folder:

```powershell
cd "C:\Users\Daniel\Documents\PokeRogue 2P\pokerogue-beta"
npm.cmd ci --prefix online-server --ignore-scripts
```

Node must satisfy the project's requirement (24.9 or newer). The service uses the maintained [`ws` WebSocket library](https://github.com/websockets/ws), with a separate package lock so deployment does not require the game's asset folder or development dependencies.

## 2. Start the lobby service

```powershell
npm.cmd run start:online
```

Leave that terminal open. It should print `Online lobby service: http://127.0.0.1:8788`. This listens only on this computer. Ctrl+C stops it and clears its temporary lobbies.

In another PowerShell window, check it:

```powershell
curl.exe --noproxy "*" http://127.0.0.1:8788/health
```

Expected: `ok: true`, protocol `pokerogue-online-v1`, build ID `release-2026-11-19-sync1`.

## 3. Start the game

In a second terminal, from the same game folder:

```powershell
npm.cmd run start:dev:large
```

If your usual development server is already running on port 8000, use that instead. Open `http://127.0.0.1:8000/`. Development defaults to the local service above. Public builds have no service address until explicitly configured.

## 4. Try a two-player lobby

1. Set a name through **Player Name** on the title screen.
2. Choose **Multiplayer → Online → Host Game → 2P → Create Lobby**.
3. The game reloads into the host seat. The status bar lists required seats; controls wait for the other player.
4. Open another game tab at the clean address `http://127.0.0.1:8000/` (do not copy the host's URL or duplicate its tab).
5. Choose **Multiplayer → Online → Join Game**, select the host, and confirm **P2**.
6. Once both games reach the title screen, the host can choose **New Game → Classic → 2P** (Co-op) or **P.Vs.P**. The selected lobby determines player count, EP availability, and team size; the host chooses the compatible run mode at this step.
7. Use **Leave lobby** in the status bar to return that tab to ordinary play. The remaining player is told that the connection ended.

After starter selection, only the host selects a personal save slot and confirms any overwrite. Guests, including EP, use a reserved local guest autosave outside the five personal slots. They wait until the host confirms and every seat is ready; no client enters the battle early. Host slot navigation is private and cancellation returns everyone to the title screen. The old host save is retained until the new run actually autosaves. Startup times out after two minutes of waiting for slot confirmation/readiness; a disconnect also closes the lobby.

Tabs at the same origin share the saved local profile/name. For distinct names and independent saves, use two browser profiles or a private window. Membership credentials are tab-specific. All players should use the same game files. Online does not require port 8787 or the old LAN relay.

Repeat with 3P, 1P + EP, 2P + EP, or 3P + EP as needed. Every configured human seat must connect before title controls unlock. P1 belongs to the host; 2P + CPU remains unavailable. EP does not upload its own player profile, matching the existing game transport.

| Lobby seats | Available run modes |
| --- | --- |
| P1 + P2 | `2P` (Co-op), `P.Vs.P` |
| P1 + P2 + P3 | `3P` (Co-op), `P.Vs.P.Vs.P` |
| P1 + EP | `P.Vs.EP` |
| P1 + P2 + EP | `2P.Vs.EP` |
| P1 + P2 + P3 + EP | `3P.Vs.EP` |

The service records the chosen mode and the directory displays it once the run starts. Seats cannot change when selecting a mode. CPU vs EP remains a solo mode, and Online Daily runs remain unavailable.

## 5. Continue or load an existing run

Update the relay files, restart the lobby service, and refresh/rebuild every client after this update. The default build ID is now `release-2026-11-19-sync1`; older clients/services cannot join the updated ones. If your service or build environment explicitly sets `ONLINE_BUILD_ID` / `VITE_ONLINE_BUILD_ID`, update both to the same new ID too. Create a fresh lobby. The new-run ready/commit messages require the updated service; updating only the game is insufficient.

1. The host must have the saved run. Create a lobby matching its player count, EP setting, and team size (3 or 6). A human-only 2P/3P lobby can resume either Co-op or Vs; the saved run determines the mode.
2. Connect every required seat and wait for the title controls to unlock.
3. On the host, choose **Continue** for the last saved slot, or **Load Game** to pick another. If no last slot is known, Continue opens the slot browser.
4. Only the host browses slots. The service sends the host's actual saved run to everyone; guests do not need a matching local save or slot number.
5. Guests, including EP, do not need any empty personal slots. The host keeps the selected slot; guests use the reserved local guest autosave for subsequent autosaves. The five personal slots are never overwritten by joining a run. Independent browser profiles are best for testing separate players' saves.
6. The game refreshes player profiles, restores the shared save, and verifies the transferred bytes and restored gameplay summaries. Play resumes only after every seat acknowledges the same state. Local progression profiles are not replaced with the host's profile.

A mismatched save is rejected before restoration; dismiss the message to return everyone to the title menu. CPU saves, Vs saves in EP lobbies, and older saves missing per-player parties are not supported. If a player cannot restore the save, disconnects, or times out, the lobby closes without starting the run. The status bar retains the reason; use **Leave lobby**, resolve it, and create another lobby. Shared saves are limited to 3 MiB and are relayed in memory, not stored on the service.

The guest autosave uses the local `guestSessionData_<profile>` key (internal slot ID 5), is excluded from ordinary Continue/Load, and is never sent to the account session-slot API. Permanent Pokédex/profile progress still saves independently. A failed/cancelled startup leaves the previous guest autosave intact; successful gameplay replaces it on autosave. Leaving/disconnecting retains the copy, while normal run completion clears it. To resume, rejoin a host who has the run in a personal slot. There is no guest recovery/export menu yet. Existing multiplayer saves in personal slots are left untouched; this update does not migrate or delete them.

## 6. Verify failures

- Two clients claiming the same seat: exactly one succeeds; the other refreshes and chooses another seat.
- Two separate lobbies: their gameplay messages stay separate.
- Host still loading: lobby is greyed out until its initial title menu is ready.
- Host starts navigating after everyone connects: lobby locks; no late joins.
- Service unavailable: directory clears stale listings, reports unavailable, and Back still works. LAN remains available independently.
- Player disconnects: the entire lobby closes. There is no mid-run reconnection/state recovery yet.
- Reserved guest never connects: its seat becomes available after two minutes. An absent host removes the lobby.

Automated checks:

```powershell
npm.cmd run test:online
```

Focused automated tests cover lobby operations, compatible Co-op/Vs/EP choices, shared-save transactions, actual game save restoration (including Vs token purchase state), private host slot navigation, and failure reporting. The original two-tab browser check covered creating a 2P lobby, finding it in the directory, joining P2, both clients reaching starter selection, relaying a selection movement, and leaving/closing the lobby. Continue/Load have also been confirmed working through manual testing. The new Online Vs flow, full battles, EP gameplay, and connections over the internet still need playtesting.

## How the pieces fit

- `server.mjs`: HTTP directory/create/join endpoints, seat reservations, build checks, WebSocket authentication, heartbeat, cleanup, and per-room relay.
- `src/utils/online-lobby-client.ts`: requests, tab membership storage, launch URLs, and local connection/leave controls.
- `src/ui/handlers/online-lobby-ui-handler.ts`: refreshes listings every two seconds and submits the selected seat.
- `src/phases/title-phase.ts`: creates lobbies, keeps new-run settings consistent, and coordinates shared saved-run restoration.
- `src/utils/online-save-session.ts`: saved-run compatibility, hashing, and the per-tab bridge between the title menu and its authenticated socket.
- `src/two-player-input-transport.ts`: authenticates before exchanging existing multiplayer messages and waits for all seats to reach the title screen.

The service validates each reserved seat and assigns sender identity/role. It is not an authoritative game simulation or an account/login service. Profiles and input messages are relayed but not stored on disk. Names are display names, not unique authenticated accounts.

## Current limits and the next server stage

This is a local development milestone. Online Continue/Load use the host's save and require matching lobby settings. Lobby state exists only in memory; restarting the service closes rooms. Disconnecting or refreshing a connected game requires a new lobby. Saved-run verification and the initial title screen check do not replace the game's existing synchronization checks during a run.

The default release ID is `release-2026-11-19-sync1`, not an automatic source/assets fingerprint. Before distributing builds, set **the same unique release ID** in `VITE_ONLINE_BUILD_ID` (game build) and `ONLINE_BUILD_ID` (service); change it whenever synchronization-relevant game content changes. If you configured a custom ID for the previous version, change it for this update as well. This release intentionally does not join older `local-dev-v5` lobbies.

### Disconnect diagnostics and heartbeat grace

The relay probes connections every 15 seconds and allows an unanswered ping 60 seconds before terminating that connection. Repeated probes do not restart that deadline; an actual pong does. Incoming gameplay messages alone do not satisfy the heartbeat. An actually closed socket still closes the lobby immediately, and there is no automatic reconnect or command replay. Private turns remain blocked until all required players submit and agree.

The first disconnect emits one `[Lobby disconnect]` JSON record to the service log. It includes the room ID, seat, close code, reason, last-pong/message ages, outstanding-ping age, last recognized message type, rate-window counts, and buffered bytes. It does not include names, tokens, raw messages, client close text, or profile/save contents. Other players receive the same diagnostic fields with a notice such as `P3 disconnected: Heartbeat timeout.` A disconnected device may only receive its own socket close code if its connection was already lost.

Clients retain the notice and local socket close code in `window.pokerogueTwoPlayerInput.transportStatus().lastDisconnect`, the sync-debug panel, and the `[PokeRogue 2P disconnected]` console entry. Preserve these before reopening the game. The local close code for a remaining peer may be `4000` (lobby closed); `lastDisconnect.relay.code` describes the initiating connection instead.

Deploy the relay and matching Windows/Android clients together. If the systemd service sets `ONLINE_BUILD_ID`, update that override too. The health endpoint must report `release-2026-11-19-sync1`. Do not restart while lobbies are active.

Later Debian deployment needs only this service folder, Node, a dedicated service user, systemd, and an HTTPS/WSS reverse proxy. Configure a game service domain independently of the Proxmox management address. Keep the Node listener on loopback behind the proxy, set `ONLINE_ORIGINS` to the approved game origins, add public-facing request limits, and set `VITE_ONLINE_SERVICE_URL` to the HTTPS service address when building the game. Then test from two different internet connections. No deployment or public exposure is performed by these local steps.

Configuration:

| Setting | Default | Purpose |
| --- | --- | --- |
| `ONLINE_HOST` | `127.0.0.1` | Service bind address |
| `ONLINE_PORT` | `8788` | Service port |
| `ONLINE_ORIGINS` | `http://localhost:8000,http://127.0.0.1:8000` | Comma-separated allowed browser origins |
| `ONLINE_BUILD_ID` | `release-2026-11-19-sync1` | Accepted game release ID |
| `VITE_ONLINE_SERVICE_URL` | Local URL in development; absent otherwise | Game's service address |
| `VITE_ONLINE_BUILD_ID` | `release-2026-11-19-sync1` | Game release ID, compiled by Vite |

Restart the relevant process after changing environment variables. Use no server passwords or SSH credentials in game configuration.

## Testing simultaneous fight choices

Start the updated relay with `npm run start:online`. In a separate PowerShell window in the game directory, start the development client with:

```powershell
$env:VITE_TEST_WILD_DOUBLE="1"
npm run start:dev
```

On the host, select **Settings > General > Turn Mode > Private** (default: Sequential). Connect two human seats through the Online lobby and start a fresh co-op run. The optional wild-double override starts on wave 2 with two opponents; it is not required for Private mode. Each player should see their own seat color and cursor. Try two attacks aimed at different opponents, a throw and an attack, then two throws at the same opponent. A successful first catch should leave the second player's ball unspent. Check cancelling the target selector on each seat, too.

To return to sequential input, switch Turn Mode to Sequential in the shared Esc menu. Closing the menu discards any unfinished private picks and resumes that turn in the normal menus. Switching to Private during sequential input takes effect on the next eligible turn.

Player-side Tera and Z-Move choices stay private when the relay and every seat support `privateSpecialMoveV1`. With an older relay or client, choosing either still offers the normal menus for that turn. Browsing or cancelling a special move does not spend its charge.

With `privateDeferredMoveV1` on every seat and the relay, random targets and automatic Fight choices (Shadow Pokémon or Berserk Gene) resolve only during shared command replay. Usable queued moves need no input from that battler. Variable targets preview terrain and the user's selected Tera command.

While P1 is choosing a target (or has already locked in), press Esc on P2. Both clients should show the ordinary menu in P2's seat color. P1's input should do nothing. Change a gameplay setting, return to the main menu, then close with Esc or Cancel. Both seats should return to fresh private commands on the same turn with inventories unchanged. Repeat with the seats reversed. Try opening the Pokédex and Egg List, pulling an egg with the opening player's vouchers, and backing out to Esc. Manage Data exports and Community links should run only on the opening device. Imports, account actions, and device settings remain unavailable.

For the Shiny Badge duel instead, uncomment the Shiny Badge test block in `src/overrides.ts`, unset `VITE_TEST_WILD_DOUBLE` and set `VITE_TEST_SHINY_BADGE=1` before starting Vite. Bring a reserve on each team and have both players claim the badge.

For a three-player test, create a 3P online co-op room with three human clients, set **General → Turn Mode → Private**, and enter an ordinary wild battle with all three allies active. Try having P3 pick first, choose an adjacent target, and open Esc while another player has locked in. Turn off the Contest Hall test override if you want to go straight to wild battles.

All clients must approve the complete set of commands before it is applied. Three-seat fights require an updated relay and three clients advertising support; an older relay or mixed room stays sequential for unsupported fights. A rejected draft or a request for normal menus falls back to sequential choice for that turn.

Ordinary AI trainer battles, including rivals and gym leaders, also accept private turns in 2P and 3P when the relay and all clients support `privateTrainerFightV1`. Trainer switches, medicine and ball restrictions still use the normal battle rules. Ordinary wild bosses at the end of a biome (e.g. wave 10) use the same co-op draft when every human player advertises `privateBiomeBossTurns` in their profile. Mixed builds, off-cycle wild bosses, other scripted bosses, and the Great Haunt retain their previous controls.

Classic final bosses (including the real Unown finale) allow 2P/3P co-op private selection when every player advertises `privateFinalBossTurns` in their profile and the existing deferred-move protocol is enabled. Single-boss and multi-enemy stages use the same command messages; this needs updated game clients, not a new relay. Boss AI, bonus attacks, transitions and dialogue still resolve through shared phases. Mixed clients, a seat without an active battler, and other unsupported draft states retain sequential selection. The intervening Unown crystal boss rush remains unchanged. Enemy Player finales retain their existing private selection support.

For Enemy Player, create a 1P, 2P or 3P + EP online room. The relay and all seats must support `privateEpFightV1`. In wild and trainer battles, each side drafts its own active battlers in field order before submitting. Test a 1P + EP double with two picks per side, then a trainer fight where EP spends medicine for one battler and attacks with another. Press Esc from EP midway through the draft: all clients should see EP's menu and restart the draft together on close. Except for the audited trainer events below, scripted encounters, the Great Haunt, and turns with a seat with no active battler use sequential input. Opening switches use the separate capability described below.

`privateEpTrainerEncounterV1` enables private EP commands for A Trainer's Test, Bug-Type Superfan, Chefs on Vacation, Mysterious Challengers, Pallet Exhibition, Deja Vu, Weird Dream, and Life Is Wonderful. Every seat and the relay must support this capability and deferred moves. Participating players draft their own commands; EP drafts the active enemies; nonparticipating players validate the turn without contributing a battle action. Event entry choices, battle scripts, enemy medicine eligibility and rewards are unchanged. Custom turn/faint hooks, skipped enemy turns, players fighting on the enemy side, and other event battles retain sequential input. Test subset participation as well as full 2P/3P parties. Mixed clients retain sequential commands; update the relay and all clients together.

`privateEpWildEncounterV1` extends that EP draft to the audited wild/boss battles in Clowning Around, Trash to Treasure, Absolute Avarice, Berries Abound, Dancing Lessons, Fight or Flight, Fiery Fallout, Slumbering Snorlax, The Strong Stuff, Uncommon Breed, Dark Deal, GTS Malfunction, and Teleporting Hijinks. All seats must advertise this capability and deferred moves; trainer-event support alone does not enable it. Opening battle effects still resolve before selection, capture/flee and boss-shield rules are unchanged, and GTS choices follow current party ownership. EP controls the active wild enemies without gaining trainer reserves or medicine. Nonparticipants acknowledge without issuing commands. Duplicate player field ownership (including a solo Clowning double), custom turn/faint hooks, the Great Haunt and unaudited event battles remain sequential. Test 2P/3P + EP, partial participation, captures, and a shared Esc pause. Deploy the updated relay and refresh every client.

Ordinary Pokémon Tower floors use private turns for wild and trainer battles when the relay and every seat support `privateTowerFightV1`. The visit and floor identify each turn independently of the main-route wave. All stages of the Great Haunt stay sequential.

Wild hordes use private commands in human co-op and EP rooms only when all seats and the relay support `privateHordeFightV1`. Each player chooses one action; EP drafts one for each remaining active enemy (up to five). Test an outer-lane target, then knock out an enemy and check EP gets one fewer prompt next turn. A player team dropping out falls back to sequential commands rather than waiting on an empty seat.

At the start of a wild battle, **Switch** battle style also lets human co-op players choose their opening switches privately. Each player can keep their lead or pick one legal reserve from their own party. The original switch-in order and effects still apply. **Set** battle style never asks. This prompt requires a relay and clients advertising `privateOpeningSwitchV1`. In 2P/3P + EP rooms it also requires `privateMenuObserversV1` and `privateEpOpeningSwitchV1` on every client: EP waits and validates the player-only choices, with the same shared Esc pause available. Mixed clients retain sequential prompts. Single-player EP doubles, hordes and mystery-encounter openings retain their existing flow.

## Private reward screens

With **General > Turn Mode > Private**, ordinary post-battle rewards support simultaneous browsing in Online human-only 2P/3P co-op rooms. The relay and every client must advertise `privateRewardV1`; mixed or older rooms retain sequential rewards. Vs, CPU allies, and unsupported scripted reward lists remain sequential.

`privateMenuObserversV1` extends the existing player reward menus and supported event/contest registration choices to 2P/3P + EP rooms. EP waits without receiving a player reward or vote, but must review and apply every reward transaction and validate every ballot result. EP can request the synchronized Esc menu; reward pauses use owner `-1`, never a player party index. Ballot results contain only the regular players' choices. EP's separate token rewards on waves ending in 3/6/9 are unchanged. This does not enable additional scripted event battles. Opening switches additionally require `privateEpOpeningSwitchV1`. Older relays or any client without this capability retain sequential player menus in EP rooms. Deploy both relay files together and refresh every client.

Players keep the existing reward/shop/party menus and their seat colors. They can buy medicine repeatedly, apply ordinary held items and healing, bank supported items, reroll, lock rarities, and inspect their own Summary/Pokedex. Choosing a free reward or skipping finishes that player's screen. The next wave waits for everyone. Per-player offer RNG, reroll counts, money, bag limits, and Pokemon IDs are tracked separately.

The relay orders submitted actions, asks all clients to validate the action and a shared-state digest, commits only on unanimous agreement, then waits for matching application digests. Browsing cursors are never relayed. A stale or ineligible action is rejected without charging money. State disagreement closes the room instead of continuing with divergent inventories.

When the relay and every client also advertise `privateRewardProgressionV1`, Rare Candy and Rarer Candy keep their follow-ups private. Each seat gets its own level/stat messages, normal move-learning Summary, and evolution confirmation (including cancellation and pausing future evolutions). Evolution uses a compact local presentation rather than the shared animation phase. Other seats can continue shopping or handle their own follow-ups. The next wave waits for every pending choice and message. Candy Jar, evolution moves, move-triggered form changes, and Shedinja creation are applied through the synchronized transactions. Older relays/clients retain the shared-menu handoff for candies.

`privateRewardTeamEditV1` additionally enables Rename and Pause/Resume Evolution in private reward Check Team. Both use authenticated, revision-checked reward transactions; browsing and cancelling do not change shared state. Nicknames retain the existing UTF-8/base64 encoding and 20-character limit. This requires the updated relay (`server.mjs` and `private-rewards.mjs`) and all clients; otherwise Check Team stays read-only. Release, form/Z-Crystal changes, and item management are not included in this capability yet.

`privateRewardItemsV1` (with progression support on every client) adds Memory Mushroom, Nature Mints, Tera Shards, Pokeblocks, and evolution items. Mushrooms use the existing relearn list and private move-learning menus; the action carries a bounded move ID, which every client validates against the owning Pokemon's current relearn list. Cancelling does not consume a reward or charge a shop purchase. Nature, Tera type, and species contest-stat effects are included in the state digest. Evolution items use the same private evolution/follow-up flow as candies. Mixed or older rooms retain the shared-menu fallback for these items. Deploy both relay files together; no live relay is updated automatically.

`privateRewardFormsV1` (also requiring progression support) adds form-item rewards, held form-item activation/deactivation, reusable form selectors, and active Z-Crystal selection in reward Check Team. Each client validates the owned Pokemon, held item, available form and revision before committing. Transformations and any resulting move-learning stay in that owner's private progression queue. Browsing does not normalize or modify held Z-Crystals. Older/mixed rooms keep the shared fallback for form rewards and omit these Check Team controls. Deploy `server.mjs` and `private-rewards.mjs` together, restart the relay, and refresh all clients to negotiate the capability.

`privateRewardPenPalFormsV1` additionally enables Field Trip Reveal/Transform controls. It requires forms and progression support on every client. The owner watches a presentation-only evolution animation, then a validated progression transaction swaps the species on every client. Older relays and mixed rooms omit these controls; the initial between-battle reveal remains shared. Deploy both relay files and refresh clients before testing private switching.

`privateRewardFusionV1` (with progression support) adds DNA Splicers through the existing fusion-customization screen. A pick/buy transaction includes the owned body and donor IDs plus bounded trait and move choices. Clients validate both Pokemon, item restrictions, chosen moves and resulting types; donor nature/passive data is derived locally, never trusted from the message. Previewing and cancelling do not consume RNG or broadcast shared-menu checkpoints. Any fallback donor move-learning remains private. Older rooms keep the shared-menu fallback. Unsplice and release are not part of this capability. This requires both updated relay files and refreshed clients.

`privateRewardPartyActionsV1` (with progression support) adds Unsplice and Release to reward Check Team. These transactions carry only an owned Pokemon ID and the owner's reward revision. Clients validate fusion status and the normal active-slot release restriction. Confirmation/cancellation stays local; committed actions reuse normal unfusion and release item-rescue rules, do not consume a reward, and return to the owner's party. All peers must advertise support; older rooms keep these entries hidden. Update both relay files and refresh clients to enable it.

`privateRewardInventoryV1` (with progression support) enables Manage Items and Partner Revives. Held-item transactions use bounded inventory indexes plus item-state fingerprints and quantities, never client-supplied item definitions. Transfer All is one transaction, with all references resolved before removals. Bag medicine and TM use are private too; TMs are spent only after learning, not on cancellation. Partner pick/buy actions include a target owner and Pokemon ID; the authenticated sender pays, clients recheck fainted status and eligibility at commit, and competing revives cannot double-charge. These actions preserve normal item restrictions and do not spend the free reward unless a partner revive itself was a free pick. Mixed-version rooms retain the shared-menu fallback. Update both relay files and refresh all clients.

`privateRewardAlphDowsingV1` (with progression support) enables bonus Alph tile collection, Alph wall spells, and Dowsing preferences. Wall placement and menu browsing remain local. Confirmed spells carry at most 48 tile characters and an optional ability-slot choice; clients derive effects and tile costs, validate the owner's Unown Box holder, and reuse private move/form follow-ups. Closing a draft spends nothing; cancelling a move after confirming its spell retains the sequential tile cost. Helpers remain once per owner per run. Dowsing selections are checked against the owner's current eligible catalog, affect future generation rather than existing offers, and can be cleared with None. None of these actions spends the normal reward choice. Older/mixed rooms retain shared-menu fallback. Deploy both `server.mjs` and `private-rewards.mjs`, restart the relay, and refresh all clients.

`privateRewardTradeV1` (with progression support) enables consent-based Pokemon trades. The proposer selects both Pokemon and waits with a Withdraw option; the recipient can inspect, accept, or decline when back at the reward screen, including while waiting after their reward choice. Offers do not interrupt party or learning menus. Only one pending offer per participant is allowed, and other players can continue shopping. Offers use Pokemon IDs and state fingerprints, so party reordering is harmless while changes to either offered Pokemon or its held items cancel the offer. Clients recheck ownership, Gold Linking Cords, and cooldown-item limits at commit. Held items follow the Pokemon, and trades spend neither money nor the free reward. Pausing or switching to shared menus cancels pending offers. Older/mixed rooms retain shared-menu fallback. Deploy both `server.mjs` and `private-rewards.mjs`, restart the relay, and refresh all clients.

`privateMoveEditV1` extends the existing reward/battle team-edit channels with Summary move controls. It requires every peer's support and the corresponding team-edit capability. Human owners may swap their own move slots before locking a battle command, or swap/forget moves from reward Check Team. Forgetting is reward-only and cannot remove the last move. Payloads identify the Pokemon, bounded move slots, and an expected moveset fingerprint; clients revalidate ownership and preserve each move's PP data. Battle move choices are refreshed after a swap, while locked commands and other players' menus remain untouched. Trade inspection, other players' Pokemon, and event-voting summaries remain read-only. Mixed-version rooms keep inspection without move editing. Deploy both relay files, restart the relay, and refresh all clients.

`privateBattleHardcoreReleaseV1` extends battle team editing with confirmed release of an owner's fainted Hardcore reserves. Active field positions and locked commands are protected. Every client validates the Pokemon ID and revision and recovers held items to that owner's bag before removing it; HP and inventory are included in the agreement digest. EP cannot send this action. Mixed-version rooms retain inspection without battle release. Reward-screen Hardcore release and held-item transfer/discard use the existing party-action and inventory capabilities. Deploy both relay files, restart the relay, and refresh all clients.

`privateBattleTeamEditV1` enables these two edits in private battle party menus as well (including player teams in Vs and EP games). `battle-team-*` uses the same review/commit/digest transaction flow, scoped to the current battle draft. Other seats may lock in their commands while an edit is pending; the relay delays the completed command batch or shared pause until pending edits finish. Edits do not consume a turn or discard locked commands. EP participates in validation but cannot edit the enemy team. Old relays or mixed-capability lobbies leave these battle options hidden. Deploy both `server.mjs` and `private-rewards.mjs` before enabling the new clients.

Trades, Manage Items, partner revives, Alph/Dowsing actions, and other complex rewards offer a synchronized handoff to the normal reward menus. Already-completed players stay done; current offers, purchases, RNG and reroll costs are preserved. Pending candy follow-ups are preserved too. The requested complex action must then be selected in the shared menu. This handoff lasts for the remainder of that reward screen. Esc pauses everyone under the opening player's control and resumes their existing private reward sessions on close, unless Turn Mode was changed to Sequential.

**Deployment:** `server.mjs` now imports the new `private-rewards.mjs` file. Deploy BOTH files from this folder together, alongside the existing `node_modules` and package files. A server-only upload without `private-rewards.mjs` will fail to start. Back up both files when replacing an existing deployment, check `node --check` for each, and restart only with empty lobbies. No live relay has been updated by this implementation.

Smoke test with two and then three human clients: have P2/P3 buy and bank potions while P1 inspects its team; buy up to the two-item bag limit; heal a reserve; reroll independently; choose held items for different recipients; finish in a different order; open Esc while another player is in Summary; switch Turn Mode to Sequential; and request a trade after someone has already finished. Verify no double charges, wrong-player recipients, lost offers, or early next wave. Automated tests cover the transaction stream, real relay sockets, ownership, bag caps, RNG isolation, stale actions, and shared handoff state. Full multi-device playtesting is still needed.

## Contest Hall registration

Turn Mode also controls Contest Hall registration in online rooms with two or three human players, including EP rooms when `privateMenuObserversV1` is negotiated. The relay and every client must support private registration; otherwise the normal menus are used. Entry and category are group votes among regular players only. After the category is announced, each player picks from their own eligible party. A player with no eligible entrant is skipped. Appeals and scoring are unchanged.

For a three-seat smoke test, split the entry vote 2–1, then vote for three different categories to exercise the existing tie-break. On the party screen, lock in P1 and press Esc on P3. Switch to Sequential and close the menu: only entrant selection should restart, with the winning category preserved.

The same setting enables private opening choices for Spooky Invitation, Pallet Exhibition, Faraway Island Treasure, Life Is Wonderful and Capture Customizer when the relay and every client advertise `privateEventVotesV1`. For the two invitations, one No ends the vote without waiting for other answers. Treasure and Life Is Wonderful retain the normal player-priority tie-break on disagreement. Kurt waits for all players, then resolves each gift independently. Follow-up menus and battles use their usual rules.

Rooms that also advertise `privateEventVotesV2` collect the opening votes for Poke Poachers and Legendary Conflict simultaneously, then apply each event's normal tally and tie-break. The same capability covers individual opening choices in Mining, Shiny Badge, A Trainer's Test, Mysterious Challengers, Berries Abound, Trash to Treasure, Clowning Around, The Strong Stuff, The Winstrate Challenge, GTS Malfunction, Weird Dream, Chefs on Vacation, and Deja Vu. Passing on an individual choice does not veto another seat. These openings stay sequential with an older relay or client; no new vote message type is needed.
