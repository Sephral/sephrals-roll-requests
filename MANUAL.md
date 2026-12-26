# Sephral’s Roll Requests: Manual

Roll Requests lets the GM ask a group of characters for the same roll. Each request is a card in the chat that collects the results while the players roll.

## For the GM

### Making a request

Open the request window with the d20 in the token controls, with Alt+R, or from a macro. The token HUD has a d20 button too (the window starts with that token, or with all selected tokens when you click one of several), and the context menu of an actor in the Actors directory has the entry *Ask for a roll* (starts with that actor). Every roll of your game system is a button on the left, who rolls and how stand on the right, and the button at the bottom says what will happen.

The window starts with your last roll. DC, advantage, results, group and note start fresh, so a secret request never carries over into the next one by accident.

| Field | Does |
| --- | --- |
| Filter | Type a few letters, such as `dex sav`, and only the matching rolls stay, the tools of all tabs included. Enter takes the first one and moves on to the DC, a second Enter sends the request. |
| Quick rolls | Your saved presets and your last rolls, above the buttons. |
| Roll buttons | The saving throws, ability checks, skills and tools of the game system. Their colors show the ability they belong to, the tools sit on tabs. Hold Ctrl or Shift and click a second roll to let each player pick one of them. |
| Combat | D&D 5e: initiative, death save, concentration and hit die. Initiative needs a combat, the request starts one on the viewed scene if there is none. |
| Passive | D&D 5e: passive Perception, Insight and Investigation. Nobody rolls, the card shows the values to you alone, so the choices for results and advantage do not apply. |
| Formula, Name | An own formula, for example `1d20 + @abilities.dex.mod`. The name is shown on the card. |
| Who rolls | *Scene* lists the player characters with a token on the viewed scene, *Party* the party of your game system or the characters assigned to your players, *Selected* the tokens selected on the map and it follows your selection, *All* every player character. Characters of players who are away are marked and not ticked. The last button clears the ticks. Drag actors from the sidebar or tokens onto the window to add them. |
| DC | Optional, type it or take a button. In Savage Worlds it is the target number, 4 when you leave it empty. |
| Players see it | Click to make it a secret DC. Players then see no pass or fail either. |
| Roll | Advantage or disadvantage in D&D 5e, fortune or misfortune in Pathfinder 2e. The roll starts with it, players can still change it in the roll dialog. |
| Results | *Public*: everyone sees the rolls and the card. *GM*: players see their own rolls, the other results are yours. *Blind*: nobody but the GM sees the results, not even the player who rolled. *Silent*: you roll for everyone at once, players get no prompt and no chat message, so they never learn that a roll was made. What a roll changes on the character stays visible: silent initiative stands in the combat tracker, death saves and hit dice change the sheet. |
| Group | The card tells whether the group succeeds: when at least half succeed, when all succeed, or when one is enough. |
| Contest and damage | A folded part below the group rule, see *Contested rolls* and *Saves with damage* below. |
| Note | Optional text on the card, such as “The bridge sways”. |
| NPCs roll at once | NPCs and other characters no player owns roll right away, without a dialog. |
| Bookmark | Saves the request without who rolls as a preset. The cross on a preset deletes it. |
| Roll secretly for all | The button next to *Send*: you roll for everyone who is ticked (the selected tokens, when *Selected* is open), whatever *Results* says. Players get no prompt and no chat message, the card with every total, pass or fail against the DC and the group outcome is whispered to the GMs alone. It is the *Silent* request in one click. |
| Sent lately | The last 8 requests of this GM with the characters they went to, in a row above the buttons. A click sends one again at once, the cross forgets it. The circular arrow next to the bookmark repeats the last one. Characters that no longer exist are left out. Presets stay as they are: they hold no characters and fill the window instead of sending. |
| Copy as journal link | The link button in the footer copies the setup as text for a journal, see *Journal links*. |
| Planned for this scene | The calendar button next to the bookmark plans the request as a check for the scene you are viewing: a short label, who rolls (*Scene*, *Party*, *Selected* or *All*, worked out when you send it) and what happens after the use (*stays in the list* or *mark as done*). Planned checks stand in a row above the buttons. A click sends one at once, the window stays open for the next. With Shift, Ctrl or Alt held it loads the check into the window for a last change, and the calendar button then saves your change into that check instead of adding another. The pen changes label, who rolls, DC, whether players see it, results and group rule, the check mark marks a check as done or open again (a done check is crossed out but still works), the cross deletes it. A changed request is open again, a scene keeps up to 30 checks. |

