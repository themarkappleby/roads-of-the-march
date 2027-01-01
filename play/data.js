// Roads of the March — Complete Game Data, Map Graph, 36 Road Events, 36 Town Quests & Hand-Drawn Map Renderer
window.ROTM_DATA = (function () {
  const SPECIALS = {
    "1,1": { type: "keep", title: "BLACKTHORN", reqTxt: "6+", str: 6 },
    "4,1": { type: "town", townKind: "greystone", title: "GREYSTONE", reqTxt: "d66", shopIcon: "i-shield", shopColor: "#1f4568", gear: "armor" },
    "7,1": { type: "town", townKind: "oakhaven", title: "OAKHAVEN", reqTxt: "d66", shopIcon: "i-tunic", shopColor: "#1f4568", gear: "tunic" },
    "1,4": { type: "town", townKind: "abbeyvale", title: "ABBEYVALE", reqTxt: "d66", extraSin: true, gear: null },
    "7,5": { type: "stables", townKind: "briarfield", title: "BRIARFIELD", reqTxt: "5g", gear: "courser" },
    "4,7": { type: "town", townKind: "aldenford", title: "ALDENFORD", reqTxt: "d66", shopIcon: "i-sword", shopColor: "#8b231a", gear: "sword" },

    "3,5": { type: "camp", str: 4, loot: "2g" },
    "5,5": { type: "camp", str: 4, loot: "2g" },
    "3,3": { type: "camp", str: 5, loot: "relic" },
    "6,3": { type: "camp", str: 5, loot: "relic" },
    "6,8": { type: "camp", str: 5, loot: "relic" },
    "1,6": { type: "camp", str: 6, loot: "relic2g" },
    "4,0": { type: "camp", str: 6, loot: "relic2g" },

    "2,0": { type: "deer" }, "5,2": { type: "deer" }, "7,4": { type: "deer" },
    "2,5": { type: "deer" }, "4,6": { type: "deer" }, "1,8": { type: "deer" },

    "4,2": { type: "herb" }, "0,4": { type: "herb" }, "2,4": { type: "herb" },
    "5,6": { type: "herb" }, "2,7": { type: "herb" }, "5,8": { type: "herb" },

    "5,0": { type: "chest" }, "5,1": { type: "chest" }, "1,3": { type: "chest" },
    "3,4": { type: "chest" }, "6,6": { type: "chest" }, "3,8": { type: "chest" },

    "1,2": { type: "mud" }, "3,1": { type: "mud" }, "2,2": { type: "mud" },
    "4,3": { type: "mud" }, "1,5": { type: "mud" }, "4,4": { type: "mud" },
    "6,4": { type: "mud" }, "2,6": { type: "mud" }, "5,7": { type: "mud" }, "1,7": { type: "mud" }
  };

  const VALID_HEXES = new Set();
  for (let r = 0; r < 9; r++) {
    const cols = r % 2 === 0 ? 9 : 8;
    for (let c = 0; c < cols; c++) {
      if ((r === 0 && (c === 0 || c === 8)) || (r === 8 && (c === 0 || c === 8))) continue;
      VALID_HEXES.add(`${c},${r}`);
    }
  }

  // Exact River Tarn partition & 3 non-city wooden bridges
  const SOUTH_BANK = new Set([
    "0,5", "1,5", "0,6", "1,6", "2,6",
    "0,7", "1,7", "2,7", "3,7", "4,7", "5,7", "6,7", "7,7",
    "1,8", "2,8", "3,8", "4,8", "5,8", "6,8", "7,8"
  ]);

  const BRIDGES = [
    { id: "west", a: "0,4", b: "0,5" },
    { id: "mid", a: "3,7", b: "4,6" },
    { id: "east", a: "6,6", b: "6,7" }
  ];

  function bridgeIdBetween(k1, k2) {
    for (const br of BRIDGES) {
      if ((br.a === k1 && br.b === k2) || (br.a === k2 && br.b === k1)) return br.id;
    }
    return null;
  }

  function hexNeighbors(key) {
    const [c, r] = key.split(",").map(Number);
    const deltas = r % 2 === 0
      ? [[-1, 0], [1, 0], [-1, -1], [0, -1], [-1, 1], [0, 1]]
      : [[-1, 0], [1, 0], [0, -1], [1, -1], [0, 1], [1, 1]];
    const out = [];
    for (const [dc, dr] of deltas) {
      const nk = `${c + dc},${r + dr}`;
      if (!VALID_HEXES.has(nk)) continue;
      const crosses = SOUTH_BANK.has(key) !== SOUTH_BANK.has(nk);
      if (!crosses || bridgeIdBetween(key, nk)) out.push(nk);
    }
    return out;
  }

  const ADJ = {};
  for (const k of VALID_HEXES) ADJ[k] = hexNeighbors(k);

  // Shortest-path distances (for quests like "at least 4 hexes away")
  const DIST = {};
  for (const src of VALID_HEXES) {
    const d = { [src]: 0 };
    const q = [src];
    while (q.length) {
      const u = q.shift();
      for (const v of ADJ[u]) {
        if (d[v] === undefined) {
          d[v] = d[u] + 1;
          q.push(v);
        }
      }
    }
    DIST[src] = d;
  }

  // Exact pointy-top hex direction vectors (1=NE, 2=E, 3=SE, 4=SW, 5=W, 6=NW)
  const DIR_NAMES = { 1: "NE ↗", 2: "E →", 3: "SE ↘", 4: "SW ↙", 5: "W ←", 6: "NW ↖" };
  const DIR_DELTAS_EVEN = { 1: [0, -1], 2: [1, 0], 3: [0, 1], 4: [-1, 1], 5: [-1, 0], 6: [-1, -1] };
  const DIR_DELTAS_ODD  = { 1: [1, -1], 2: [1, 0], 3: [1, 1], 4: [0, 1], 5: [-1, 0], 6: [0, -1] };

  function wrapDir(d) { return ((d - 1 + 60) % 6) + 1; }

  function stepInDir(key, dir) {
    const [c, r] = key.split(",").map(Number);
    const [dc, dr] = (r % 2 === 0 ? DIR_DELTAS_EVEN : DIR_DELTAS_ODD)[dir];
    const nk = `${c + dc},${r + dr}`;
    if (!VALID_HEXES.has(nk)) return { ok: false, reason: "edge" };
    const crosses = SOUTH_BANK.has(key) !== SOUTH_BANK.has(nk);
    const forded = crosses && !bridgeIdBetween(key, nk);
    return { ok: true, key: nk, forded };
  }

  // Returns all valid stopping hexes (1..maxSteps — never 0!) along a straight-line ray.
  // Rays may pass through banned settlements, but cannot stop on them.
  // Bridges continue smoothly for 0 Mud; unbridged River Tarn crossings ford (+1 Mud) & stop immediately.
  function traceStraightRay(startKey, dir, maxSteps, bannedSet = null) {
    const options = {};
    const fullPath = [startKey];
    let cur = startKey;
    let mud = 0;
    let stoppedBy = null;
    for (let i = 1; i <= maxSteps; i++) {
      const res = stepInDir(cur, dir);
      if (!res.ok) { stoppedBy = res.reason; break; }
      cur = res.key;
      fullPath.push(cur);
      if (res.forded) mud += 1;
      if (SPECIALS[cur] && SPECIALS[cur].type === "mud") mud += 1;
      const isBanned = bannedSet && bannedSet.has(cur);
      if (!isBanned) {
        options[cur] = { path: fullPath.slice(), steps: i, mud, forded: res.forded };
      }
      if (res.forded) { stoppedBy = "ford"; break; }
    }
    return { options, fullPath, stoppedBy };
  }

  // BFS reachable hexes within maxSteps (used for Event free-hex moves; cannot end on banned settlements)
  function getReachable(startKey, maxSteps, bannedSet = null) {
    const best = { [startKey]: { steps: 0, mud: 0, path: [startKey] } };
    const q = [{ key: startKey, steps: 0, mud: 0, path: [startKey] }];
    while (q.length) {
      const cur = q.shift();
      if (cur.steps >= maxSteps) continue;
      for (const nb of ADJ[cur.key]) {
        if (cur.path.includes(nb)) continue;
        const addMud = (SPECIALS[nb] && SPECIALS[nb].type === "mud") ? 1 : 0;
        const ns = cur.steps + 1;
        const nm = cur.mud + addMud;
        const prev = best[nb];
        if (!prev || nm < prev.mud || (nm === prev.mud && ns < prev.steps)) {
          const entry = { steps: ns, mud: nm, path: cur.path.concat(nb) };
          best[nb] = entry;
          q.push({ key: nb, steps: ns, mud: nm, path: entry.path });
        }
      }
    }
    if (bannedSet) {
      for (const bKey of bannedSet) {
        if (bKey !== startKey) delete best[bKey];
      }
    }
    return best;
  }

  const ORIGINS = [
    {
      id: "smith", name: "Smith", town: "Aldenford", start: "4,7",
      growRow: 0, dried: 1, gold: 2, tonics: 1, herbs: 0,
      summary: "Combat 1 · +1 Dried, +2g, +1 Tonic",
      flavor: "Forged by southern river iron—starts south of the Tarn with extra silver, rations, and a spare cordial."
    },
    {
      id: "clerk", name: "Clerk", town: "Greystone", start: "4,1",
      growRow: 1, dried: 0, gold: 2, tonics: 0, herbs: 0,
      summary: "Speech 1 · +2g",
      flavor: "Well-spoken shire scribe beginning in central Greystone—ideally placed for Haggling, Towns, and Quests."
    },
    {
      id: "forester", name: "Forester", town: "Oakhaven", start: "7,1",
      growRow: 2, dried: 0, gold: 1, tonics: 0, herbs: 0,
      summary: "Craft 1 · +1g",
      flavor: "Keen-eyed tracker starting at Oakhaven's woodland gate—built for Hunts, Herbs, Chests, and stealth."
    },
    {
      id: "herbalist", name: "Herbalist", town: "Abbeyvale", start: "1,4",
      growRow: null, dried: 0, gold: 0, tonics: 0, herbs: 2,
      summary: "Any Skill 1 · +2 Herbs",
      flavor: "Flexible monastic apothecary starting in Abbeyvale—brew Tonics early and purge Sin at home."
    }
  ];

  const GEAR_INFO = {
    sword:   { id: "sword",   name: "Sword",      town: "Aldenford",  townKey: "4,7", icon: "i-sword",  color: "#8b231a", effect: "+1 Combat" },
    armor:   { id: "armor",   name: "Armor",      town: "Greystone",  townKey: "4,1", icon: "i-shield", color: "#1f4568", effect: "Ignore 1 Wound/Day" },
    tunic:   { id: "tunic",   name: "Fine Tunic", town: "Oakhaven",   townKey: "7,1", icon: "i-tunic",  color: "#1f4568", effect: "+1 Speech (0 Mud)" },
    courser: { id: "courser", name: "Courser",    town: "Briarfield", townKey: "7,5", icon: "i-horse",  color: "#875e0f", effect: "1 to 4–6 Hex" }
  };

  // All 36 Frontier Road Events (Side A)
  const EVENTS = {
    11: { title: "Errant Knight", A: { label: "Spar (1d6+Combat ≥ 5): +3g & 1 Combat ○ (fail: +1 Wound)", check: { stat: "combat", dir: "ge", target: 5 }, ok: { gold: 3, growRow: 0 }, fail: { wound: 1 } }, B: { label: "Share news: mark 1 Speech ○", fx: { growRow: 1 } } },
    12: { title: "Frontier Peddler", A: { label: "Sell all Herbs (1g), Hides (3g), Relics (5g) here", fx: { sellAll: true } }, B: { label: "Pay 2g for +1 Tonic & +1 Dried Food", cost: { gold: 2 }, fx: { tonics: 1, dried: 1 } } },
    13: { title: "Lost Pilgrim", A: { label: "Spend 1 Food to guide him: +2 Tonics (or −1 Sin if sinful)", cost: { food: 1 }, fx: { pilgrimHelp: true } }, B: { label: "Rob his purse: +1 Relic & +1 Sin", fx: { relics: 1, sin: 1 } } },
    14: { title: "Barber-Surgeon", A: { label: "Pay 1g: heal up to 2 Wounds & clear all Mud", cost: { gold: 1 }, fx: { heal: 2, clearAllMud: true } }, B: { label: "Trade 1 Herb for +1 Tonic & +1g", cost: { herbs: 1 }, fx: { tonics: 1, gold: 1 } } },
    15: { title: "Wandering Minstrel", A: { label: "Pay 2g: mark 1 Speech ○ & +1 Tonic", cost: { gold: 2 }, fx: { growRow: 1, tonics: 1 } }, B: { label: "Rest by his fire: heal 1 Wound", fx: { heal: 1 } } },
    16: { title: "Cutpurse at the Ford", A: { label: "Outsmart (1d6+Craft ≥ 5): +3g & 1 Craft ○ (fail: −2g)", check: { stat: "craft", dir: "ge", target: 5 }, ok: { gold: 3, growRow: 2 }, fail: { loseGold: 2 } }, B: { label: "Guard your pouch: +1 Tonic", fx: { tonics: 1 } } },

    21: { title: "Blackthorn Outriders", A: { label: "Fight (1d6+Combat ≥ 5): +1 Relic & +1 Tonic (fail: +1 Wound)", check: { stat: "combat", dir: "ge", target: 5 }, ok: { relics: 1, tonics: 1 }, fail: { wound: 1 } }, B: { label: "Duck into mire (+1 Mud), stay safe", fx: { mud: 1 } } },
    22: { title: "Fallen Oak Barricade", A: { label: "Pay 2g: pass safely & mark 1 Speech ○", cost: { gold: 2 }, fx: { growRow: 1 } }, B: { label: "Storm it (1d6+Combat ≥ 5): +3g & +1 Tonic (fail: +1 Wound)", check: { stat: "combat", dir: "ge", target: 5 }, ok: { gold: 3, tonics: 1 }, fail: { wound: 1 } } },
    23: { title: "Sudden Cloudburst", A: { label: "March through rain (+1 Mud) for +2 Herbs", fx: { mud: 1, herbs: 2 } }, B: { label: "Shelter dry beneath rock: +1 Tonic", fx: { tonics: 1 } } },
    24: { title: "Tavern Bruiser", A: { label: "Brawl (1d6+Combat ≥ 4): +3g & 1 Combat ○ (fail: +1 Wound)", check: { stat: "combat", dir: "ge", target: 4 }, ok: { gold: 3, growRow: 0 }, fail: { wound: 1 } }, B: { label: "Buy an ale (−1g) for +1 Tonic", cost: { gold: 1 }, fx: { tonics: 1 } } },
    25: { title: "Hungry Wolfpack", A: { label: "Hunt (1d6−Craft ≤ 2): +1 Hide & +2 Fresh (fail: +1 Wound)", check: { stat: "craft", dir: "le", target: 2 }, ok: { hides: 1, fresh: 2 }, fail: { wound: 1 } }, B: { label: "Toss 1 Food & move 1 free hex", cost: { food: 1 }, fx: { freeMove: 1 } } },
    26: { title: "Bridge Tollman", A: { label: "Pay 2g: +1 Dried Food & −1 Mud", cost: { gold: 2 }, fx: { dried: 1, clearMud: 1 } }, B: { label: "Bluff (1d6+Speech ≥ 5): +2g (fail: +1 Sin)", check: { stat: "speech", dir: "ge", target: 5 }, ok: { gold: 2 }, fail: { sin: 1 } } },

    31: { title: "Father Clement's Table", A: { label: "Feast: heal 1 Wound, +1 Fresh (+1 Mud)", fx: { heal: 1, fresh: 1, mud: 1 } }, B: { label: "Give 1g: −1 Sin (or mark 1 Speech ○ if 0 Sin)", cost: { gold: 1 }, fx: { clementB: true } } },
    32: { title: "Roadside Hazard", A: { label: "Bet 1g, roll 1d6: 4–6 win +4g; 1–3 lose 1g", cost: { gold: 1 }, check: { stat: "none", dir: "ge", target: 4 }, ok: { gold: 4 }, fail: {} }, B: { label: "Decline dice: +1 Dried Food", fx: { dried: 1 } } },
    33: { title: "Steaming Kettle Stew", A: { label: "Eat at hearth: +2 Fresh Food & −1 Mud", fx: { fresh: 2, clearMud: 1 } }, B: { label: "Pack rations: +1 Dried Food & +1 Tonic", fx: { dried: 1, tonics: 1 } } },
    34: { title: "Dropped Silver Pouch", A: { label: "Pocket the hoard: +4g & +1 Sin", fx: { gold: 4, sin: 1 } }, B: { label: "Return to bailiff: +2g & +1 Tonic", fx: { gold: 2, tonics: 1 } } },
    35: { title: "Warm Springs Hollow", A: { label: "Bathe: clear all Mud & heal 1 Wound", fx: { clearAllMud: true, heal: 1 } }, B: { label: "Bottle spring water: +1 Tonic & +1 Herb", fx: { tonics: 1, herbs: 1 } } },
    36: { title: "Peddler's Elixir Crate", A: { label: "Salvage unbroken vials: +2 Tonics", fx: { tonics: 2 } }, B: { label: "Claim gilded fittings: +1 Relic", fx: { relics: 1 } } },

    41: { title: "White Hart Sighting", A: { label: "Stalk (1d6−Craft ≤ 2): +1 Hide, +2 Fresh, +1 Tonic (fail: +1 Fresh)", check: { stat: "craft", dir: "le", target: 2 }, ok: { hides: 1, fresh: 2, tonics: 1 }, fail: { fresh: 1 } }, B: { label: "Watch silently: mark 1 Craft ○", fx: { growRow: 2 } } },
    42: { title: "Apothecary's Meadow", A: { label: "Harvest +3 Herbs from the verge", fx: { herbs: 3 } }, B: { label: "Brew on site: +1 Tonic & mark 1 Craft ○", fx: { tonics: 1, growRow: 2 } } },
    43: { title: "Hunter's Campfire", A: { label: "Rest by embers: heal 1 Wound & +1 Dried Food", fx: { heal: 1, dried: 1 } }, B: { label: "Search brush: +1 Hide & +1g", fx: { hides: 1, gold: 1 } } },
    44: { title: "Poacher's Drying Rack", A: { label: "Loot rack: +1 Hide, +1 Dried Food & +1 Sin", fx: { hides: 1, dried: 1, sin: 1 } }, B: { label: "Report snare line: +2g & +1 Tonic", fx: { gold: 2, tonics: 1 } } },
    45: { title: "Charging Tusked Boar", A: { label: "Stand ground (1d6+Combat ≥ 5): +2 Fresh & +1 Hide (fail: +1 Wound)", check: { stat: "combat", dir: "ge", target: 5 }, ok: { fresh: 2, hides: 1 }, fail: { wound: 1 } }, B: { label: "Climb an oak (+1 Mud), safe", fx: { mud: 1 } } },
    46: { title: "Hermit's Mortar", A: { label: "Spend 1 Herb to brew +2 Tonics at once", cost: { herbs: 1 }, fx: { tonics: 2 } }, B: { label: "Trade 1 Food for +2 Herbs & +1g", cost: { food: 1 }, fx: { herbs: 2, gold: 1 } } },

    51: { title: "Lord Otto's Archery", A: { label: "Shoot (1d6+Craft ≥ 5): +3g & +1 Tonic (fail: −1g)", check: { stat: "craft", dir: "ge", target: 5 }, ok: { gold: 3, tonics: 1 }, fail: { loseGold: 1 } }, B: { label: "Praise his shot: mark 1 Speech ○ & +1g", fx: { growRow: 1, gold: 1 } } },
    52: { title: "Sir Albrecht's Courier", A: { label: "Ride pillion up to 2 free hexes (no 2nd Fate)", fx: { freeMove: 2 } }, B: { label: "Carry sealed letter instead: +3g", fx: { gold: 3 } } },
    53: { title: "Bailiff's Road Patrol", A: { label: "Pay 2g: −1 Sin (if 0 Sin: gain +2g instead!)", fx: { patrolA: true } }, B: { label: "Aid their watch: +1 Tonic & mark 1 Combat ○", fx: { tonics: 1, growRow: 0 } } },
    54: { title: "Runaway Packhorse", A: { label: "Calm (1d6+Speech ≥ 4): move 2 free hexes & +1g (fail: +1 Mud)", check: { stat: "speech", dir: "ge", target: 4 }, ok: { freeMove: 2, gold: 1 }, fail: { mud: 1 } }, B: { label: "Loot saddlebag: +1 Relic & +1 Sin", fx: { relics: 1, sin: 1 } } },
    55: { title: "Abbeyvale Almoner", A: { label: "Receive penance: −1 Sin & heal 1 Wound", fx: { clearSin: 1, heal: 1 } }, B: { label: "Give 1g alms: +2 Tonics & −1 Mud", cost: { gold: 1 }, fx: { tonics: 2, clearMud: 1 } } },
    56: { title: "Broken Wain Wheel", A: { label: "Mend (1d6+Craft ≥ 4): +3g & +1 Tonic (fail: +1 Mud)", check: { stat: "craft", dir: "ge", target: 4 }, ok: { gold: 3, tonics: 1 }, fail: { mud: 1 } }, B: { label: "Help unload casks: +1g & +1 Dried Food", fx: { gold: 1, dried: 1 } } },

    61: { title: "Old Border Survivor", A: { label: "Take coin (+2g) & mark any 1 Grow ○", fx: { gold: 2, freeGrow: 1 } }, B: { label: "Accept family remedy: +2 Tonics", fx: { tonics: 2 } } },
    62: { title: "Blackthorn Deserter", A: { label: "Pay 2g: Blackthorn Keep is 5+ for you & +1 Tonic", cost: { gold: 2 }, fx: { keepDiscount: true, tonics: 1 } }, B: { label: "Share 1 Food: +1 Relic", cost: { food: 1 }, fx: { relics: 1 } } },
    63: { title: "Wayside Stone Shrine", A: { label: "Kneel in penance: −1 Sin & clear all Mud", fx: { clearSin: 1, clearAllMud: true } }, B: { label: "Offer a vow: +1 Tonic & heal 1 Wound", fx: { tonics: 1, heal: 1 } } },
    64: { title: "Wrecked Raider Cart", A: { label: "Salvage +1 Relic cleanly (0 Sin)", fx: { relics: 1 } }, B: { label: "Gather dry stores: +2 Dried Food & +2g", fx: { dried: 2, gold: 2 } } },
    65: { title: "Itinerant Grindstone", A: { label: "Hone edge: mark 1 Combat ○ (+1 Tonic if you own Sword)", fx: { growRow: 0, swordBonusTonic: true } }, B: { label: "Sell scrap iron: +3g", fx: { gold: 3 } } },
    66: { title: "Baron's Proclamation", A: { label: "Claim frontier silver: +3g & +1 Tonic", fx: { gold: 3, tonics: 1 } }, B: { label: "Royal training: mark any 2 Grow ○", fx: { freeGrow: 2 } } }
  };

  // All 36 Frontier Town Quests (Side B) with full narrative flavor + programmatic tracking
  const QUESTS = {
    11: { title: "Creekside Highwaymen", g: 2, t: 0, kind: "camp_any", req: 1, desc: "Cutthroats have been shaking down grain carts along the timber trails since dawn. Clear any Bandit Camp (Combat or Speech), then report back to any Town." },
    12: { title: "The Captain's Signet", g: 2, t: 1, kind: "camp_hard", req: 1, desc: "A scarred lieutenant wearing a stolen brass ring commands the valley's bolder raiders. Clear any 5+ or 6+ Bandit Camp (Combat or Speech) to recover his signet." },
    13: { title: "Southbank Scourge", g: 3, t: 0, kind: "camp_south", req: 1, desc: "Raiders skulking across the Tarn have raided southern cottages under cover of mist. Cross a wooden bridge and clear any Bandit Camp south of the River Tarn." },
    14: { title: "Twin Encampments", g: 2, t: 1, kind: "camp_any", req: 2, desc: "Two rival outlaw bands are carving up the barony's roads between them. Break their grip by clearing any 2 Bandit Camps (by Combat or Speech parley)." },
    15: { title: "Truce with the Outlaws", g: 3, t: 0, kind: "camp_speech", req: 1, desc: "The local reeve wants starving deserters dispersed without fresh graves in the churchyard. Disperse any Bandit Camp using Speech parley." },
    16: { title: "Banner of Blackthorn", g: 3, t: 1, kind: "keep", req: 1, desc: "The crimson pennant over Blackthorn's palisade mocks every honest bailiff in the shire. Conquer or sabotage Blackthorn Keep (6+) and topple its war banner." },

    21: { title: "The Pale Stag", g: 2, t: 1, kind: "hunt_trophy", req: 1, desc: "Woodcutters whisper of a snow-white hart slipping silently between the northern pines. Score a trophy Hunt (Fate − Craft ≤ 2) in any Hunting Woods." },
    22: { title: "Ironback Boar", g: 2, t: 0, kind: "hunt_deliver_hide", req: 1, desc: "A bristle-backed tusker has been rooting up turnip fields and goring stray hounds. Clear any Hunting Woods, then bring 1 Hide to any Town (keep normal sale gold too)." },
    23: { title: "Fen Wolf Pack", g: 3, t: 0, kind: "mud_and_hunt", req: 1, desc: "Gaunt grey wolves have been stalking sheepfolds from the wet reedbeds at dusk. Cross a Mud Marsh (+1 Mud) and clear any Hunting Woods hex." },
    24: { title: "Briarfield Pelt Order", g: 3, t: 1, kind: "trophy_briarfield", req: 1, desc: "The master saddler needs thick winter pelts to line cavalry blankets before frost. Score a trophy Hunt (≤ 2) and bring 1 Hide to Briarfield Stables." },
    25: { title: "Winter Provisions", g: 3, t: 0, kind: "dry_deliver", req: 1, desc: "The town granary is running lean and the garrison needs travel rations that keep. Dry 2 Fresh → 1 Dried Food, then deliver 1 Dried Food (spent) to any Town." },
    26: { title: "Master Tracker", g: 2, t: 1, kind: "hunt_any", req: 2, desc: "Lord Otto seeks a keen-eyed woodsman who knows every game trail in the barony. Prove your craft by clearing any 2 Hunting Woods hexes." },

    31: { title: "Abbey Plague Draught", g: 3, t: 1, kind: "herb_deliver_abbey", req: 1, desc: "Fever has struck a hamlet on the riverbank and the monks' mortar shelves are bare. Clear a Herb Glade and deliver 2 Herbs (spent) to Abbeyvale." },
    32: { title: "Meadow Tincture", g: 2, t: 0, kind: "herb_trophy_brew", req: 1, desc: "The town barber-surgeon requires fresh-cut yarrow steeped before its morning dew dries. Score a trophy Forage (≤ 2) and brew 1 Tonic (2 Herbs → 1 Tonic)." },
    33: { title: "Bog-Moss Cure", g: 3, t: 0, kind: "mud_and_herb", req: 1, desc: "Old midwives swear marsh sphagnum and wild sage draw rot from a sword cut. Cross a Mud Marsh (+1 Mud), clear a Herb Glade, then visit any Town." },
    34: { title: "Twin Harvest", g: 2, t: 1, kind: "herb_any", req: 2, desc: "Drought withered the walled kitchen gardens, leaving herbalists scouring wild meadows. Replenish the valley's stores by clearing any 2 Herb Glades." },
    35: { title: "Alchemist's Order", g: 4, t: 0, kind: "deliver_tonic_go", req: 1, desc: "A visiting clerk urgently needs a sealed vial of distilled cordial before riding east. Deliver 1 Tonic (spent) to Greystone or Oakhaven (different Town from acceptance)." },
    36: { title: "Woodland Survey", g: 2, t: 1, kind: "herb_and_hunt", req: 1, desc: "The forester's ledger is out of date after last season's storms felled half the timber. Chart the wilds by clearing 1 Herb Glade and 1 Hunting Woods." },

    41: { title: "The Bailiff's Coffer", g: 2, t: 1, kind: "chest_clean", req: 1, desc: "A rusted strongbox was hidden among old stone walls during border skirmishes. Unlock any Locked Chest cleanly (Fate + Craft ≥ 5) without taking Sin." },
    42: { title: "Stolen Abbey Chalice", g: 3, t: 0, kind: "relic_abbey", req: 1, desc: "Sacristans mourn a gilded chalice pilfered from the cloister during last autumn's raid. Recover 1 Relic and bring or sell it at Abbeyvale (+3g bonus)." },
    43: { title: "Sunken Strongbox", g: 3, t: 0, kind: "chest_other_bank", req: 1, desc: "Fishermen spotted ironbound planks wedged beneath old ruins across the far riverbank. Cross a wooden bridge and open any Locked Chest on the opposite bank." },
    44: { title: "Gilded Psalter", g: 2, t: 1, kind: "chest_clean_town", req: 1, desc: "An illuminated prayer book lies lost in the hills, and the dean demands honest hands. Open any Locked Chest, then end a turn in any Town with 0 Sin." },
    45: { title: "Reliquary Recovery", g: 3, t: 1, kind: "chest_and_camp", req: 1, desc: "Raiders split a merchant family's heirlooms between a hidden ruin and their camp. Recover the hoard by clearing 1 Locked Chest and 1 Bandit Camp." },
    46: { title: "Antiquary's Pair", g: 2, t: 1, kind: "chest_any", req: 2, desc: "A scholar from the capital pays handsomely for artifacts unearthed from forgotten barrows. Explore two frontier ruins by opening any 2 Locked Chests." },

    51: { title: "Sealed Charter", g: 3, t: 0, kind: "town_far_speech", req: 1, desc: "A wax-sealed tax writ must be read aloud before a distant town council without delay. Travel to another Town at least 4 hexes away and pass Fate + Speech ≥ 5." },
    52: { title: "Spotless Audience", g: 3, t: 1, kind: "spotless_speech", req: 1, desc: "Aldermen refuse to hear any petitioner arriving mud-spattered or stained by scandal. End in Greystone or Aldenford (whichever is farther) with 0 Mud & 0 Sin and pass 5+ Speech." },
    53: { title: "Three-Town Circuit", g: 2, t: 1, kind: "visit_2_towns", req: 2, desc: "The shire clerk needs royal market decrees posted on every square before week's end. End turns in 2 other Towns different from where you accepted this Quest." },
    54: { title: "Remount Commission", g: 3, t: 0, kind: "visit_briarfield", req: 1, desc: "The bailiff suspects the stables are holding back sound geldings from the militia levy. Ride to Briarfield Stables to inspect mounts, then report to any Town." },
    55: { title: "Bailiff's Tax Audit", g: 2, t: 1, kind: "audit_speech", req: 1, desc: "Town stewards only open their ledger books to envoys backed by visible frontier silver. Pass Fate + Speech ≥ 5 in any other Town while holding at least 5g." },
    56: { title: "Abbey Envoy", g: 3, t: 0, kind: "abbey_envoy", req: 1, desc: "Brother Thomas requests a clean-handed messenger to settle a tithe dispute over wine. End in Abbeyvale (or Oakhaven if accepted in Abbeyvale) with 0 Sin and pass 5+ Speech." },

    61: { title: "Bridge Warden", g: 2, t: 1, kind: "bridges_2", req: 2, desc: "Spring floodwaters have loosened pilings along the Tarn's timber crossings. Inspect the valley's planks by crossing at least 2 different wooden bridges." },
    62: { title: "Highroad Watch", g: 3, t: 1, kind: "events_2", req: 2, desc: "Travelers complain the open country lanes have gone unpatrolled since last month's thaw. Ride the back roads by resolving 2 Road Events (empty hex, Fate 4–6)." },
    63: { title: "Pilgrim Escort", g: 3, t: 0, kind: "escort_no_wound", req: 1, desc: "A frail penitent begs safe passage along the valley road without a scratch or ambush. Travel from this Town to Abbeyvale (or Greystone if here) taking 0 Wounds." },
    64: { title: "Frontier Courier", g: 2, t: 1, kind: "courier_dried", req: 2, desc: "Despatch riders must travel self-reliant with dry salt-meat packed in their saddlebags. End turns in 2 different Towns while carrying at least 1 Dried Food each time." },
    65: { title: "Mire Reconnaissance", g: 3, t: 1, kind: "mud_2_bath", req: 1, desc: "Scouts must chart passable tracks through boggy lowlands before baggage wagons bog down. Cross 2 Mud Marshes, then wash clean (0 Mud) at any Town Bathhouse." },
    66: { title: "Warden's Outfitting", g: 3, t: 0, kind: "gear_2_town", req: 1, desc: "The captain of the watch only grants charters to wayfarers equipped for the frontier. Own any 2 Gear items and end a turn in a different Town." }
  };

  // ====== HAND-DRAWN RIVER TARN VALLEY SVG RENDERER (With Interactive Hex Overlay!) ======
  const R = 33.8;
  const W = Math.sqrt(3) * R;
  const stepY = 1.5 * R;
  const startX = 74;
  const startY = 40;

  function hexCenter(c, r) {
    return { x: startX + c * W + (r % 2 === 1 ? W / 2 : 0), y: startY + r * stepY };
  }
  function hexCenterByKey(key) {
    const [c, r] = key.split(",").map(Number);
    return hexCenter(c, r);
  }
  function hexVertex(c, r, idx) {
    const { x, y } = hexCenter(c, r);
    const a = (Math.PI / 180) * (60 * idx - 90);
    return { x: x + R * Math.cos(a), y: y + R * Math.sin(a) };
  }
  function hexPoints(cx, cy, rad) {
    const pts = [];
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 180) * (60 * i - 90);
      pts.push(`${(cx + rad * Math.cos(a)).toFixed(1)},${(cy + rad * Math.sin(a)).toFixed(1)}`);
    }
    return pts.join(" ");
  }

  function renderInteractiveMap(svg, onHexClick, onHexHover) {
    const NS = "http://www.w3.org/2000/svg";
    svg.innerHTML = "";
    function el(tag, attrs, parent) {
      const node = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, v);
      if (parent) parent.appendChild(node);
      return node;
    }
    function addIcon(id, cx, cy, size, color, parent) {
      return el("use", { href: "#" + id, x: (cx - size / 2).toFixed(1), y: (cy - size / 2).toFixed(1), width: size, height: size, style: `color:${color};` }, parent);
    }

    let rngState = 1412;
    function rand() { rngState = (rngState * 1664525 + 1013904223) >>> 0; return rngState / 4294967296; }
    function jit(amt = 0.8) { return (rand() - 0.5) * 2 * amt; }
    function inkLine(g, x1, y1, x2, y2, sw = 0.78, col = "#3f2f20", op = 0.9) {
      const mx = (x1 + x2) / 2 + jit(0.75), my = (y1 + y2) / 2 + jit(0.75);
      return el("path", { d: `M${x1.toFixed(1)},${y1.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`, fill: "none", stroke: col, "stroke-width": sw, "stroke-linecap": "round", opacity: op }, g);
    }
    function sketchHexPath(cx, cy, rad) {
      const verts = [];
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 180) * (60 * i - 90);
        verts.push({ x: cx + rad * Math.cos(a), y: cy + rad * Math.sin(a) });
      }
      let d = `M${verts[0].x.toFixed(1)},${verts[0].y.toFixed(1)}`;
      for (let i = 0; i < 6; i++) {
        const a = verts[i], b = verts[(i + 1) % 6];
        d += ` Q${((a.x + b.x) / 2 + jit(0.45)).toFixed(1)},${((a.y + b.y) / 2 + jit(0.45)).toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`;
      }
      return d + " Z";
    }

    const INK = "#3b2c1e", INK_SOFT = "#5e4a35";
    function sketchHill(g, x, y, rx, ry, wash = "#ece4cd") {
      const xL = x - rx, xR = x + rx, topY = y - ry;
      el("path", { d: `M${xL.toFixed(1)},${y.toFixed(1)} C${(x - rx * 0.55).toFixed(1)},${(topY - ry * 0.25).toFixed(1)} ${(x + rx * 0.45).toFixed(1)},${(topY - ry * 0.15).toFixed(1)} ${xR.toFixed(1)},${y.toFixed(1)} Z`, fill: wash, opacity: 0.7 }, g);
      el("path", { d: `M${xL.toFixed(1)},${y.toFixed(1)} C${(x - rx * 0.5).toFixed(1)},${(topY - ry * 0.22).toFixed(1)} ${(x + rx * 0.45).toFixed(1)},${(topY - ry * 0.18).toFixed(1)} ${xR.toFixed(1)},${(y + jit(0.4)).toFixed(1)}`, fill: "none", stroke: INK_SOFT, "stroke-width": 0.8, "stroke-linecap": "round" }, g);
    }
    function sketchPine(g, x, y, s = 1, wash = "#9cb48e") {
      inkLine(g, x, y, x, y - 4.5 * s, 1.0 * s, INK);
      el("path", { d: `M${x - 4.6 * s},${y - 2.8 * s} Q${x - 1.8 * s},${y - 7 * s} ${x},${y - 12.2 * s} Q${x + 1.8 * s},${y - 7 * s} ${x + 4.6 * s},${y - 2.8 * s} Z`, fill: wash, "fill-opacity": 0.65, stroke: INK, "stroke-width": 0.7, "stroke-linejoin": "round" }, g);
      inkLine(g, x - 3.6 * s, y - 5.2 * s, x + 3.4 * s, y - 5.2 * s, 0.55, INK, 0.75);
      inkLine(g, x - 2.4 * s, y - 8.2 * s, x + 2.4 * s, y - 8.2 * s, 0.52, INK, 0.75);
    }
    function sketchOak(g, x, y, s = 1, wash = "#aec197") {
      inkLine(g, x, y, x + jit(0.3), y - 4.8 * s, 1.05 * s, INK);
      el("path", { d: `M${x - 4.4 * s},${y - 5.2 * s} C${x - 6.4 * s},${y - 8 * s} ${x - 4 * s},${y - 11.4 * s} ${x - 1 * s},${y - 10.7 * s} C${x + 1 * s},${y - 12.4 * s} ${x + 5 * s},${y - 11 * s} ${x + 4.8 * s},${y - 8 * s} C${x + 6.4 * s},${y - 6.4 * s} ${x + 4.4 * s},${y - 4.2 * s} ${x + 1.4 * s},${y - 4.6 * s} C${x - 1 * s},${y - 4 * s} ${x - 3.6 * s},${y - 4.4 * s} ${x - 4.4 * s},${y - 5.2 * s} Z`, fill: wash, "fill-opacity": 0.65, stroke: INK, "stroke-width": 0.72 }, g);
    }
    function sketchGrass(g, x, y) {
      inkLine(g, x - 2.2, y, x - 3.4, y - 2.8, 0.55, INK_SOFT, 0.65);
      inkLine(g, x, y, x + 0.2, y - 3.4, 0.55, INK_SOFT, 0.65);
      inkLine(g, x + 2.2, y, x + 3.4, y - 2.5, 0.55, INK_SOFT, 0.65);
    }
    function sketchTower(g, x, y, w, h, roofCol = "#b85d47") {
      const xL = x - w / 2, yT = y - h;
      el("rect", { x: xL, y: yT, width: w, height: h, fill: "#f4ede0", stroke: INK, "stroke-width": 0.78 }, g);
      el("rect", { x: x + w * 0.14, y: yT, width: w * 0.36, height: h, fill: "#d8cbb4", opacity: 0.52 }, g);
      if (roofCol) el("polygon", { points: `${xL - 1.3},${yT} ${x},${yT - w * 0.75} ${xL + w + 1.3},${yT}`, fill: roofCol, stroke: INK, "stroke-width": 0.78, "stroke-linejoin": "round" }, g);
      else el("path", { d: `M${xL - 0.8},${yT} V${yT - 2.6} H${xL + w * 0.32} V${yT - 0.5} H${xL + w * 0.68} V${yT - 2.6} H${xL + w + 0.8} V${yT} Z`, fill: "#e6dbc8", stroke: INK, "stroke-width": 0.72 }, g);
      el("rect", { x: x - 1, y: yT + h * 0.35, width: 2, height: 3.4, rx: 0.9, fill: INK }, g);
    }
    function sketchHouse(g, x, y, w, h, roofCol = "#c77459") {
      const xL = x - w / 2, yT = y - h;
      el("rect", { x: xL, y: yT, width: w, height: h, fill: "#f6f0e4", stroke: INK, "stroke-width": 0.74 }, g);
      el("polygon", { points: `${xL - 1.4},${yT} ${x},${yT - h * 0.7} ${xL + w + 1.4},${yT}`, fill: roofCol, stroke: INK, "stroke-width": 0.74, "stroke-linejoin": "round" }, g);
    }
    function sketchTent(g, x, y, s = 1, wash = "#e0a590") {
      el("path", { d: `M${x - 4.8 * s},${y} Q${x - 2.2 * s},${y - 3.8 * s} ${x},${y - 8.6 * s} Q${x + 2.2 * s},${y - 3.8 * s} ${x + 4.8 * s},${y} Z`, fill: wash, "fill-opacity": 0.8, stroke: INK, "stroke-width": 0.7, "stroke-linejoin": "round" }, g);
      el("path", { d: `M${x - 1.4 * s},${y} L${x},${y - 4.2 * s} L${x + 1.4 * s},${y} Z`, fill: "#3b231b" }, g);
    }
    function sketchMarsh(g, cx, cy) {
      el("path", { d: `M${cx - 18},${cy - 9} C${cx - 15},${cy - 14} ${cx - 4},${cy - 14} ${cx + 2},${cy - 10} C${cx + 4},${cy - 6} ${cx - 9},${cy - 4} ${cx - 18},${cy - 9} Z`, fill: "#cfe0df", "fill-opacity": 0.75, stroke: "#6c8686", "stroke-width": 0.65 }, g);
      el("path", { d: `M${cx + 1},${cy + 11} C${cx + 6},${cy + 7} ${cx + 17},${cy + 8} ${cx + 19},${cy + 13} C${cx + 16},${cy + 16} ${cx + 4},${cy + 15} ${cx + 1},${cy + 11} Z`, fill: "#cfe0df", "fill-opacity": 0.72, stroke: "#6c8686", "stroke-width": 0.65 }, g);
    }
    function sketchHerbGlade(g, cx, cy) {
      sketchHill(g, cx, cy - 11, 19, 7, "#e3ebd4");
      for (const [dx, dy] of [[-16, -7], [16, -7], [-14, 12], [14, 12]]) {
        el("path", { d: `M${cx + dx},${cy + dy} Q${cx + dx - 3.5},${cy + dy - 3.4} ${cx + dx - 1.8},${cy + dy - 6.2} M${cx + dx},${cy + dy} Q${cx + dx + 3.5},${cy + dy - 3.4} ${cx + dx + 1.8},${cy + dy - 6.2}`, fill: "none", stroke: "#4c6e46", "stroke-width": 0.75, "stroke-linecap": "round" }, g);
        el("circle", { cx: cx + dx - 1.8, cy: cy + dy - 6.4, r: 1.3, fill: "#dfa035" }, g);
        el("circle", { cx: cx + dx + 1.8, cy: cy + dy - 6.1, r: 1.2, fill: "#b06c96" }, g);
      }
    }

    const defs = el("defs", {}, svg);
    const bgDecorLayer = el("g", {}, svg);
    const tileLayer = el("g", {}, svg);
    const borderLayer = el("g", {}, svg);
    const riverLayer = el("g", {}, svg);
    const landmarkLayer = el("g", {}, svg);
    const badgeLayer = el("g", {}, svg);
    const trailLayer = el("g", { id: "map-trail-layer" }, svg);
    const clearedLayer = el("g", { id: "map-cleared-layer" }, svg);
    const hoverLayer = el("g", { id: "map-hover-layer" }, svg);
    const playerLayer = el("g", { id: "map-player-layer" }, svg);
    const hitLayer = el("g", { id: "map-hit-layer" }, svg);

    // Hand-drawn 6-Sided Hex Direction Compass (1=NE, 2=E, 3=SE, 4=SW, 5=W, 6=NW)
    const compassX = 46, compassY = 438;
    const compass = el("g", { transform: `translate(${compassX}, ${compassY})` }, bgDecorLayer);
    el("circle", { cx: 0, cy: 0, r: 30.5, fill: "#faf3e3", "fill-opacity": 0.72, stroke: "#b89f78", "stroke-width": 0.85, "stroke-dasharray": "2.5 2" }, compass);
    el("polygon", { points: hexPoints(0, 0, 14.5), fill: "#fffdf8", stroke: INK, "stroke-width": 1.25 }, compass);
    const cLbl = el("text", { x: 0, y: 2.8, "text-anchor": "middle", "font-family": "Iowan Old Style, Georgia, serif", "font-size": 7.6, "font-weight": "800", fill: "#245432" }, compass);
    cLbl.textContent = "DIR";
    for (const d of [{ num: 1, deg: -60 }, { num: 2, deg: 0 }, { num: 3, deg: 60 }, { num: 4, deg: 120 }, { num: 5, deg: 180 }, { num: 6, deg: 240 }]) {
      const rad = (d.deg * Math.PI) / 180, cos = Math.cos(rad), sin = Math.sin(rad);
      el("line", { x1: (cos * 12.6).toFixed(1), y1: (sin * 12.6).toFixed(1), x2: (cos * 22.8).toFixed(1), y2: (sin * 22.8).toFixed(1), stroke: "#8b231a", "stroke-width": 1.45, "stroke-linecap": "round" }, compass);
      const perpX = -sin, perpY = cos;
      const ax = cos * 24.4, ay = sin * 24.4;
      const bx1 = cos * 20.0 + perpX * 2.6, by1 = sin * 20.0 + perpY * 2.6;
      const bx2 = cos * 20.0 - perpX * 2.6, by2 = sin * 20.0 - perpY * 2.6;
      el("polygon", { points: `${ax.toFixed(1)},${ay.toFixed(1)} ${bx1.toFixed(1)},${by1.toFixed(1)} ${bx2.toFixed(1)},${by2.toFixed(1)}`, fill: "#8b231a" }, compass);
      const nx = cos * 31.2, ny = sin * 31.2;
      el("circle", { cx: nx.toFixed(1), cy: ny.toFixed(1), r: 6.7, fill: "#fffdf8", stroke: INK, "stroke-width": 1.15 }, compass);
      const nt = el("text", { x: nx.toFixed(1), y: (ny + 2.9).toFixed(1), "text-anchor": "middle", "font-family": "Avenir Next, sans-serif", "font-size": 8.4, "font-weight": "800", fill: "#221912" }, compass);
      nt.textContent = String(d.num);
    }

    function drawIconMedallion(cx, cy, iconId, accent, fillBg = "#fffdf8") {
      el("circle", { cx, cy: cy + 3, r: 11.4, fill: fillBg, opacity: 0.95, stroke: accent, "stroke-width": 1.25 }, badgeLayer);
      addIcon(iconId, cx, cy + 3, 15.0, accent, badgeLayer);
    }
    function drawCampBadge(cx, cy, strNum, lootMode) {
      el("circle", { cx, cy: cy - 3.5, r: 11.2, fill: "#fffdf8", opacity: 0.96, stroke: "#8b231a", "stroke-width": 1.25 }, badgeLayer);
      addIcon("i-swords", cx, cy - 3.5, 14.5, "#8b231a", badgeLayer);
      el("rect", { x: cx - 23.5, y: cy + 9.2, width: 47, height: 14, rx: 3.5, fill: "#fffdf8", opacity: 0.96, stroke: "#8b231a", "stroke-width": 0.95 }, badgeLayer);
      if (lootMode === "relic2g") {
        const tg = el("text", { x: cx - 12.0, y: cy + 19.0, "text-anchor": "middle", "font-family": "Avenir Next, sans-serif", "font-weight": "800", "font-size": 7.6, fill: "#221912" }, badgeLayer);
        tg.textContent = `${strNum}+·`;
        addIcon("i-relic", cx + 2.5, cy + 16.2, 12.6, "#875e0f", badgeLayer);
        const tg2 = el("text", { x: cx + 15.5, y: cy + 19.0, "text-anchor": "middle", "font-family": "Avenir Next, sans-serif", "font-weight": "800", "font-size": 7.5, fill: "#875e0f" }, badgeLayer);
        tg2.textContent = "2g";
      } else if (lootMode === "relic") {
        const tg = el("text", { x: cx - 7.5, y: cy + 19.0, "text-anchor": "middle", "font-family": "Avenir Next, sans-serif", "font-weight": "800", "font-size": 7.9, fill: "#221912" }, badgeLayer);
        tg.textContent = `${strNum}+ ·`;
        addIcon("i-relic", cx + 10.5, cy + 16.2, 12.6, "#875e0f", badgeLayer);
      } else {
        const tg = el("text", { x: cx, y: cy + 19.0, "text-anchor": "middle", "font-family": "Avenir Next, sans-serif", "font-weight": "800", "font-size": 7.9, fill: "#221912" }, badgeLayer);
        tg.textContent = `${strNum}+ · 2g`;
      }
    }
    function drawSettlementBanner(cx, cy, opts) {
      const { accent, fillBg = "#fffdf8", title, icon, icon2, reqTxt, shopIcon, shopColor, extraIcon } = opts;
      const h = extraIcon ? 33.5 : 23.5, w = extraIcon ? 62 : (title.length >= 10 ? 58 : 56);
      const topY = extraIcon ? cy - 5.5 : cy - 2.5;
      el("rect", { x: cx - w / 2, y: topY, width: w, height: h, rx: 3.5, fill: fillBg, opacity: 0.96, stroke: accent, "stroke-width": 1.05 }, badgeLayer);
      const t1 = el("text", { x: cx, y: topY + 8.6, "text-anchor": "middle", "font-family": "Iowan Old Style, Georgia, serif", "font-weight": "800", "font-size": title.length >= 10 ? 6.4 : 7.5, fill: accent }, badgeLayer);
      t1.textContent = title;
      if (icon && icon2) {
        addIcon(icon, cx - 19.0, topY + 16.5, 12.4, "#8b231a", badgeLayer);
        addIcon(icon2, cx - 6.0, topY + 16.5, 12.4, "#245432", badgeLayer);
        const t2 = el("text", { x: cx + 12.8, y: topY + 19.4, "text-anchor": "middle", "font-family": "Avenir Next, sans-serif", "font-weight": "800", "font-size": 8.0, fill: "#221912" }, badgeLayer);
        t2.textContent = reqTxt;
      } else if (icon && shopIcon) {
        addIcon(icon, cx - 19.0, topY + 16.4, 12.4, accent, badgeLayer);
        const t2 = el("text", { x: cx - 5.0, y: topY + 19.4, "text-anchor": "middle", "font-family": "Avenir Next, sans-serif", "font-weight": "800", "font-size": 7.6, fill: "#221912" }, badgeLayer);
        t2.textContent = reqTxt;
        el("line", { x1: cx + 5.5, y1: topY + 11.2, x2: cx + 5.5, y2: topY + 21.4, stroke: "#cbb89d", "stroke-width": 0.85 }, badgeLayer);
        addIcon(shopIcon, cx + 16.8, topY + 16.4, 12.4, shopColor || accent, badgeLayer);
      } else if (icon) {
        addIcon(icon, cx - 10.5, topY + 16.4, 12.4, accent, badgeLayer);
        const t2 = el("text", { x: cx + 7.5, y: topY + 19.4, "text-anchor": "middle", "font-family": "Avenir Next, sans-serif", "font-weight": "800", "font-size": 7.9, fill: "#221912" }, badgeLayer);
        t2.textContent = reqTxt;
      }
      if (extraIcon) {
        addIcon("i-flask", cx - 23.5, topY + 27.0, 12.0, "#8b231a", badgeLayer);
        const t3a = el("text", { x: cx - 12.2, y: topY + 29.8, "text-anchor": "middle", "font-family": "Avenir Next, sans-serif", "font-weight": "800", "font-size": 7.0, fill: "#8b231a" }, badgeLayer);
        t3a.textContent = "1g";
        el("line", { x1: cx - 6.0, y1: topY + 22.4, x2: cx - 6.0, y2: topY + 32.0, stroke: "#cbb89d", "stroke-width": 0.75 }, badgeLayer);
        const t3b = el("text", { x: cx + 6.5, y: topY + 29.8, "text-anchor": "middle", "font-family": "Avenir Next, sans-serif", "font-weight": "800", "font-size": 6.8, fill: "#5d2f58" }, badgeLayer);
        t3b.textContent = "2g→−";
        addIcon("i-sin", cx + 23.0, topY + 27.0, 12.0, "#8b231a", badgeLayer);
      }
    }

    const hitPolys = {};
    for (const key of VALID_HEXES) {
      const [c, r] = key.split(",").map(Number);
      const { x: cx, y: cy } = hexCenter(c, r);
      const sp = SPECIALS[key];
      const seed = (c * 17 + r * 31) % 11;

      const clipId = `phc-${c}-${r}`;
      const cp = el("clipPath", { id: clipId }, defs);
      el("polygon", { points: hexPoints(cx, cy, R - 0.5) }, cp);

      let fill = "#f7f3e4", stroke = "#8a755c", sw = 0.92;
      if (!sp) fill = seed % 3 === 0 ? "#f4f2e1" : (seed % 3 === 1 ? "#f8f4e4" : "#f1f2e0");
      else if (sp.type === "mud") fill = "#ede4d0";
      else if (sp.type === "town") { fill = "#edf1f5"; stroke = "#1f4568"; sw = 1.5; }
      else if (sp.type === "keep") { fill = "#f4e6dc"; stroke = "#8b231a"; sw = 1.6; }
      else if (sp.type === "camp") { fill = "#f7ebe3"; stroke = "#8b231a"; sw = 1.25; }
      else if (sp.type === "deer" || sp.type === "herb" || sp.type === "stables") { fill = "#eef3e4"; stroke = "#245432"; sw = 1.15; }
      else if (sp.type === "chest") { fill = "#f6eedb"; stroke = "#875e0f"; sw = 1.2; }

      const tg = el("g", { "clip-path": `url(#${clipId})` }, tileLayer);
      el("polygon", { points: hexPoints(cx, cy, R), fill }, tg);

      if (!sp) {
        if (seed % 4 === 0) { sketchHill(tg, cx - 9, cy - 10, 14, 7.5, "#eae4cc"); sketchOak(tg, cx + 14, cy - 10, 0.68); sketchGrass(tg, cx - 12, cy + 15); }
        else if (seed % 4 === 1) { sketchPine(tg, cx - 15, cy - 8, 0.76, "#a5ba96"); sketchPine(tg, cx - 9, cy - 14, 0.66, "#b1c4a3"); sketchOak(tg, cx + 14, cy + 14, 0.70); }
        else if (seed % 4 === 2) { inkLine(tg, cx - 16, cy - 12, cx + 16, cy - 14, 0.6, "#b5a474", 0.65); sketchHill(tg, cx + 10, cy + 17, 12, 5.5, "#ebe4ca"); sketchGrass(tg, cx - 13, cy + 13); }
        else { sketchOak(tg, cx - 13, cy - 9, 0.70); sketchOak(tg, cx + 13, cy - 8, 0.66); sketchGrass(tg, cx, cy + 16); }
      } else if (sp.type === "mud") {
        sketchMarsh(tg, cx, cy); drawIconMedallion(cx, cy - 2, "i-mud", "#6e5239", "#f7f1e3");
      } else if (sp.type === "deer") {
        sketchPine(tg, cx - 16, cy - 5, 0.80); sketchPine(tg, cx - 10, cy - 14, 0.74); sketchPine(tg, cx + 10, cy - 14, 0.74); sketchPine(tg, cx + 16, cy - 5, 0.80);
        drawIconMedallion(cx, cy, "i-deer", "#245432");
      } else if (sp.type === "herb") {
        sketchHerbGlade(tg, cx, cy); drawIconMedallion(cx, cy, "i-leaf", "#245432");
      } else if (sp.type === "chest") {
        sketchHill(tg, cx, cy - 10, 18, 8, "#eae0c5");
        el("path", { d: `M${cx - 15},${cy - 9} L${cx - 14.5},${cy - 19} L${cx - 9},${cy - 18} L${cx - 8.5},${cy - 14.5} L${cx - 5},${cy - 15.5} L${cx - 4.5},${cy - 9} Z`, fill: "#e2d8c5", stroke: INK, "stroke-width": 0.68 }, tg);
        el("path", { d: `M${cx + 7},${cy - 9} L${cx + 7.5},${cy - 17} L${cx + 13.5},${cy - 16} L${cx + 13},${cy - 9} Z`, fill: "#d8ccb6", stroke: INK, "stroke-width": 0.68 }, tg);
        drawIconMedallion(cx, cy, "i-chest", "#875e0f");
      } else if (sp.type === "camp") {
        sketchPine(tg, cx - 16, cy - 7, 0.75, "#8ea383"); sketchPine(tg, cx + 16, cy - 7, 0.75, "#8ea383");
        sketchTent(tg, cx - 13, cy - 6, 0.76, "#e2ad98"); sketchTent(tg, cx + 13, cy - 6, 0.76, "#d89b84");
        drawCampBadge(cx, cy, sp.str, sp.loot);
      } else if (sp.type === "town") {
        sketchHill(tg, cx, cy - 4, 26, 11.5, "#e8dec6");
        const lg = el("g", {}, landmarkLayer);
        if (sp.townKind === "aldenford") {
          sketchTower(lg, cx - 17, cy - 5, 9.5, 20, "#c46c54"); sketchTower(lg, cx + 17, cy - 5, 9.5, 20, "#c46c54");
          el("rect", { x: cx - 13.5, y: cy - 14, width: 27, height: 8, fill: "#efe7d7", stroke: INK, "stroke-width": 0.8 }, lg);
          sketchTower(lg, cx, cy - 9, 8.5, 19, "#a84f3b");
          sketchHouse(lg, cx - 7, cy - 4.5, 10, 7, "#d4816a"); sketchHouse(lg, cx + 7, cy - 4.5, 10, 6.5, "#bd654e");
        } else if (sp.townKind === "greystone") {
          sketchTower(lg, cx - 16, cy - 5, 9.5, 18, null); sketchTower(lg, cx + 16, cy - 5, 9.5, 18, null);
          el("rect", { x: cx - 12.5, y: cy - 14, width: 25, height: 8, fill: "#e6dfd0", stroke: INK, "stroke-width": 0.8 }, lg);
          sketchTower(lg, cx, cy - 6, 11.5, 19.5, "#4d6f8f");
        } else if (sp.townKind === "abbeyvale") {
          sketchTower(lg, cx - 11.5, cy - 5, 9, 23, "#7b5676"); sketchTower(lg, cx + 11.5, cy - 5, 9, 23, "#7b5676");
          el("polygon", { points: `${cx - 10},${cy - 5} ${cx - 10},${cy - 20} ${cx},${cy - 26.5} ${cx + 10},${cy - 20} ${cx + 10},${cy - 5}`, fill: "#f4eee2", stroke: INK, "stroke-width": 0.8 }, lg);
          el("circle", { cx, cy: cy - 15.8, r: 3, fill: "#8c6988", stroke: INK, "stroke-width": 0.55 }, lg);
          inkLine(lg, cx, cy - 26.5, cx, cy - 31.5, 0.95, INK); inkLine(lg, cx - 2.1, cy - 29.4, cx + 2.1, cy - 29.4, 0.85, INK);
        } else if (sp.townKind === "oakhaven") {
          sketchOak(lg, cx - 19.5, cy - 5, 0.85); sketchTower(lg, cx - 8, cy - 5, 9, 22, "#b8904a");
          sketchHouse(lg, cx + 7, cy - 4.5, 13.5, 9, "#cfa561"); sketchHouse(lg, cx + 16, cy - 3.5, 9.5, 6.2, "#b58942");
        }
        drawSettlementBanner(cx, cy, { accent: "#1f4568", title: sp.title, icon: "i-scroll", reqTxt: sp.reqTxt, shopIcon: sp.shopIcon, shopColor: sp.shopColor, extraIcon: sp.extraSin });
      } else if (sp.type === "keep") {
        sketchPine(tg, cx - 19, cy - 8, 0.8, "#6b7d65"); sketchPine(tg, cx + 19, cy - 8, 0.8, "#6b7d65");
        const lg = el("g", {}, landmarkLayer);
        sketchTower(lg, cx, cy - 8, 10.5, 20.5, "#8b231a");
        sketchTent(lg, cx - 13.5, cy - 5.5, 1.0, "#cf6c58"); sketchTent(lg, cx + 13.5, cy - 5.5, 1.0, "#bd5744");
        drawSettlementBanner(cx, cy, { accent: "#8b231a", fillBg: "#fff8f5", title: sp.title, icon: "i-swords", icon2: "i-craft", reqTxt: sp.reqTxt });
      } else if (sp.type === "stables") {
        const lg = el("g", {}, landmarkLayer);
        sketchHouse(lg, cx - 8, cy - 5.5, 15, 10, "#a67d54");
        inkLine(lg, cx + 2, cy - 7.2, cx + 22, cy - 7.6, 0.95, INK); inkLine(lg, cx + 2, cy - 11, cx + 22, cy - 11.4, 0.95, INK);
        drawSettlementBanner(cx, cy, { accent: "#245432", title: sp.title, icon: "i-horse", reqTxt: sp.reqTxt });
      }

      el("path", { d: sketchHexPath(cx, cy, R - 0.5), fill: "none", stroke, "stroke-width": sw, "stroke-linejoin": "round" }, borderLayer);

      // Interactive hit polygon on top
      const hp = el("polygon", { points: hexPoints(cx, cy, R - 1), class: "hex-hit", "data-key": key }, hitLayer);
      hp.addEventListener("click", () => onHexClick(key));
      hp.addEventListener("mouseenter", () => onHexHover(key));
      hp.addEventListener("mouseleave", () => onHexHover(null));
      hitPolys[key] = hp;
    }

    // River Tarn
    function smoothRiverPath(points) {
      const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      let d = `M${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
      const m0 = mid(points[0], points[1]);
      d += ` L${m0.x.toFixed(1)},${m0.y.toFixed(1)}`;
      for (let i = 1; i < points.length - 1; i++) {
        const m = mid(points[i], points[i + 1]);
        d += ` Q${points[i].x.toFixed(1)},${points[i].y.toFixed(1)} ${m.x.toFixed(1)},${m.y.toFixed(1)}`;
      }
      const last = points[points.length - 1];
      return d + ` L${last.x.toFixed(1)},${last.y.toFixed(1)}`;
    }
    const chainSpec = [
      [0,4,4],[0,4,3],[0,4,2],[1,4,3],[1,4,2],[1,5,1],[1,5,2],[2,6,1],[2,6,2],
      [3,6,3],[3,6,2],[4,7,5],[4,7,0],[4,7,1],[5,6,2],[6,6,3],[6,6,2],[7,6,3],[7,6,2]
    ];
    const pts = [{ x: 16, y: hexVertex(0, 4, 4).y - 5 }];
    for (const [c, r, vi] of chainSpec) {
      const p = hexVertex(c, r, vi);
      const prev = pts[pts.length - 1];
      if (Math.hypot(p.x - prev.x, p.y - prev.y) > 2) pts.push(p);
    }
    pts.push({ x: 604, y: pts[pts.length - 1].y + 15 });
    const riverD = smoothRiverPath(pts);
    el("path", { d: riverD, fill: "none", stroke: "#5c7585", "stroke-width": 9.5, "stroke-linejoin": "round", "stroke-linecap": "round" }, riverLayer);
    el("path", { d: riverD, fill: "none", stroke: "#b3cedb", "stroke-width": 7.4, "stroke-linejoin": "round", "stroke-linecap": "round" }, riverLayer);
    el("path", { d: riverD, fill: "none", stroke: "#f0f7fa", "stroke-width": 0.9, "stroke-dasharray": "6 12", opacity: 0.72 }, riverLayer);

    function drawBridgeOnEdge(c, r, vA, vB) {
      const a = hexVertex(c, r, vA), b = hexVertex(c, r, vB);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + 90;
      const bg = el("g", { transform: `translate(${mx.toFixed(1)}, ${my.toFixed(1)}) rotate(${deg.toFixed(1)})` }, riverLayer);
      el("rect", { x: -8.5, y: -5.5, width: 17, height: 11, rx: 1.5, fill: "#d8be92", stroke: "#3b2c1e", "stroke-width": 1.15 }, bg);
      el("line", { x1: -8.5, y1: -5.5, x2: 8.5, y2: -5.5, stroke: "#3b2c1e", "stroke-width": 1.6 }, bg);
      el("line", { x1: -8.5, y1: 5.5, x2: 8.5, y2: 5.5, stroke: "#3b2c1e", "stroke-width": 1.6 }, bg);
      for (let px = -5.5; px <= 5.5; px += 2.75) el("line", { x1: px, y1: -4.8, x2: px, y2: 4.8, stroke: "#5c4128", "stroke-width": 0.7 }, bg);
    }
    drawBridgeOnEdge(0, 4, 3, 2);
    drawBridgeOnEdge(3, 7, 0, 1);
    drawBridgeOnEdge(6, 6, 3, 2);

    return { hitPolys, trailLayer, clearedLayer, hoverLayer, playerLayer };
  }

  return {
    SPECIALS, VALID_HEXES, SOUTH_BANK, BRIDGES, ADJ, DIST, ORIGINS, GEAR_INFO, EVENTS, QUESTS,
    DIR_NAMES, wrapDir, stepInDir, traceStraightRay,
    bridgeIdBetween, getReachable, hexCenterByKey, renderInteractiveMap
  };
})();