### Planned checks in a Region

The Region behavior *Run planned check* (Region configuration, *Behaviors*) sends a planned check when a token enters the Region. Pick the check from the list of the planned checks of that scene.

| Field | Does |
| --- | --- |
| Planned check | The check to send. A check that was deleted sends nothing and shows as *not found* |
| Who rolls | *The token that entered* asks that token's character, *Every token in the Region* asks all tokens inside, the one that just entered included |
| How often | *Once* remembers it per token (once for the whole Region when every token in it rolls), *Every time* sends it with each entry. To run a *once* behavior again, clear the flag `sephrals-roll-requests.fired` of the behavior or make a new one |
| Player characters only | On by default: tokens whose character no player owns neither trigger the check nor roll |

Only the active GM sends it, the other clients do nothing. Who rolls, the DC and the results come from the planned check, the *Who rolls* list of the check is not used. Entering is what counts, a Region does not send anything for a token that was inside already. Moving a token with the arrow keys or by dragging fires the event like any other movement.

### Contested rolls

Open *Contest and damage* and choose *Both roll*. The roll you picked on the left is side A, the characters ticked under *Who rolls* roll it. Side B is one character or NPC (the list offers your targeted tokens first, then the tokens of the viewed scene) with a roll of its own, for example Athletics against Acrobatics, or a group's Stealth against one Perception.

* The card shows both sides with the roll each makes. Every character of side A stands against the one of side B, and the higher total wins. One against one says who wins, a group says how many of them beat side B. A tie is shown as a tie, and in D&D 5e a short line adds that the situation stays as it was.
* NPCs roll at once when *NPCs roll at once* is on, like in any request. *Results* applies as always: players only see who won when they can see both totals.
* A contest takes no DC, no group rule and no choice of rolls, and the rolls cannot be formulas or passive values. Each side may roll something different, so the roll buttons of the system must know both.
* **Pathfinder 2e and Starfinder 2e have no opposed rolls.** There the second button is *Their DC*: only your side rolls, against the DC the other character's check sets (10 plus its modifier), for example Deception against the Perception DC. The card is a normal request with that DC and a line *against Troll: Perception*. Hooks and results are those of a normal request.
* The hooks get `contest` (`type`, `key`, `form`) on the request, `side` (`"a"` or `"b"`) and, for each character of side A, `winner` (`"a"`, `"b"`, `"tie"` or `null` while a roll is missing) on the entries. `completed` comes when both sides have rolled.

### Saves with damage

With one saving throw chosen, *Contest and damage* offers *Damage*: a formula, the damage type of the game system and what those who pass take, *Half on success* or *None on success*. A DC is required, it tells who passes.

* The damage is **rolled once, when you send the request**. The card shows the formula, the dice and the total to you alone. Players see only the type and the rule, never the amount, until it was applied to their character. The total stands in the stored request like the DC does, see *Storage*.
* D&D 5e: those who fail take all of it, those who pass half (rounded down) or nothing. Pathfinder 2e: the basic save, critical success none, success half, failure full, critical failure double.
* Under each character with a result the card shows what that character takes with an **Apply** button, and in the footer **Apply to all** applies the rest at once. After that the row shows what was applied (and what was really taken, when resistances changed it) with **Undo**. Undo gives back the hit points the damage took, so healing in between stays, and never goes above the maximum.
* Only a GM sees the buttons and can apply. The damage goes through the game system: D&D 5e uses `actor.applyDamage` with the damage type, so resistances, immunities and vulnerabilities count (the half or doubled amount is what the system gets). Pathfinder 2e uses its own `applyDamage` with a damage roll of that type, so resistances and weaknesses count. Tormenta20 changes the hit points (PV) plainly. Other systems have no damage buttons, the field is greyed out.
* Characters with no hit points to damage (a vehicle, a group) get a notice and are skipped.

### Journal links

`@Request[...]{label}` in a journal page, an item description or the chat becomes a button. The words in the brackets are the keys of the request window, separated by spaces:

| Word | Means |
| --- | --- |
| `skill:ste`, `save:dex`, `check:str`, `tool:thief` | A roll as `type:key`, the same ids as in `rollTypes()`. Several rolls: each character picks one |
| `formula="1d20 + 3"` `label="Hold your breath"` | A formula roll with its name |
| `dc=15` `secret` | The DC, and `secret` keeps it from the players |
| `gm` `blind` `silent` (or `mode=gm`) | Who sees the results, `public` is the default |
| `adv` `dis` | Advantage or disadvantage (fortune and misfortune in Pathfinder) |
| `group` `group=all` `group=any` | Group check with its rule, `half` is the default |
| `note="Wet stones"` | Note on the card |
| `who=party` | Who rolls: `scene`, `party`, `selected` or `all`. Without it the link asks the characters the request window would start with |
| `damage=8d6` `type=fire` `half` or `none` | Damage of a save, needs a save and a DC |
| `contest skill:ath vs skill:acr` | Both sides roll |
| `contest skill:dec vs-dc skill:per` | Only the first side rolls, against the DC of the other (Pathfinder) |

Examples: `@Request[skill:ste dc=15]`, `@Request[save:dex dc=14 secret]{Fire trap}`, `@Request[contest skill:ath vs skill:acr]`, `@Request[save:dex dc=15 damage=8d6 type=fire half]`, `@Request[formula="1d20 + 5" label="Hold your breath" dc=12 gm]`. A value with spaces goes in quotes. Without `{label}` the button names the roll and, for you, the DC.

* **GM click:** sends the request to the characters the request window would start with (selected tokens, otherwise the scene's player characters, the party, all of them, those whose players are away left out). A contest takes the token you target as side B, with nothing targeted the window opens instead and tells you to target it.
* **GM Shift click:** opens the request window with everything filled in and those characters ticked.
* **Player click:** rolls the check for the player's own character through the game system (the controlled token, the assigned character, or a short choice when there are several) with the visibility of the link. A player never sees a secret DC or the damage: the button of a player holds only the rolls, the advantage, the visibility and a DC that is shown. Needs the setting *Players may roll from journal links* (on by default).
* **Why a player click writes no card:** a card belongs to the GM, players can never create or change one, and a link in a journal is read by everyone. A card from a player click would be the player's own request with a DC the player chose from a text. The roll stands in the chat like any roll, whispered to the GMs when the link says `gm`, `blind` or `silent`, and the GM can send the same request from the link when a card is wanted.
* A roll the active system does not have, a contest against a DC in a system without it, damage in a system that cannot apply it: the button is greyed out with a hint. A link that cannot be read (`contest` without `vs`) is greyed out too.
* In the request window, the link button in the footer copies the current setup as such a link. `api.buildLink({rolls, values, contest, damage})` and `api.parseLink(text)` do the same from a macro.

### The card

The card lists every character with its result. As the GM you see every total, pass or fail and the summary, whatever the request hides from the players.

* **Roll** next to a character rolls for it. Your rolls skip the system's roll dialog (setting *Your rolls skip the dialog*), Shift turns that around for one roll.
* **Roll the rest** rolls for every character that has not rolled yet.
* When players pick one of several rolls, each character gets a button per roll and the card shows which one was made. Your own rolls for the rest and rolls of NPCs take the first one.
* Silent rolls and passive values stay on your card alone. A silent roll posts no chat message, so the card holds its total but not its dice.
* **Roll again** (the arrow next to a result) takes the result back, so the character can roll once more.
* A reroll with a hero point (Pathfinder 2e) or a benny (Savage Worlds) replaces the result of that character, when it comes from the same player or a GM. The reroll keeps the visibility of the request.
* When two requests wait for the same character, each roll goes to the request that asked for that kind of roll.

A natural 20 and a natural 1 are marked in d20 systems. Pathfinder 2e shows the four degrees of success, Savage Worlds counts raises, Crucible judges like the system: above the DC is a success, by more than 6 a critical one (or the margin the check itself carries). Daggerheart judges against the difficulty: the total has to reach it, and Hope and Fear showing the same number is a critical success that beats any difficulty.

## For players

When the GM asks one of your characters to roll, a small window with a roll button opens and the card in the chat shows the same button. The roll is your game system's normal roll with its dialog, so you can add a situational bonus as usual. The window closes when everything is rolled. If you closed it, *Open my roll window* (a key you can set in Foundry's controls) or the button on the card brings it back.

What you see on the card depends on the request: in public requests every total, in GM-only requests your own totals, in blind requests only that a character has rolled. Pass and fail show only when the GM shares the DC.

## Game systems

| System | Rolls |
| --- | --- |
| D&D 5e (5.x and 6.x) | Saving throws, ability checks, skills, tools |
| Pathfinder 2e, Starfinder 2e | Perception, saving throws, skills (lore skills with an own formula such as `1d20 + @actor.skills.warfare-lore.mod`), flat checks (one d20 without modifiers, judged as success or failure only, a natural 20 or 1 changes nothing; fortune and misfortune roll two d20) |
| Savage Worlds (SWADE) | Attributes, skills (the core skills and the skills of the characters). A character without the skill makes an unskilled attempt |
| Crucible | Skills |
| Daggerheart | Traits (Agility, Strength, Finesse, Instinct, Presence, Knowledge), reaction rolls with the same six traits, experiences of the chosen characters. See *Daggerheart* below |
| Tormenta20 | Attributes, the three saving throws, skills (initiative is a skill). See *Tormenta20* below |
| Any other system | Own formulas with the character's roll data |

With a hidden DC, D&D 5e and Pathfinder 2e roll without it, so their own chat cards show no success. Crucible then judges its card against its default DC, the Roll Requests card judges against yours.

## Daggerheart

Rolls go through the character's own duality roll, so the system's roll dialog, its Hope and Fear automation and every module that watches rolls see a normal roll.

* **Trait rolls** ask for one of the six traits. The request window calls the DC the *difficulty*, offers the chips 8 to 20 and the advantage and disadvantage buttons (the system adds its d6 for them).
* **Reaction rolls** are the same traits as a reaction roll of the system: they move no Hope and no Fear.
* **Experiences** lists the experiences of the characters you chose. A character rolls its strongest trait with the experience already selected, so its bonus counts and it costs the Hope the system asks for. In the roll dialog a player can still switch the trait or the experience. Rolls you make for a character skip the dialog and keep the choice.
* **The card** shows the total, pass or fail against the difficulty, and a mark for Hope, Fear or a critical success (equal dice) next to each result. Players see the mark wherever they see the total. With a hidden difficulty the system rolls without it, like in other systems.
* **Secret rolls** (silent requests, *Roll secretly for all*) post no chat message, move no Hope, Fear or countdown, run no system triggers, and keep the result on the GM card, so the Fear pool never gives a secret roll away. If a secret roll should count, apply Hope, Fear and countdowns yourself.
* **Group checks** use the usual rule of the request (half, all or one succeed). The system's own group action roll with a leader and helpers stays separate and is not replaced.
* **Party:** the scope *Party* takes the characters of the active party of the world.
* **Adversaries and other actors without traits** roll a plain d20 against the difficulty.
* Trait names follow the language of the Daggerheart system. Daggerheart itself needs Foundry 14.364 or newer.
* The self test checks `rollTrait` on a character. Verified with Daggerheart 2.13.4 on Foundry 14.371.

## Tormenta20

Rolls go through the character's own tests, so the roll dialog of the system, its bonuses and its chat card stay as players know them. Tormenta20 runs on Foundry 14 only.

* **Rolls:** the six attributes, the three saving throws and every skill, initiative and the crafting skills included. The saves are skills of the system, so they have their own group and stay out of the skills.
* **The window** calls the DC the *DC*, offers the chips 10 to 40 and the advantage and disadvantage buttons. Both roll two d20 and keep the higher or the lower one, like the Alt and Ctrl keys of the system.
* **The card** shows the total and pass or fail against the DC. The system knows no degrees of success and no automatic result on a natural 20, so the card judges the plain total.
* **The dialog:** players get the dialog of the system. Rolls you make for a character skip it. Which key skips the dialog follows the client setting of the system, so a quick roll works whichever way it is set.
* **Item cards:** the card of a weapon, spell or power is never taken for an answer, only a test is.
* **Names:** skills and attributes carry the module's own English and German names. The crafting skills read Craft followed by the trade.
* The self test checks `rollAtributo` and `rollPericia` on a character. Verified with Tormenta20 1.6.7 on Foundry 14.370.

## Keys

| Key | Does |
| --- | --- |
| Alt+R | Opens the request window (GM) |
| none | *Open my roll window* (players) |

Both can be changed in Foundry's *Configure Controls*.

## Settings

| Setting | Who | Does |
| --- | --- | --- |
| Module language | everyone | German or English for this module, or like Foundry |
| Look | everyone | *Signature* (warm and light) or *Foundry* (dark) for the windows and cards |
| Open a roll window | everyone | Opens the small roll window when a request for your characters arrives |
| Sound with a request | everyone | Plays Foundry's notification sound with a new request |
| Your rolls skip the dialog | GM | GM rolls from the card skip the system's roll dialog |
| Button in the token controls | GM | Shows the d20 in the token controls |
| Players may roll from journal links | GM (world) | On by default. A player who clicks a request link rolls for their own character. Off: the links stay greyed out for players |
| Show tips | everyone (this browser) | The line “Did you know?” at the top of the request window, see *Tips* |
| Run self test | GM | Checks what the module needs from Foundry and the system and reports in the chat |
| Save debug file | GM | See below |

## Tips

The top of the request window shows one short tip about a feature you have not used yet in this world (group rules, the Silent mode, a choice of rolls, templates, planned checks in a Region, the menu entry in the actor directory). *Show me* points at the control, the arrow shows the next tip, the cross hides this tip for good, and *No tips* switches the line off. The client setting *Show tips* brings it back. Which tips you have used or hidden is kept in this browser only, nothing is sent. The sample window *Tips* lists all of them.

## Usage statistics

The module can take part in a small usage report shared by all of Sephral’s modules. Nothing is counted or sent until the GM agrees: shortly after the world starts, the active GM is asked, and the question comes back at every start until there is an answer. The answer counts for all of Sephral’s modules in the world. *Share usage statistics* in the module settings turns the report on or off at any time, and *Manage statistics* below it shows what the report contains right now.

With the GM’s consent only the active GM’s browser counts, and it sends at most one report a day. The counts are kept in a hidden world setting, so all browsers and computers of the GM count together, and turning the statistics off deletes them. A copy of a world gets its own world ID. The question lists everything the report contains, from the Foundry version to a random world ID. For Roll Requests it holds:

* on how many of the last 30 days the module was used
* how often the GM makes requests, group checks, silent requests, requests with an own formula, with a choice of rolls and for passive values, how often the GM uses a preset, rolls for a character, rolls secretly for all, sends a recent request again, opens the window from the token HUD or the Actors directory, plans a check, sends a planned check and how often a Region runs one
* the settings *Look*, *Open a roll window*, *Sound with a request* and *Your rolls skip the dialog* (only the chosen option)
* where errors occur in the module code: file, line, error type and whether the error arose in the module itself, in Foundry, in the game system or in another module, never the error message or the name of another module

No names, formulas, notes, results or other content of the world are sent, and nothing the players do is counted.

## Module tools

When Sephral's modules bring more than two tools, one button in the token controls on the left collects them: *Sephral’s Module Tools* (grid icon). A click opens a small window that lists every tool by name, sorted into categories. With many modules it has a tab for each category, a search and the tools used last. It only shows what this user may use.

The star behind a name keeps a tool in the bar, right below the button, and another click takes it out again. Every user decides this for themselves. Until then a few tools are chosen. Switches that show a state, for example a running recording, always stay in the bar, and so do the buttons of all other modules.

Arrow keys move through the list, Enter opens a tool and Escape closes the window. With one or two tools there is no such button, and the modules keep their own buttons in the bar.

## Debug file

For bug reports, the GM saves one file about all of Sephral’s modules in this world: `Save debug file` in the module settings, or `Save Debug File (Sephral’s Modules)` in the context menu of a chat message. It holds the versions of Foundry, the system and the active modules, the settings of the modules and what they recorded, for Roll Requests the open requests with their results and the recent steps: requests made, rolls marked as answers, results written or refused. Macros call `game.modules.get("sephrals-roll-requests").api.saveDebugFile()`.

It starts with a short summary and also lists where the world runs, the errors and warnings of the session from every source and the core and system settings the module depends on. The file contains chat text, whispers and error messages. Check it before you share it.

## Sephral’s Modules

The first button in the module settings, *Sephral’s Modules* (GMs only), opens one window for all of Sephral's modules in the world: the version, self test, settings, manual and demo video of each, a button that switches on an installed module that is off (Foundry then reloads the world for everyone), and the debug file. Below, *More from Sephral* lists other modules that fit the game system of the world, shown only after a click, each with its demo video and an *Install* button. Foundry installs modules only on its setup screen, so the button copies the module's link (manifest URL) and shows the steps with a short clip. When the GM launches the world again, the window opens once with the new module and its *Enable* button. The list is part of the module. Only a video you start is loaded, from the module page on GitHub. If the GM agreed to the usage statistics, the window also counts how it is used: opened, the other modules shown, a video or install link of one of them, a module installed or switched on from it. It never records which module.

## Storage

Planned checks are a flag of their scene (`flags.sephrals-roll-requests.planned`), so they travel with the scene and with its exports. They hold no characters, only the kind of list. The Region behavior keeps the tokens it already asked in the flag `fired` of the behavior.

Each request lives in its chat message. Deleting the card deletes the request. The card holds the DC and all results, also when players do not see them on the card: the hiding happens in each player's browser, someone who reads the chat data in the browser console can find them. The same holds for the rolled damage of a save and what was applied to whom.

## Compatibility

* Foundry VTT 13 and 14.
* Starfinder 2e (`sf2e`) runs on the Pathfinder 2e adapter: the statistics and the check context of a roll message are read from the `pf2e` or the `sf2e` flag scope, `CONFIG.PF2E` or `CONFIG.SF2E`. Not yet checked in a live Starfinder 2e world.
* The rolls are the game system's own, so Dice So Nice, Roll Breakdown, Midi-QOL and other modules that watch rolls see them as usual.
* Results reach the card while a GM is online. Rolls made while no GM is there are written into their cards when the next GM joins, and when the active GM leaves another GM takes over.

## API

`game.modules.get("sephrals-roll-requests").api`:

| Function | Does |
| --- | --- |
| `request(options)` | Makes a request (GM) and returns its chat message. `options`: `actors` (actors, tokens or their UUIDs), `type` and `key` (see `rollTypes()`), or `choices` with two or more `{type, key}` so each character picks one, or `type: "formula"` with `formula` and `label`, plus optional `dc`, `showDc`, `mode` (`"public"`, `"gm"`, `"blind"`, `"silent"`), `advantage` (`"normal"`, `"advantage"`, `"disadvantage"`), `group` (`true` or `"half"`, `"all"`, `"any"`), `autoRollNpcs`, `note` |
| `request(options)` with `contest` / `damage` | `contest: {type, key, actor, form}` makes the contested roll: `actors` are side A, `actor` (actor, token or uuid) is side B, `type`/`key` is A's roll and `contest.type`/`contest.key` B's. `form: "dc"` (Pathfinder) makes A roll against 10 plus B's modifier. `damage: {formula, type, rule}` (`rule` `"half"` or `"none"`, optional `total` instead of rolling) belongs to a save with a `dc` |
| `rollSecretly(options)` | Like `request` with `mode: "silent"` (GM): rolls for every character at once, nothing reaches the players, the card is whispered to the GMs. Counts as a secret roll for all |
| `repeat(index)` | Sends a recent request again (GM), `0` is the last one up to `7`. Returns its chat message or `null` |
| `recentRequests()` | The recent requests of this GM, newest first: `{name, rolls, values, actors}` (stored as the client setting `recentRequests`, up to 8, identical requests move up) |
| `planned.list(scene)` | The checks planned for a scene (the viewed one when `scene` is empty): `{id, label, rolls, values, who, after, done}` |
| `planned.create(scene, check)` | Plans a check (GM): `rolls` (ids like `skill:prc`, `save:dex`, `formula:`), `values` (`dc`, `showDc`, `mode`, `group`, `advantage`, `note`, `formula`, `label`), `label`, `who` (`"scene"`, `"party"`, `"selected"`, `"all"`), `after` (`"keep"`, `"done"`). Returns the stored check or `null` |
| `planned.update(scene, id, patch)` / `planned.remove(scene, id)` | Changes or deletes a planned check (GM) |
| `planned.send(scene, id, {actors})` | Sends a planned check (GM) to its own list or to the given `actors`. Returns the chat message or `null` |
| `openDialog(defaults)` | Opens the request window (GM), optionally with values and `actors` to start with |
| `openPrompt()` | Opens the roll window of this player |
| `rollTypes()` | The rolls of the running system: `[{type, icon, options: [{key, label, icon}]}]` |
| `getRequest(messageOrId)` | A request and its results, or `null` |
| `openRequests()` | The requests in the chat that are not finished |
| `roll(messageId, actorUuid, options)` | Rolls for one character of a request (the GM for anyone, a player for own characters) |
| `rollRemaining(messageId)` | Rolls for every character that has not rolled (GM) |
| `reset(messageId, actorUuid)` | Takes a result back (GM) |
| `applyDamage(messageId, actorUuid)` | Applies the damage of a save card to one character, or to everyone with a result and no damage yet when `actorUuid` is left out (GM). Returns how many took damage |
| `undoDamage(messageId, actorUuid)` | Takes the damage back from one character (GM) |
| `parseLink(text)` / `buildLink(input)` | Reads the text inside `@Request[...]` into a spec `{spec, error}`, or writes `{rolls: ["save:dex"], values: {dc: 14}, contest, damage}` as a link |
| `runSelfTest()` | The self test (GM) |
| `samples()` | The sample windows and cards: a list of `{id, label, group, open()}`, each `open()` shows a real window or card with made-up requests and saves nothing (for translators and testing) |
| `saveDebugFile()` | Saves the debug file of Sephral’s modules (GM) |

Example:

```js
const api = game.modules.get("sephrals-roll-requests").api;
await api.request({actors: canvas.tokens.controlled, type: "save", key: "dex", dc: 15, group: true});

// Each character picks one of two rolls, everyone has to succeed
await api.request({actors: canvas.tokens.controlled, choices: [{type: "skill", key: "ath"}, {type: "skill", key: "acr"}], dc: 12, group: "all"});

// The GM rolls for everyone, the players hear nothing of it
await api.request({actors: canvas.tokens.controlled, type: "skill", key: "prc", dc: 15, mode: "silent"});

// Athletics against Acrobatics: the group against the troll
await api.request({actors: canvas.tokens.controlled, type: "skill", key: "ath", contest: {type: "skill", key: "acr", actor: game.user.targets.first()}});

// A Dexterity save with fire damage, half on success
await api.request({actors: canvas.tokens.controlled, type: "save", key: "dex", dc: 15, damage: {formula: "8d6", type: "fire", rule: "half"}});

// No roll at all: the passive values on a card for the GM
await api.request({actors: canvas.tokens.controlled, type: "passive", key: "prc", dc: 15});
```

### Hooks

Every client calls these hooks, so a module that changes documents should run its part on one client only, for example `game.user.isActiveGM`. Each hook receives the request in the form of `getRequest`: `id`, `messageId`, `type`, `key`, `formula`, `label`, `dc`, `mode`, `complete`, `passed`, `failed`, `group` and `contest`, `against`, `damage` (formula, type, rule, total) and `entries` (each with `actorUuid`, `tokenUuid`, `name`, `side`, `winner`, `refused` (the rules of the system give this character no roll, it does not count) and `result`: `total`, `success`, `degree`, `natural`, `messageId` of the roll, `userId`).

| Hook | When |
| --- | --- |
| `sephrals-roll-requests.requested` | A request was made (only on the GM's client that made it) |
| `sephrals-roll-requests.result` | A character's result arrived or changed (a reroll). Second argument: that entry |
| `sephrals-roll-requests.damage` | The GM applied damage from a card. Argument: `{messageId, requestId, applied: [{actorUuid, amount}]}`, only on the client of that GM |
| `sephrals-roll-requests.completed` | Every character has rolled. Again when a result the GM took back was rolled once more. A request for passive values calls it only on the GM's client that made it |
