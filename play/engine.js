// Roads of the March — Interactive Browser Game Engine
(function () {
  const D = window.ROTM_DATA;

  const $ = (id) => document.getElementById(id);
  const rollD6 = () => Math.floor(Math.random() * 6) + 1;
  const rollD66 = () => rollD6() * 10 + rollD6();
  const ic = (id, col = "") => `<svg class="ico"${col ? ` style="color:${col};"` : ""}><use href="#${id}"/></svg>`;
  const dieSvg = (v) => `<svg class="die-lg"><use href="#d${v}"/></svg>`;

  let mapRefs = null;
  let S = null; // Game State

  function newState(originId, herbalistRow = 2) {
    const o = D.ORIGINS.find(x => x.id === originId);
    const grow = [
      [false, false, false, false, false, false],
      [false, false, false, false, false, false],
      [false, false, false, false, false, false]
    ];
    const startRow = o.growRow !== null ? o.growRow : herbalistRow;
    grow[startRow][0] = true;

    const sq1 = rollD66();
    let sq2 = rollD66();
    while (sq2 === sq1) sq2 = rollD66();

    return {
      origin: o,
      day: 1,         // 1..5
      slot: 0,        // 0=M, 1=N, 2=E
      turnNum: 1,     // 1..15
      phase: "pickStartQuest", // pickStartQuest | roll1 | assign | rollFate | resolve | event | freeMove | freeGrow | town | night | gameover
      startQuestOptions: [sq1, sq2],
      pos: o.start,
      prevPos: o.start,
      enteredFromOther: false,
      trails: [[o.start]], // list of polyline segments (breaks on collapse teleport)

      // Supplies (track gained & spent to render authentic dashed -> solid -> X circles!)
      gold: 1 + o.gold, goldSpent: 0,
      fresh: 1, freshSpent: 0,
      dried: o.dried, driedSpent: 0,
      hides: 0, hidesSpent: 0,
      herbs: o.herbs, herbsSpent: 0,
      relics: 0, relicsSpent: 0,
      tonics: 2 + o.tonics, tonicsSpent: 0,

      // Condition (max 4 active; >4 Sin -> +1 Wound; 4 Wounds -> Collapse)
      mud: 0, mudCleared: 0,
      wounds: 0, woundsCleared: 0,
      sin: 0, sinCleared: 0,

      grow,
      gear: new Set(),
      armorUsedDays: new Set(),
      dirNudgeUsedDays: new Set(),
      banned: new Set(),
      cleared: new Set(),

      // Progress counters
      hunts: 0,
      herbSites: 0,
      chests: 0,
      camps: 0,
      keepCleared: false,
      keepDiscount: false, // Event 62 makes Blackthorn 5+
      charterDone: false,
      deeds: new Set(),

      // Active d66 Town Quest
      quest: null, // { id, originTown, originKey, progress, meta }

      // Turn scratchpad (3d6 -> Direction, Distance, Grow)
      dice: [null, null, null],
      assign: [0, 1, 2],   // [dirIdx, distIdx, growIdx]
      dailyDirShift: 0,    // -1, 0, or +1 using once-per-Day free Wayfinding nudge
      moveDone: false,
      growDone: false,
      fateDie: null,
      resolveMethod: "primary", // primary vs alt (e.g., Combat vs Speech on Camp; Combat vs Craft on Keep)
      isSetupTown: false,
      townIntent: null, // "visit" | "steal"
      townState: null, // { settlement, isTown, isSetup, indulgencesCleared, questRolled, rolledQuestId }
      eventState: null, // { id, choice, checkRoll, resolved }
      freeMoveRemaining: 0,
      freeGrowRemaining: 0,
      freeGrowRowLock: null,
      nightStep: 0, // 0=eat, 1=dry/spoil, 2=sleep
      nightChoice: null,
      hoverKey: null,
      winner: false,
      log: [
        `Setup: Rolled two starting Town Quests — #${sq1} (${D.QUESTS[sq1].title}) and #${sq2} (${D.QUESTS[sq2].title}). Choose one to begin.`,
        `Arrived in ${o.town} as ${o.name} (${o.summary}).`
      ]
    };
  }

  // ====== DERIVED STATS ======
  function rowBonus(r) {
    let b = 0;
    if (S.grow[r][0] && S.grow[r][1] && S.grow[r][2]) b += 1;
    if (S.grow[r][3] && S.grow[r][4] && S.grow[r][5]) b += 1;
    if (S.grow[0][r] && S.grow[1][r] && S.grow[2][r]) b += 1;
    return b;
  }
  function hasCol(c) { return S.grow[0][c] && S.grow[1][c] && S.grow[2][c]; }
  function getCombat() { return rowBonus(0) + (S.gear.has("sword") ? 1 : 0); }
  function getSpeech() { return rowBonus(1) + (S.gear.has("tunic") && S.mud === 0 ? 1 : 0) - S.mud - S.sin; }
  function getCraft() { return rowBonus(2); }
  function getDirDie() { return S.dice[S.assign[0]]; }
  function getDistDie() { return S.dice[S.assign[1]]; }
  function getGrowDie() { return S.dice[S.assign[2]]; }
  function setDirDie(v) { S.dice[S.assign[0]] = v; }
  function setDistDie(v) { S.dice[S.assign[1]] = v; }
  function setGrowDie(v) { S.dice[S.assign[2]] = v; }
  function canUseDailyDir() { return !S.dirNudgeUsedDays.has(S.day); }
  function getEffectiveDir() {
    const base = getDirDie();
    return canUseDailyDir() ? D.wrapDir(base + S.dailyDirShift) : base;
  }
  function getMaxRayDist() {
    const v = getDistDie();
    if (v <= 3) return v;
    return S.gear.has("courser") ? v : (v - 3);
  }
  function getPlannedRay() {
    return D.traceStraightRay(S.pos, getEffectiveDir(), getMaxRayDist(), S.banned);
  }
  function anyValidMoveExists() {
    if (S.tonics > 0) return true;
    const perms = [[0, 1], [0, 2], [1, 0], [1, 2], [2, 0], [2, 1]];
    const shifts = canUseDailyDir() ? [-1, 0, 1] : [0];
    for (const [di, dsi] of perms) {
      const baseDir = S.dice[di];
      const distRaw = S.dice[dsi];
      const maxD = distRaw <= 3 ? distRaw : (S.gear.has("courser") ? distRaw : (distRaw - 3));
      for (const sh of shifts) {
        const effDir = D.wrapDir(baseDir + sh);
        const ray = D.traceStraightRay(S.pos, effDir, maxD, S.banned);
        if (Object.keys(ray.options).length > 0) return true;
      }
    }
    return false;
  }
  function getKeepReq() { return S.keepDiscount ? 5 : 6; }

  // ====== RESOURCE MUTATORS (Dashed -> Solid -> X accounting) ======
  function addLog(msg) {
    const slotNames = ["M", "N", "E"];
    S.log.unshift(`[D${S.day} ${slotNames[S.slot]}] ${msg}`);
    if (S.log.length > 60) S.log.pop();
  }
  function gain(res, n = 1) { if (n > 0) S[res] += n; }
  function spend(res, n = 1) {
    const amt = Math.min(S[res], n);
    S[res] -= amt;
    S[res + "Spent"] += amt;
    return amt;
  }
  function addMud(n = 1) {
    for (let i = 0; i < n; i++) {
      if (S.mud < 4) S.mud += 1;
    }
  }
  function clearMud(n = 1) {
    const amt = Math.min(S.mud, n);
    S.mud -= amt; S.mudCleared += amt;
  }
  function addSin(n = 1) {
    for (let i = 0; i < n; i++) {
      if (S.sin < 4) {
        S.sin += 1;
      } else {
        addLog("Sin overflow (>4)! Hunted by bailiffs: +1 Wound.");
        addWound(1, false);
      }
    }
  }
  function clearSin(n = 1) {
    const amt = Math.min(S.sin, n);
    S.sin -= amt; S.sinCleared += amt;
  }
  function addWound(n = 1, canArmor = true) {
    for (let i = 0; i < n; i++) {
      if (canArmor && S.gear.has("armor") && !S.armorUsedDays.has(S.day)) {
        S.armorUsedDays.add(S.day);
        addLog(`Armor blocked 1 Wound (Day ${S.day} charge used).`);
        continue;
      }
      S.wounds += 1;
      if (S.quest && S.quest.id === 63) {
        S.quest.meta.wounded = true;
      }
      if (S.wounds >= 4) {
        const safeKey = S.banned.has(S.origin.start) ? "1,4" : S.origin.start;
        const safeTown = S.banned.has(S.origin.start) ? "Abbeyvale (banned from " + S.origin.town + ")" : S.origin.town;
        if (S.gold >= 2) {
          spend("gold", 2);
          addLog(`Collapsed at 4 Wounds. Paid 2g to Brother Thomas, healed 2 Wounds, carried to ${safeTown}.`);
        } else {
          const lost = spend("gold", S.gold);
          addLog(`Collapsed at 4 Wounds. Lost ${lost}g & gained +1 Sin (Abbey debt), healed 2 Wounds, carried to ${safeTown}.`);
          if (S.sin < 4) S.sin += 1;
        }
        S.wounds -= 2; S.woundsCleared += 2;
        S.pos = safeKey;
        S.trails.push([S.pos]);
      }
    }
  }
  function healWound(n = 1) {
    const amt = Math.min(S.wounds, n);
    S.wounds -= amt; S.woundsCleared += amt;
  }

  // ====== DEEDS & QUEST TRACKING ======
  function updateDeeds() {
    if (S.keepCleared && S.camps >= 2 && !S.deeds.has("conqueror")) {
      S.deeds.add("conqueror"); addLog("★ Completed Deed: CONQUEROR!");
    }
    if (S.charterDone && !S.deeds.has("charter")) {
      S.deeds.add("charter"); addLog("★ Completed Deed: CHARTER!");
    }
    const fullRows = [0, 1, 2].filter(r => S.grow[r].every(Boolean)).length;
    const fullCols = [0, 1, 2, 3, 4, 5].filter(c => hasCol(c)).length;
    if ((fullRows >= 2 || fullCols >= 5) && !S.deeds.has("master")) {
      S.deeds.add("master"); addLog("★ Completed Deed: MASTER!");
    }
    if (S.gear.size === 4 && !S.deeds.has("armory")) {
      S.deeds.add("armory"); addLog("★ Completed Deed: ARMORY!");
    }
    if (S.hunts >= 2 && S.herbSites >= 2 && S.chests >= 2 && !S.deeds.has("wilds")) {
      S.deeds.add("wilds"); addLog("★ Completed Deed: WILDS!");
    }
  }

  function recordQuestEvent(evType, payload = {}) {
    if (!S.quest) return;
    const q = S.quest;
    const def = D.QUESTS[q.id];
    const m = q.meta;
    if (evType === "camp") {
      if (def.kind === "camp_any") q.progress += 1;
      else if (def.kind === "camp_hard" && payload.str >= 5) q.progress += 1;
      else if (def.kind === "camp_south" && D.SOUTH_BANK.has(payload.key)) q.progress += 1;
      else if (def.kind === "camp_speech" && payload.method === "speech") q.progress += 1;
      else if (def.kind === "chest_and_camp") { m.camp = true; if (m.chest) q.progress = 1; }
      else if (def.kind === "relic_abbey" && payload.gotRelic) m.gotRelic = true;
    } else if (evType === "keep" && def.kind === "keep") {
      q.progress = 1;
    } else if (evType === "hunt") {
      if (def.kind === "hunt_any") q.progress += 1;
      else if (def.kind === "hunt_trophy" && payload.trophy) q.progress = 1;
      else if (def.kind === "hunt_deliver_hide") m.hunted = true;
      else if (def.kind === "mud_and_hunt") { m.hunted = true; if (m.mud) q.progress = 1; }
      else if (def.kind === "trophy_briarfield" && payload.trophy) m.trophy = true;
      else if (def.kind === "herb_and_hunt") { m.hunted = true; if (m.herbed) q.progress = 1; }
    } else if (evType === "herb") {
      if (def.kind === "herb_any") q.progress += 1;
      else if (def.kind === "herb_deliver_abbey") m.herbed = true;
      else if (def.kind === "herb_trophy_brew" && payload.trophy) { m.trophy = true; if (m.brewed) q.progress = 1; }
      else if (def.kind === "mud_and_herb") { m.herbed = true; if (m.mud) q.progress = 1; }
      else if (def.kind === "herb_and_hunt") { m.herbed = true; if (m.hunted) q.progress = 1; }
    } else if (evType === "chest") {
      if (def.kind === "chest_any") q.progress += 1;
      else if (def.kind === "chest_clean" && payload.clean) q.progress = 1;
      else if (def.kind === "relic_abbey") m.gotRelic = true;
      else if (def.kind === "chest_other_bank" && (D.SOUTH_BANK.has(payload.key) !== D.SOUTH_BANK.has(q.originKey))) q.progress = 1;
      else if (def.kind === "chest_clean_town") m.opened = true;
      else if (def.kind === "chest_and_camp") { m.chest = true; if (m.camp) q.progress = 1; }
    } else if (evType === "mud") {
      if (def.kind === "mud_and_hunt") { m.mud = true; if (m.hunted) q.progress = 1; }
      else if (def.kind === "mud_and_herb") { m.mud = true; if (m.herbed) q.progress = 1; }
      else if (def.kind === "mud_2_bath") { m.muds = (m.muds || 0) + 1; }
    } else if (evType === "bath") {
      if (def.kind === "mud_2_bath" && (m.muds || 0) >= 2 && S.mud === 0) q.progress = 1;
    } else if (evType === "dry") {
      if (def.kind === "dry_deliver") m.dried = true;
    } else if (evType === "brew") {
      if (def.kind === "herb_trophy_brew") { m.brewed = true; if (m.trophy) q.progress = 1; }
    } else if (evType === "bridge") {
      if (def.kind === "bridges_2") {
        m.bridges = m.bridges || [];
        if (!m.bridges.includes(payload.bridgeId)) m.bridges.push(payload.bridgeId);
        q.progress = m.bridges.length;
      }
    } else if (evType === "road_event") {
      if (def.kind === "events_2") q.progress += 1;
    } else if (evType === "enter_settlement") {
      const sKind = payload.settlement;
      if (def.kind === "visit_briarfield" && sKind === "briarfield") q.progress = 1;
      if (def.kind === "visit_2_towns" && payload.isTown && sKind !== q.originTown) {
        m.towns = m.towns || [];
        if (!m.towns.includes(sKind)) m.towns.push(sKind);
        q.progress = m.towns.length;
      }
      if (def.kind === "courier_dried" && payload.isTown && S.dried >= 1) {
        m.towns = m.towns || [];
        if (!m.towns.includes(sKind)) m.towns.push(sKind);
        q.progress = m.towns.length;
      }
      if (def.kind === "escort_no_wound" && !m.wounded) {
        const tgt = q.originTown === "abbeyvale" ? "greystone" : "abbeyvale";
        if (sKind === tgt) q.progress = 1;
      }
      if (def.kind === "gear_2_town" && payload.isTown && sKind !== q.originTown && S.gear.size >= 2) {
        q.progress = 1;
      }
      if (def.kind === "chest_clean_town" && payload.isTown && m.opened && S.sin === 0) {
        q.progress = 1;
      }
    }
  }

  function canTurnInQuestAt(settlement, isTown, hagglePass) {
    if (!S.quest) return { ok: false, reason: "" };
    const q = S.quest, def = D.QUESTS[q.id], m = q.meta;
    // Briarfield special turn-in (#24)
    if (def.kind === "trophy_briarfield") {
      if (settlement === "briarfield" && m.trophy && S.hides >= 1) return { ok: true, note: "Delivers 1 Hide (keep normal 3g sale!)" };
      return { ok: false, reason: !m.trophy ? "Score a trophy Hunt (≤2) first" : (settlement !== "briarfield" ? "Bring 1 Hide to Briarfield" : "Need 1 Hide") };
    }
    if (!isTown) return { ok: false, reason: "Turn in at a Market Town" };

    if (def.kind === "hunt_deliver_hide") {
      return (m.hunted && S.hides >= 1) ? { ok: true, note: "Show 1 Hide (sell it too!)" } : { ok: false, reason: "Hunt & bring 1 Hide" };
    }
    if (def.kind === "dry_deliver") {
      return (m.dried && S.dried >= 1) ? { ok: true, cost: { dried: 1 }, note: "Spends 1 Dried Food" } : { ok: false, reason: "Dry 2 Fresh→1 Dried & bring 1 Dried" };
    }
    if (def.kind === "herb_deliver_abbey") {
      return (settlement === "abbeyvale" && m.herbed && S.herbs >= 2) ? { ok: true, cost: { herbs: 2 }, note: "Spends 2 Herbs at Abbeyvale" } : { ok: false, reason: "Clear Herb Glade & deliver 2 Herbs to Abbeyvale" };
    }
    if (def.kind === "deliver_tonic_go") {
      const validT = (settlement === "greystone" || settlement === "oakhaven") && settlement !== q.originTown;
      return (validT && S.tonics >= 1) ? { ok: true, cost: { tonics: 1 }, note: "Spends 1 Tonic" } : { ok: false, reason: "Deliver 1 Tonic to Greystone or Oakhaven (different Town)" };
    }
    if (def.kind === "relic_abbey") {
      return (settlement === "abbeyvale" && m.gotRelic) ? { ok: true, note: "Recovered Relic at Abbeyvale" } : { ok: false, reason: "Recover 1 Relic & visit Abbeyvale" };
    }
    if (def.kind === "town_far_speech") {
      const far = D.DIST[q.originKey][S.pos] >= 4;
      return (far && settlement !== q.originTown && hagglePass) ? { ok: true, note: "Passed 5+ Speech ≥4 hexes away" } : { ok: false, reason: "Reach a Town ≥4 hexes away & pass 5+ Speech" };
    }
    if (def.kind === "spotless_speech") {
      const dG = D.DIST[q.originKey]["4,1"], dA = D.DIST[q.originKey]["4,7"];
      const tgt = dG >= dA ? "greystone" : "aldenford";
      return (settlement === tgt && S.mud === 0 && S.sin === 0 && hagglePass) ? { ok: true, note: `Spotless 5+ Speech in ${tgt}` } : { ok: false, reason: `Visit ${tgt} with 0 Mud, 0 Sin & pass 5+ Speech` };
    }
    if (def.kind === "audit_speech") {
      return (settlement !== q.originTown && S.gold >= 5 && hagglePass) ? { ok: true, note: "5+ Speech with ≥5g" } : { ok: false, reason: "Other Town, ≥5g unspent & pass 5+ Speech" };
    }
    if (def.kind === "abbey_envoy") {
      const tgt = q.originTown === "abbeyvale" ? "oakhaven" : "abbeyvale";
      return (settlement === tgt && S.sin === 0 && hagglePass) ? { ok: true, note: `0 Sin & 5+ Speech in ${tgt}` } : { ok: false, reason: `Visit ${tgt} with 0 Sin & pass 5+ Speech` };
    }
    // Standard progress-based quests
    return q.progress >= def.req ? { ok: true, note: "Quest fulfilled!" } : { ok: false, reason: `Progress: ${q.progress} / ${def.req}` };
  }

  // ====== PHASE TRANSITIONS ======
  function pickStartingQuest(qid) {
    if (S.phase !== "pickStartQuest" || !S.startQuestOptions.includes(qid)) return;
    S.quest = {
      id: qid,
      originTown: S.origin.town.toLowerCase(),
      originKey: S.origin.start,
      progress: 0,
      meta: {}
    };
    addLog(`Setup: Chose starting Quest #${qid} — ${D.QUESTS[qid].title} (accepted in ${S.origin.town}).`);
    beginSettlementEncounter(true);
    renderAll();
  }

  function beginSettlementEncounter(isSetup) {
    S.isSetupTown = isSetup;
    S.townIntent = null;
    S.fateDie = null;
    S.phase = "townChoice";
  }

  function chooseTownIntent(intent) {
    if (S.phase !== "townChoice") return;
    const sp = D.SPECIALS[S.pos];
    if (!sp || (sp.type !== "town" && sp.type !== "stables")) return;
    if (intent === "steal" && (!sp.gear || S.gear.has(sp.gear))) return;

    S.townIntent = intent;
    S.fateDie = rollD6();
    const prefix = S.isSetupTown ? "Setup (" + sp.title + ")" : "Phase 2 (" + sp.title + ")";

    if (intent === "visit") {
      addLog(`${prefix}: Visiting normally — Fate die rolled [${S.fateDie}].`);
      if (!S.isSetupTown) {
        recordQuestEvent("enter_settlement", { settlement: sp.townKind, isTown: sp.type === "town" });
      }
      S.townState = {
        settlement: sp.townKind,
        isTown: sp.type === "town",
        isSetup: S.isSetupTown,
        indulgencesCleared: 0,
        questRolled: false,
        rolledQuestId: null
      };
      S.phase = "town";
    } else {
      const gName = D.GEAR_INFO[sp.gear].name;
      addLog(`${prefix}: Attempting to steal ${gName} — Fate die rolled [${S.fateDie}].`);
      S.phase = "stealResolve";
    }
    renderAll();
  }

  function confirmSteal() {
    if (S.phase !== "stealResolve") return;
    const sp = D.SPECIALS[S.pos];
    const g = sp.gear;
    const gName = D.GEAR_INFO[g].name;
    const pass = (S.fateDie + getCraft()) >= 5;

    if (pass) {
      S.gear.add(g);
      addSin(1);
      addLog(`✓ Stole ${gName} in ${sp.title} (+1 Sin).`);
    } else {
      S.banned.add(S.pos);
      addLog(`✕ Caught stealing ${gName} in ${sp.title}: still seized ${gName}, suffered +2 Sin, +1 Wound & PERMANENTLY BANNED from ${sp.title}.`);
      addSin(2);
      addWound(1, true);
      S.gear.add(g);
    }
    if (!S.isSetupTown && S.gear.size >= 2 && S.quest && D.QUESTS[S.quest.id].kind === "gear_2_town" && sp.type === "town" && sp.townKind !== S.quest.originTown) {
      S.quest.progress = 1;
    }
    finishSettlementEncounter();
  }

  function finishSettlementEncounter() {
    S.townState = null;
    S.townIntent = null;
    if (S.isSetupTown) {
      S.isSetupTown = false;
      updateDeeds();
      S.phase = "roll1";
      addLog("Setup complete — Day 1 Morning begins. Roll 3d6 (minimum move 1 hex).");
      renderAll();
    } else {
      endTurn();
    }
  }

  function startPhase1Roll() {
    S.dice = [rollD6(), rollD6(), rollD6()];
    S.assign = [0, 1, 2];
    S.dailyDirShift = 0;
    S.moveDone = false;
    S.growDone = false;
    S.fateDie = null;
    S.enteredFromOther = false;
    S.phase = "assign";
    addLog(`Rolled Phase 1 dice (3d6): [${S.dice[0]}], [${S.dice[1]}], and [${S.dice[2]}]. Assign Direction, Distance & Grow.`);
    renderAll();
  }

  function swapSlots(a, b) {
    if (S.phase !== "assign") return;
    if ((a === 0 || a === 1 || b === 0 || b === 1) && S.moveDone) return;
    if ((a === 2 || b === 2) && S.growDone) return;
    const tmp = S.assign[a];
    S.assign[a] = S.assign[b];
    S.assign[b] = tmp;
    renderAll();
  }

  function setDailyDirShift(shift) {
    if (S.phase !== "assign" || S.moveDone || !canUseDailyDir()) return;
    S.dailyDirShift = shift;
    renderAll();
  }

  function nudgeDie(which, delta) {
    if (S.tonics < 1) return;
    if (which === "dir" && S.phase === "assign" && !S.moveDone) {
      const v = D.wrapDir(getDirDie() + delta);
      spend("tonics", 1); setDirDie(v);
      addLog(`Spent 1 Tonic: Direction die → ${v} (${D.DIR_NAMES[v]}).`);
    } else if (which === "dist" && S.phase === "assign" && !S.moveDone) {
      const v = getDistDie() + delta;
      if (v < 1 || v > 6) return;
      spend("tonics", 1); setDistDie(v);
      addLog(`Spent 1 Tonic: Distance die → ${v} (up to ${getMaxRayDist()} hex).`);
    } else if (which === "grow" && S.phase === "assign" && !S.growDone) {
      const v = getGrowDie() + delta;
      if (v < 1 || v > 6) return;
      spend("tonics", 1); setGrowDie(v);
      addLog(`Spent 1 Tonic: Grow die → ${v}.`);
    } else if (which === "fate" && (S.phase === "resolve" || S.phase === "town" || S.phase === "stealResolve")) {
      const v = S.fateDie + delta;
      if (v < 1 || v > 6) return;
      spend("tonics", 1); S.fateDie = v;
      addLog(`Spent 1 Tonic: Fate die → ${v}.`);
    } else if (which === "eventCheck" && S.phase === "event" && S.eventState && S.eventState.checkRoll) {
      const v = S.eventState.checkRoll + delta;
      if (v < 1 || v > 6) return;
      spend("tonics", 1); S.eventState.checkRoll = v;
      addLog(`Spent 1 Tonic: Event check die → ${v}.`);
    }
    renderAll();
  }

  function clickGrowCircle(row, colIdx) {
    if (S.phase === "freeGrow") {
      if (S.freeGrowRowLock !== null && row !== S.freeGrowRowLock) return;
      if (S.grow[row][colIdx]) return;
      markGrowCell(row, colIdx);
      S.freeGrowRemaining -= 1;
      if (S.freeGrowRemaining <= 0) {
        S.freeGrowRowLock = null;
        finishTurnOrEvent();
      } else {
        renderAll();
      }
      return;
    }
    if (S.phase !== "assign" || S.growDone) return;
    if (colIdx !== getGrowDie() - 1) return;
    if (S.grow[row][colIdx]) return;
    markGrowCell(row, colIdx);
    S.growDone = true;
    checkPhase1Done();
    renderAll();
  }

  function claimFullGrowNumberTonic() {
    if (S.phase !== "assign" || S.growDone) return;
    const c = getGrowDie() - 1;
    if (!(S.grow[0][c] && S.grow[1][c] && S.grow[2][c])) return;
    gain("tonics", 1);
    S.growDone = true;
    addLog(`Column ${c + 1} already full → gained +1 Tonic.`);
    checkPhase1Done();
    renderAll();
  }

  function markGrowCell(row, colIdx) {
    const rowNames = ["Combat", "Speech", "Craft"];
    S.grow[row][colIdx] = true;
    addLog(`Marked ${rowNames[row]} ${colIdx + 1} in Grow.`);
    if (colIdx === 3 && hasCol(3)) {
      gain("tonics", 2);
      addLog("Completed Column 4 → +2 Tonics!");
    } else if (hasCol(colIdx)) {
      const perks = ["+1 Combat", "+1 Speech", "+1 Craft", "+2 Tonics", "+1g per Sale", "Buy −1g (2g+)"];
      addLog(`Completed Column ${colIdx + 1} → Permanent ${perks[colIdx]}!`);
    }
    updateDeeds();
  }

  function commitRayMove(destKey) {
    if (S.phase !== "assign" || S.moveDone) return;
    const ray = getPlannedRay();
    const opt = ray.options[destKey];
    if (!opt) return;
    const effDir = getEffectiveDir();
    if (canUseDailyDir() && S.dailyDirShift !== 0 && opt.steps > 0) {
      S.dirNudgeUsedDays.add(S.day);
      addLog(`Used Day ${S.day} free ±1 Direction nudge (→ Dir ${effDir} ${D.DIR_NAMES[effDir]}).`);
    }
    S.dailyDirShift = 0;
    executeMovePath(opt.path, false, opt.steps > 0 ? effDir : null, opt.forded);
    S.moveDone = true;
    checkPhase1Done();
    renderAll();
  }

  function forceBlockedStay() {
    if (S.phase !== "assign" || S.moveDone || anyValidMoveExists()) return;
    S.dailyDirShift = 0;
    S.prevPos = S.pos;
    S.enteredFromOther = false;
    S.moveDone = true;
    addLog(`All directions blocked by map edge / banned settlement with 0 shifts remaining — forced to hold position.`);
    checkPhase1Done();
    renderAll();
  }

  function onHexClick(key) {
    if (S.phase === "freeMove") {
      const reach = D.getReachable(S.pos, S.freeMoveRemaining, S.banned);
      if (!reach[key]) return;
      executeMovePath(reach[key].path, true);
      S.freeMoveRemaining = 0;
      finishTurnOrEvent();
      return;
    }
    if (S.phase !== "assign" || S.moveDone) return;
    const ray = getPlannedRay();
    if (!ray.options[key]) return;
    commitRayMove(key);
  }

  function stayPut() {
    if (S.phase === "freeMove") {
      S.freeMoveRemaining = 0;
      finishTurnOrEvent();
    }
  }

  function executeMovePath(path, isFree, dirUsed = null, forded = false) {
    S.prevPos = S.pos;
    S.enteredFromOther = path.length > 1;
    const seg = S.trails[S.trails.length - 1];
    let mudHit = 0;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      seg.push(b);
      const br = D.bridgeIdBetween(a, b);
      if (br) recordQuestEvent("bridge", { bridgeId: br });
      const crossesRiver = D.SOUTH_BANK.has(a) !== D.SOUTH_BANK.has(b);
      if (crossesRiver && !br) {
        mudHit += 1;
        addMud(1);
        recordQuestEvent("mud");
      }
      if (D.SPECIALS[b] && D.SPECIALS[b].type === "mud") {
        mudHit += 1;
        addMud(1);
        recordQuestEvent("mud");
      }
    }
    S.pos = path[path.length - 1];
    const mudTxt = mudHit ? ` (+${mudHit} Mud)` : "";
    const dirTxt = dirUsed ? ` Dir ${dirUsed} (${D.DIR_NAMES[dirUsed]})` : "";
    const fordTxt = forded ? " [forded River Tarn]" : "";
    if (path.length === 1) {
      addLog(`Stayed put at ${hexLabel(S.pos)} (0 Move).`);
    } else {
      addLog(`${isFree ? "Free move" : "Moved"}${dirTxt} ${path.length - 1} hex(es) → ${hexLabel(S.pos)}${mudTxt}${fordTxt}.`);
    }
    if (isFree) {
      const sp = D.SPECIALS[S.pos];
      if (sp && (sp.type === "town" || sp.type === "stables")) {
        recordQuestEvent("enter_settlement", { settlement: sp.townKind, isTown: sp.type === "town" });
      }
    }
  }

  function checkPhase1Done() {
    if (S.moveDone && S.growDone) {
      const sp = D.SPECIALS[S.pos];
      if (sp && (sp.type === "town" || sp.type === "stables") && !S.banned.has(S.pos)) {
        beginSettlementEncounter(false);
      } else {
        S.phase = "rollFate";
      }
    }
  }

  function rollFateDie() {
    S.fateDie = rollD6();
    S.resolveMethod = "primary";
    addLog(`Phase 2 — Fate die rolled: [${S.fateDie}].`);
    S.phase = "resolve";
    renderAll();
  }

  function resolveCurrentHex(forageChoice = null) {
    const sp = D.SPECIALS[S.pos];
    const alreadyCleared = S.cleared.has(S.pos);

    if (!sp || sp.type === "mud" || alreadyCleared) {
      if (S.fateDie >= 4) {
        const d66 = rollD66();
        S.eventState = { id: d66, choice: null, checkRoll: null };
        S.phase = "event";
        addLog(`Open/Cleared hex with Fate ${S.fateDie} → Road Event #${d66}: ${D.EVENTS[d66].title}.`);
        recordQuestEvent("road_event");
        renderAll();
        return;
      } else {
        if (forageChoice === "fresh") {
          gain("fresh", 1);
          addLog(`Roadside Forage (Fate ${S.fateDie}): +1 Fresh Food.`);
        } else {
          gain("herbs", 1);
          addLog(`Roadside Forage (Fate ${S.fateDie}): +1 Herb.`);
        }
        endTurn();
        return;
      }
    }

    const kind = sp.type;
    if (kind === "deer") {
      const pass = (S.fateDie - getCraft()) <= 2;
      S.cleared.add(S.pos); S.hunts += 1;
      if (pass) { gain("fresh", 2); gain("hides", 1); addLog("✓ Trophy Hunt! +2 Fresh Food & +1 Hide."); }
      else { gain("fresh", 1); addLog("✕ Modest Hunt: +1 Fresh Food."); }
      recordQuestEvent("hunt", { trophy: pass });
    } else if (kind === "herb") {
      const pass = (S.fateDie - getCraft()) <= 2;
      S.cleared.add(S.pos); S.herbSites += 1;
      if (pass) { gain("herbs", 3); addLog("✓ Rich Forage! +3 Herbs."); }
      else { gain("herbs", 1); addLog("✕ Sparse Forage: +1 Herb."); }
      recordQuestEvent("herb", { trophy: pass });
    } else if (kind === "chest") {
      const pass = (S.fateDie + getCraft()) >= 5;
      S.cleared.add(S.pos); S.chests += 1;
      if (pass) { gain("relics", 1); gain("gold", 2); addLog("✓ Clean Lockpick! +1 Relic & +2g."); }
      else { gain("relics", 1); addSin(1); addLog("✕ Forced Chest: +1 Relic & +1 Sin."); }
      recordQuestEvent("chest", { clean: pass });
    } else if (kind === "camp") {
      const useSpeech = S.resolveMethod === "alt";
      const stat = useSpeech ? getSpeech() : getCombat();
      const pass = (S.fateDie + stat) >= sp.str;
      if (pass) {
        S.cleared.add(S.pos); S.camps += 1;
        let gotRelic = false;
        if (sp.loot === "2g") gain("gold", 2);
        else if (sp.loot === "relic") { gain("relics", 1); gotRelic = true; }
        else { gain("relics", 1); gain("gold", 2); gotRelic = true; }
        addLog(`✓ Cleared ${sp.str}+ Bandit Camp (${useSpeech ? "Parley" : "Combat"})!`);
        recordQuestEvent("camp", { str: sp.str, key: S.pos, method: useSpeech ? "speech" : "combat", gotRelic });
      } else {
        addLog(`✕ Failed ${sp.str}+ Bandit Camp (${useSpeech ? "Parley" : "Combat"}): +1 Wound.`);
        addWound(1, true);
      }
    } else if (kind === "keep") {
      const useCraft = S.resolveMethod === "alt";
      const stat = useCraft ? getCraft() : getCombat();
      const req = getKeepReq();
      const pass = (S.fateDie + stat) >= req;
      if (pass) {
        S.cleared.add(S.pos); S.keepCleared = true;
        gain("gold", 3); gain("tonics", 1);
        addLog(`✓ Conquered Blackthorn Keep (${req}+ via ${useCraft ? "Sabotage" : "Assault"})! +3g & +1 Tonic spoils!`);
        recordQuestEvent("keep");
      } else {
        addLog(`✕ Repelled at Blackthorn Keep: +1 Wound.`);
        addWound(1, true);
      }
    }
    endTurn();
  }

  // ====== ROAD EVENT ENGINE ======
  function canAffordCost(cost) {
    if (!cost) return true;
    if (cost.gold && S.gold < cost.gold) return false;
    if (cost.herbs && S.herbs < cost.herbs) return false;
    if (cost.food && (S.fresh + S.dried) < cost.food) return false;
    return true;
  }
  function payCost(cost) {
    if (!cost) return;
    if (cost.gold) spend("gold", cost.gold);
    if (cost.herbs) spend("herbs", cost.herbs);
    if (cost.food) {
      for (let i = 0; i < cost.food; i++) {
        if (S.fresh > 0) spend("fresh", 1); else spend("dried", 1);
      }
    }
  }

  function pickEventChoice(letter) {
    const ev = D.EVENTS[S.eventState.id];
    const ch = ev[letter];
    if (!canAffordCost(ch.cost)) return;
    payCost(ch.cost);
    S.eventState.choice = letter;
    if (ch.check) {
      S.eventState.checkRoll = rollD6();
      addLog(`Event #${S.eventState.id} Choice ${letter}: rolled [${S.eventState.checkRoll}].`);
      renderAll();
    } else {
      applyEventFx(ch.fx);
    }
  }

  function resolveEventCheck() {
    const ev = D.EVENTS[S.eventState.id];
    const ch = ev[S.eventState.choice];
    const ck = ch.check;
    const mod = ck.stat === "combat" ? getCombat() : (ck.stat === "speech" ? getSpeech() : (ck.stat === "craft" ? getCraft() : 0));
    const pass = ck.dir === "ge" ? (S.eventState.checkRoll + mod >= ck.target) : (S.eventState.checkRoll - mod <= ck.target);
    addLog(`Event #${S.eventState.id} check: ${pass ? "✓ PASS" : "✕ FAIL"}.`);
    applyEventFx(pass ? ch.ok : ch.fail);
  }

  function applyEventFx(fx) {
    if (!fx) { finishTurnOrEvent(); return; }
    if (fx.gold) gain("gold", fx.gold);
    if (fx.loseGold) spend("gold", fx.loseGold);
    if (fx.fresh) gain("fresh", fx.fresh);
    if (fx.dried) gain("dried", fx.dried);
    if (fx.hides) gain("hides", fx.hides);
    if (fx.herbs) gain("herbs", fx.herbs);
    if (fx.relics) gain("relics", fx.relics);
    if (fx.tonics) gain("tonics", fx.tonics);
    if (fx.mud) { addMud(fx.mud); recordQuestEvent("mud"); }
    if (fx.clearMud) clearMud(fx.clearMud);
    if (fx.clearAllMud) clearMud(S.mud);
    if (fx.sin) addSin(fx.sin);
    if (fx.clearSin) clearSin(fx.clearSin);
    if (fx.wound) addWound(fx.wound, true);
    if (fx.heal) healWound(fx.heal);
    if (fx.keepDiscount) { S.keepDiscount = true; addLog("Blackthorn Keep is now 5+ for you!"); }
    if (fx.swordBonusTonic && S.gear.has("sword")) gain("tonics", 1);
    if (fx.sellAll) {
      const b = hasCol(4) ? 1 : 0;
      const earned = S.herbs * (1 + b) + S.hides * (3 + b) + S.relics * (5 + b);
      spend("herbs", S.herbs); spend("hides", S.hides); spend("relics", S.relics);
      gain("gold", earned);
      addLog(`Sold all goods to peddler for +${earned}g.`);
    }
    if (fx.pilgrimHelp) {
      if (S.sin > 0) { clearSin(1); addLog("Pilgrim blessed you: −1 Sin."); }
      else { gain("tonics", 2); addLog("Pilgrim gifted +2 Tonics."); }
    }
    if (fx.clementB) {
      if (S.sin > 0) { clearSin(1); addLog("Father Clement absolved 1 Sin."); }
      else { fx.growRow = 1; }
    }
    if (fx.patrolA) {
      if (S.sin > 0 && S.gold >= 2) { spend("gold", 2); clearSin(1); addLog("Paid 2g fine: −1 Sin."); }
      else if (S.sin === 0) { gain("gold", 2); addLog("Clean papers! Bailiff rewarded +2g."); }
    }

    // Interactive follow-ups: free grow or free move
    if (fx.growRow !== undefined) {
      const r = fx.growRow;
      if (S.grow[r].some(x => !x)) {
        S.freeGrowRemaining = 1; S.freeGrowRowLock = r; S.phase = "freeGrow";
        addLog(`Click any open circle in ${["Combat", "Speech", "Craft"][r]} to mark it!`);
        renderAll(); return;
      } else {
        gain("tonics", 1); addLog("Row full → gained +1 Tonic instead.");
      }
    }
    if (fx.freeGrow) {
      const anyOpen = S.grow.some(row => row.some(x => !x));
      if (anyOpen) {
        S.freeGrowRemaining = fx.freeGrow; S.freeGrowRowLock = null; S.phase = "freeGrow";
        addLog(`Click any ${fx.freeGrow} open circle(s) in your Grow Ledger!`);
        renderAll(); return;
      }
    }
    if (fx.freeMove) {
      S.freeMoveRemaining = fx.freeMove; S.phase = "freeMove";
      addLog(`Click any highlighted hex within ${fx.freeMove} hex(es) for free movement (no 2nd Fate).`);
      renderAll(); return;
    }
    finishTurnOrEvent();
  }

  function finishTurnOrEvent() {
    S.eventState = null;
    endTurn();
  }

  // ====== TOWN & STABLES ACTIONS ======
  function getHagglePass() { return (S.fateDie + getSpeech()) >= 5; }
  function getBuyDiscount() { return (getHagglePass() ? 1 : 0) + (hasCol(5) ? 1 : 0); }

  function townAction(act, arg) {
    if (S.phase !== "town") return;
    const ts = S.townState;
    const disc = getBuyDiscount();
    const saleBonus = hasCol(4) ? 1 : 0;

    if (act === "bath") {
      if (!ts.isTown || S.gold < 1) return;
      spend("gold", 1); clearMud(S.mud); healWound(1);
      addLog("Visited Bathhouse (1g): cleared all Mud & healed 1 Wound.");
      recordQuestEvent("bath");
    } else if (act === "sell") {
      if (arg === "herbs" && S.herbs > 0) { spend("herbs", 1); gain("gold", 1 + saleBonus); addLog(`Sold 1 Herb (+${1 + saleBonus}g).`); }
      if (arg === "hides" && S.hides > 0) { spend("hides", 1); gain("gold", 3 + saleBonus); addLog(`Sold 1 Hide (+${3 + saleBonus}g).`); }
      if (arg === "relics" && S.relics > 0) { spend("relics", 1); gain("gold", 5 + saleBonus); addLog(`Sold 1 Relic (+${5 + saleBonus}g).`); }
    } else if (act === "buyDried") {
      if (S.gold < 1) return;
      spend("gold", 1); gain("dried", 1); addLog("Bought 1 Dried Food (1g).");
    } else if (act === "buyTonic") {
      const cost = ts.settlement === "abbeyvale" ? 1 : Math.max(1, 2 - disc);
      if (S.gold < cost) return;
      spend("gold", cost); gain("tonics", 1); addLog(`Bought 1 Tonic (${cost}g).`);
    } else if (act === "indulgence") {
      if (ts.settlement !== "abbeyvale" || S.sin <= 0 || ts.indulgencesCleared >= 2) return;
      const cost = Math.max(1, 2 - disc);
      if (S.gold < cost) return;
      spend("gold", cost); clearSin(1); ts.indulgencesCleared += 1;
      addLog(`Purchased Indulgence (${cost}g): −1 Sin (${ts.indulgencesCleared}/2 this visit).`);
    } else if (act === "buyGear") {
      const g = D.SPECIALS[S.pos].gear;
      const cost = Math.max(1, 5 - disc);
      if (!g || S.gear.has(g) || S.gold < cost) return;
      spend("gold", cost); S.gear.add(g);
      addLog(`Purchased ${D.GEAR_INFO[g].name} (${cost}g).`);
      if (!ts.isSetup && S.gear.size >= 2 && S.quest && D.QUESTS[S.quest.id].kind === "gear_2_town" && ts.isTown && ts.settlement !== S.quest.originTown) {
        S.quest.progress = 1;
      }
    } else if (act === "rollQuest") {
      if (!ts.isTown || ts.isSetup || ts.questRolled) return;
      ts.questRolled = true;
      ts.rolledQuestId = rollD66();
      addLog(`Town Quest Board posted #${ts.rolledQuestId}: ${D.QUESTS[ts.rolledQuestId].title}.`);
    } else if (act === "acceptQuest") {
      if (!ts.rolledQuestId) return;
      S.quest = { id: ts.rolledQuestId, originTown: ts.settlement, originKey: S.pos, progress: 0, meta: {} };
      addLog(`Accepted Quest #${S.quest.id}: ${D.QUESTS[S.quest.id].title}.`);
      ts.rolledQuestId = null;
    } else if (act === "turnInQuest") {
      const chk = canTurnInQuestAt(ts.settlement, ts.isTown, getHagglePass());
      if (!chk.ok) return;
      if (chk.cost) {
        if (chk.cost.dried) spend("dried", chk.cost.dried);
        if (chk.cost.herbs) spend("herbs", chk.cost.herbs);
        if (chk.cost.tonics) spend("tonics", chk.cost.tonics);
      }
      const def = D.QUESTS[S.quest.id];
      gain("gold", def.g); gain("tonics", def.t);
      S.charterDone = true;
      addLog(`★ Turned in Quest #${S.quest.id} (${def.title})! +${def.g}g${def.t ? ` & +${def.t} Tonic` : ""}.`);
      S.quest = null;
    } else if (act === "done") {
      finishSettlementEncounter();
      return;
    }
    updateDeeds();
    renderAll();
  }

  // ====== ANYTIME CONVERSIONS ======
  function convertDry() {
    if (S.fresh < 2) return;
    spend("fresh", 2); gain("dried", 1);
    addLog("Dried 2 Fresh Food → +1 Dried Food.");
    recordQuestEvent("dry");
    renderAll();
  }
  function convertBrew() {
    if (S.herbs < 2) return;
    spend("herbs", 2); gain("tonics", 1);
    addLog("Brewed 2 Herbs → +1 Tonic.");
    recordQuestEvent("brew");
    renderAll();
  }

  // ====== END OF TURN & NIGHT UPKEEP ======
  function endTurn() {
    updateDeeds();
    // Immediate Victory Check (3+ Deeds with 0 active Sin)
    if (S.deeds.size >= 3 && S.sin === 0) {
      S.winner = true;
      S.phase = "gameover";
      addLog(`Victory on Day ${S.day} with ${S.deeds.size} Deeds!`);
      renderAll();
      return;
    }
    // Night Upkeep after Evening (slot === 2) on Days 1–4
    if (S.slot === 2 && S.day < 5) {
      S.phase = "night";
      S.nightStep = 0;
      renderAll();
      return;
    }
    advanceClock();
  }

  function nightEat(choice) {
    if (choice === "fresh" && S.fresh > 0) { spend("fresh", 1); addLog("Night: ate 1 Fresh Food."); }
    else if (choice === "dried" && S.dried > 0) { spend("dried", 1); addLog("Night: ate 1 Dried Food."); }
    else { addLog("Night: no Food! Starved (+1 Wound)."); addWound(1, false); }
    S.nightStep = 1;
    renderAll();
  }

  function nightSpoil() {
    if (S.fresh > 0) {
      const spoiled = spend("fresh", S.fresh);
      addLog(`Night spoilage: ${spoiled} remaining Fresh Food spoiled.`);
    }
    S.nightStep = 2;
    renderAll();
  }

  function nightSleep(useInn) {
    const sp = D.SPECIALS[S.pos];
    const inTown = sp && sp.type === "town" && !S.banned.has(S.pos);
    if (inTown && useInn && S.gold >= 1 && S.wounds > 0) {
      spend("gold", 1); healWound(1);
      addLog("Night at Town Inn (1g): healed 1 Wound.");
    } else if (inTown) {
      addLog("Night in Town: stayed clean (0 Mud).");
    } else {
      addMud(1);
      addLog("Camped outdoors: +1 Mud.");
    }
    advanceClock();
  }

  function advanceClock() {
    if (S.day === 5 && S.slot === 2) {
      S.phase = "gameover";
      S.winner = (S.deeds.size >= 3 && S.sin === 0);
      addLog("Day 5 Evening ended.");
      renderAll();
      return;
    }
    S.turnNum += 1;
    S.slot += 1;
    if (S.slot > 2) { S.slot = 0; S.day += 1; }
    S.phase = "roll1";
    renderAll();
  }

  function hexLabel(key) {
    const sp = D.SPECIALS[key];
    if (!sp) return "Open Meadow";
    if (sp.title) return sp.title;
    return { mud: "Mud Marsh", deer: "Hunting Woods", herb: "Herb Glade", chest: "Locked Chest", camp: `${sp.str}+ Bandit Camp` }[sp.type] || "Wilds";
  }

  // ====== RENDERING ======
  function renderPips(total, active, spent, marks = {}) {
    let html = "";
    for (let i = 1; i <= total; i++) {
      const isSpent = i <= spent;
      const isActive = i > spent && i <= (spent + active);
      const cls = isSpent ? "pip spent" : (isActive ? "pip gained" : "pip");
      const txt = isSpent ? "X" : (marks[i] || "");
      html += `<span class="${cls}">${txt}</span>`;
    }
    return html;
  }

  function renderMapOverlays() {
    const NS = "http://www.w3.org/2000/svg";
    function el(tag, attrs, parent) {
      const n = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v);
      parent.appendChild(n);
      return n;
    }

    // 1. Trails
    mapRefs.trailLayer.innerHTML = "";
    for (const seg of S.trails) {
      if (seg.length < 2) continue;
      const pts = seg.map(k => { const p = D.hexCenterByKey(k); return `${p.x.toFixed(1)},${p.y.toFixed(1)}`; }).join(" ");
      el("polyline", { points: pts, fill: "none", stroke: "#2b2118", "stroke-width": 3.2, "stroke-linecap": "round", "stroke-linejoin": "round", opacity: 0.72 }, mapRefs.trailLayer);
    }

    // 2. Cleared X marks & BANNED settlement stamps
    mapRefs.clearedLayer.innerHTML = "";
    for (const k of S.cleared) {
      const { x, y } = D.hexCenterByKey(k);
      el("path", { d: `M${x - 13},${y - 13} L${x + 13},${y + 13} M${x + 13},${y - 13} L${x - 13},${y + 13}`, stroke: "#8b231a", "stroke-width": 2.8, "stroke-linecap": "round", opacity: 0.78 }, mapRefs.clearedLayer);
    }
    for (const k of S.banned) {
      const { x, y } = D.hexCenterByKey(k);
      el("path", { d: `M${x - 20},${y - 18} L${x + 20},${y + 18} M${x + 20},${y - 18} L${x - 20},${y + 18}`, stroke: "#8b231a", "stroke-width": 3.2, "stroke-linecap": "round", opacity: 0.85 }, mapRefs.clearedLayer);
      el("rect", { x: x - 24, y: y - 22, width: 48, height: 12, rx: 3, fill: "#8b231a", stroke: "#fffdf8", "stroke-width": 1.1 }, mapRefs.clearedLayer);
      const bt = el("text", { x, y: y - 13.3, "text-anchor": "middle", "font-family": "Avenir Next, sans-serif", "font-weight": "800", "font-size": 7.6, fill: "#ffffff", "letter-spacing": "0.5" }, mapRefs.clearedLayer);
      bt.textContent = "BANNED";
    }

    // 3. Reachable highlight + straight-line ray preview
    let reach = null;
    let ray = null;
    if (S.phase === "assign" && !S.moveDone) ray = getPlannedRay();
    else if (S.phase === "freeMove") reach = D.getReachable(S.pos, S.freeMoveRemaining, S.banned);

    for (const [k, poly] of Object.entries(mapRefs.hitPolys)) {
      poly.classList.remove("reachable", "current", "hovered");
      if (k === S.pos) poly.classList.add("current");
      if (ray && ray.options[k]) poly.classList.add("reachable");
      if (reach && reach[k]) poly.classList.add("reachable");
      if (S.hoverKey === k && ((ray && ray.options[k]) || (reach && reach[k]))) poly.classList.add("hovered");
    }

    mapRefs.hoverLayer.innerHTML = "";
    if (ray) {
      const activePath = (S.hoverKey && ray.options[S.hoverKey] && ray.options[S.hoverKey].path.length > 1)
        ? ray.options[S.hoverKey].path
        : ray.fullPath;
      if (ray.fullPath.length > 1) {
        const fPts = ray.fullPath.map(k => { const p = D.hexCenterByKey(k); return `${p.x.toFixed(1)},${p.y.toFixed(1)}`; }).join(" ");
        el("polyline", { points: fPts, fill: "none", stroke: "#245432", "stroke-width": 2.6, "stroke-dasharray": "6 5", "stroke-linecap": "round", opacity: 0.45 }, mapRefs.hoverLayer);
      }
      if (activePath.length > 1) {
        const pts = activePath.map(k => { const p = D.hexCenterByKey(k); return `${p.x.toFixed(1)},${p.y.toFixed(1)}`; }).join(" ");
        el("polyline", { points: pts, fill: "none", stroke: "#245432", "stroke-width": 4.2, "stroke-dasharray": "7 4", "stroke-linecap": "round" }, mapRefs.hoverLayer);
      }
    } else if (reach && S.hoverKey && reach[S.hoverKey] && reach[S.hoverKey].path.length > 1) {
      const pts = reach[S.hoverKey].path.map(k => { const p = D.hexCenterByKey(k); return `${p.x.toFixed(1)},${p.y.toFixed(1)}`; }).join(" ");
      el("polyline", { points: pts, fill: "none", stroke: "#245432", "stroke-width": 3.5, "stroke-dasharray": "6 4", "stroke-linecap": "round" }, mapRefs.hoverLayer);
    }

    // 4. Player Pawn Token
    mapRefs.playerLayer.innerHTML = "";
    const pc = D.hexCenterByKey(S.pos);
    el("circle", { cx: pc.x, cy: pc.y - 2, r: 10, fill: "#8b231a", stroke: "#fffdf8", "stroke-width": 2.4 }, mapRefs.playerLayer);
    el("circle", { cx: pc.x, cy: pc.y - 2, r: 4, fill: "#faf2dc" }, mapRefs.playerLayer);
  }

  function renderControls() {
    const box = $("action-stage");
    const slotNames = ["Morning", "Noon", "Evening"];
    const hdr = `<div class="stage-top"><span><b>Day ${S.day} · ${slotNames[S.slot]}</b> (Turn ${S.turnNum}/15)</span><span>At: <b>${hexLabel(S.pos)}</b></span></div>`;

    if (S.phase === "pickStartQuest") {
      box.innerHTML = `${hdr}
        <div class="stage-body">
          <p class="hint"><b>Setup — Choose 1 of 2 Starting Quests</b> (accepted in <b>${S.origin.town}</b>; inspect the map below before choosing):</p>
          <div class="sq-grid">
            ${S.startQuestOptions.map(qid => {
              const q = D.QUESTS[qid];
              return `<div class="sq-card">
                <div>
                  <div class="sq-top"><span>${ic("i-scroll", "#1f4568")} #${qid} ${q.title}</span><span class="sq-rew">+${q.g}g${q.t ? ` · +${q.t} Tonic` : ""}</span></div>
                  <div class="sq-desc" style="margin-top:4px;">${q.desc}</div>
                </div>
                <button class="btn primary sm" data-pick-sq="${qid}">Choose Quest #${qid}</button>
              </div>`;
            }).join("")}
          </div>
        </div>`;
      box.querySelectorAll("[data-pick-sq]").forEach(btn => {
        btn.onclick = () => pickStartingQuest(Number(btn.dataset.pickSq));
      });
    } else if (S.phase === "roll1") {
      box.innerHTML = `${hdr}
        <div class="stage-body center">
          <p class="hint">Phase 1: Roll <b>3d6</b> to assign your <b>Direction (1–6)</b>, <b>Distance (1–3)</b>, and <b>Grow</b> dice before discovering what Fate brings.</p>
          <button class="btn primary lg" id="btn-roll1">Roll Phase 1 Dice (3d6)</button>
        </div>`;
      $("btn-roll1").onclick = startPhase1Roll;
    } else if (S.phase === "assign") {
      const dirRaw = getDirDie(), effDir = getEffectiveDir();
      const distRaw = getDistDie(), maxD = getMaxRayDist();
      const gr = getGrowDie();
      const colFull = S.grow[0][gr - 1] && S.grow[1][gr - 1] && S.grow[2][gr - 1];
      const ray = !S.moveDone ? getPlannedRay() : null;
      const rayStops = ray ? Object.entries(ray.options).sort((a, b) => a[1].steps - b[1].steps) : [];
      box.innerHTML = `${hdr}
        <div class="stage-body">
          <div class="dice-assign">
            <div class="die-card ${S.moveDone ? "done" : "active-dir"}">
              <div class="dc-lbl">1 · DIRECTION ${S.moveDone ? "✓" : `(${effDir}: ${D.DIR_NAMES[effDir]})`}</div>
              <div class="dc-row">
                <button class="btn-mini" id="dir-m" ${S.moveDone || S.tonics < 1 ? "disabled" : ""} title="Tonic −1 Dir (wraps 1↔6)">−1${ic("i-flask", "#8b231a")}</button>
                ${dieSvg(dirRaw)}
                <button class="btn-mini" id="dir-p" ${S.moveDone || S.tonics < 1 ? "disabled" : ""} title="Tonic +1 Dir (wraps 1↔6)">+1${ic("i-flask", "#8b231a")}</button>
              </div>
              ${!S.moveDone && canUseDailyDir() ? `
                <div class="pill-toggle">
                  <span style="font-size:9px;font-weight:800;color:var(--forest);">Free D${S.day}:</span>
                  <button class="btn-mini ${S.dailyDirShift === -1 ? "active" : ""}" id="ddir-m">−1</button>
                  <button class="btn-mini ${S.dailyDirShift === 0 ? "active" : ""}" id="ddir-0">0</button>
                  <button class="btn-mini ${S.dailyDirShift === 1 ? "active" : ""}" id="ddir-p">+1</button>
                </div>` : `<span class="done-txt" style="color:var(--ink-soft);">${S.moveDone ? "Locked" : `Day ${S.day} free ±1 Dir used`}</span>`}
            </div>

            <div class="swap-col">
              <button class="btn swap" id="sw-01" ${S.moveDone ? "disabled" : ""} title="Swap Direction & Distance">⇄</button>
              <button class="btn swap" id="sw-02" ${S.moveDone || S.growDone ? "disabled" : ""} title="Swap Direction & Grow" style="font-size:9px;padding:3px 6px;">D⇄G</button>
            </div>

            <div class="die-card ${S.moveDone ? "done" : "active-mv"}">
              <div class="dc-lbl">1 · DISTANCE ${S.moveDone ? "✓" : `(1 to ${maxD} hex)`}</div>
              <div class="dc-row">
                <button class="btn-mini" id="dst-m" ${S.moveDone || S.tonics < 1 || distRaw <= 1 ? "disabled" : ""}>−1${ic("i-flask", "#8b231a")}</button>
                ${dieSvg(distRaw)}
                <button class="btn-mini" id="dst-p" ${S.moveDone || S.tonics < 1 || distRaw >= 6 ? "disabled" : ""}>+1${ic("i-flask", "#8b231a")}</button>
              </div>
              <span class="done-txt" style="color:var(--ink-soft);">${S.moveDone ? "Moved" : (distRaw >= 4 ? (S.gear.has("courser") ? `Courser: 1 to ${distRaw}` : `${distRaw} − 3 = ${distRaw - 3 === 1 ? "1 hex" : `1 to ${distRaw - 3}`}`) : (distRaw === 1 ? "1 hex (min 1)" : `1 to ${distRaw} hex`))}</span>
            </div>

            <div class="swap-col">
              <button class="btn swap" id="sw-12" ${S.moveDone || S.growDone ? "disabled" : ""} title="Swap Distance & Grow">⇄</button>
            </div>

            <div class="die-card ${S.growDone ? "done" : "active-gr"}">
              <div class="dc-lbl">1 · GROW ${S.growDone ? "✓" : `(Click #${gr})`}</div>
              <div class="dc-row">
                <button class="btn-mini" id="gr-m" ${S.growDone || S.tonics < 1 || gr <= 1 ? "disabled" : ""}>−1${ic("i-flask", "#8b231a")}</button>
                ${dieSvg(gr)}
                <button class="btn-mini" id="gr-p" ${S.growDone || S.tonics < 1 || gr >= 6 ? "disabled" : ""}>+1${ic("i-flask", "#8b231a")}</button>
              </div>
              ${!S.growDone && colFull ? `<button class="btn sm accent" id="btn-full-t">Col #${gr} Full → +1 Tonic</button>` : `<span class="done-txt">${S.growDone ? "Marked" : "Pick row on right →"}</span>`}
            </div>
          </div>
          ${!S.moveDone ? (rayStops.length > 0 ? `
            <div class="move-confirm-bar">
              <span style="font-weight:700;color:var(--forest);">Move along Dir ${effDir} (${D.DIR_NAMES[effDir]}) — min 1 hex:</span>
              <div class="btn-wrap">
                ${rayStops.map(([k, o]) => {
                  const tag = `${o.steps}: ${hexLabel(k)}${o.forded ? " · Ford" : ""}${o.mud ? ` (+${o.mud} Mud)` : ""}`;
                  return `<button class="btn sm primary" data-ray-dest="${k}">${tag}</button>`;
                }).join("")}
              </div>
            </div>` : `
            <div class="move-confirm-bar" style="border-color:var(--crimson);background:var(--crimson-bg);">
              <span style="font-weight:700;color:var(--crimson);">Dir ${effDir} (${D.DIR_NAMES[effDir]}) has no valid landing hex (min 1 hex; cannot stop off-map or on a Banned settlement) — swap dice or shift Direction.</span>
              ${!anyValidMoveExists() ? `<button class="btn sm danger" id="btn-force-stay">All Directions Blocked — Hold Position</button>` : ""}
            </div>`) : `<div class="hint">Move locked. ${!S.growDone ? `Click a glowing <b>${gr}</b> circle in your Grow Ledger →` : ""}</div>`}
        </div>`;
      $("dir-m").onclick = () => nudgeDie("dir", -1);
      $("dir-p").onclick = () => nudgeDie("dir", 1);
      $("dst-m").onclick = () => nudgeDie("dist", -1);
      $("dst-p").onclick = () => nudgeDie("dist", 1);
      $("gr-m").onclick = () => nudgeDie("grow", -1);
      $("gr-p").onclick = () => nudgeDie("grow", 1);
      $("sw-01").onclick = () => swapSlots(0, 1);
      $("sw-12").onclick = () => swapSlots(1, 2);
      $("sw-02").onclick = () => swapSlots(0, 2);
      if ($("ddir-m")) $("ddir-m").onclick = () => setDailyDirShift(-1);
      if ($("ddir-0")) $("ddir-0").onclick = () => setDailyDirShift(0);
      if ($("ddir-p")) $("ddir-p").onclick = () => setDailyDirShift(1);
      box.querySelectorAll("[data-ray-dest]").forEach(btn => {
        btn.onclick = () => commitRayMove(btn.dataset.rayDest);
      });
      if ($("btn-force-stay")) $("btn-force-stay").onclick = forceBlockedStay;
      if ($("btn-full-t")) $("btn-full-t").onclick = claimFullGrowNumberTonic;
    } else if (S.phase === "townChoice") {
      const sp = D.SPECIALS[S.pos];
      const gId = sp.gear;
      const gObj = gId ? D.GEAR_INFO[gId] : null;
      const canSteal = Boolean(gObj && !S.gear.has(gId));
      const choiceHdr = S.isSetupTown
        ? `<div class="stage-top"><span><b>Setup · Starting Town Encounter</b></span><span>At: <b>${sp.title}</b></span></div>`
        : hdr;
      box.innerHTML = `${choiceHdr}
        <div class="stage-body">
          <p class="hint"><b>${S.isSetupTown ? `Encountering Starting Town (${sp.title})` : `Arrived at ${sp.title}`}</b> — Choose your approach <b>before</b> rolling the Fate die:</p>
          <div class="sq-grid">
            <div class="sq-card">
              <div>
                <div class="sq-top"><span>${ic("i-crown", "#1f4568")} Visit Normally</span><span class="sq-rew">Fate + Speech ≥ 5 → −1g</span></div>
                <div class="sq-desc" style="margin-top:4px;">Roll the Fate die to Haggle (Speech ${getSpeech() >= 0 ? "+" : ""}${getSpeech()}), buy or sell goods${sp.type === "town" ? `, visit the Bathhouse${sp.townKind === "abbeyvale" ? " / Abbey" : ""}${!S.isSetupTown ? ", and check the Town Quest Board" : " (Starting Quest already chosen)"}` : ""}.</div>
              </div>
              <button class="btn primary sm" id="tc-visit">Visit Normally &amp; Roll Fate (${ic("i-fate", "#fff")})</button>
            </div>
            <div class="sq-card" style="border-color:${canSteal ? "var(--crimson)" : "var(--border-light)"};background:${canSteal ? "var(--crimson-bg)" : "#f5f1e8"};">
              <div>
                <div class="sq-top" style="color:var(--crimson);"><span>${ic("i-sin", "#8b231a")} Attempt to Steal ${gObj ? gObj.name : "Gear"}</span><span class="sq-rew" style="color:var(--crimson);">Fate + Craft ≥ 5</span></div>
                <div class="sq-desc" style="margin-top:4px;">
                  ${canSteal
                    ? `Exclusive encounter (no trading, bathhouse, or quests). Your Craft is <b>+${getCraft()}</b>.<br><b>✓ Pass (5+):</b> Gain <b>${gObj.name}</b> + <b>1 Sin</b>.<br><b>✕ Fail (≤4):</b> Still gain <b>${gObj.name}</b>, suffer <b>+2 Sin &amp; +1 Wound</b>, and get <b>permanently Banned</b> from ${sp.title}.`
                    : (gObj ? `You already own <b>${gObj.name}</b>.` : `<b>${sp.title}</b> sells no signature Gear to steal.`)}
                </div>
              </div>
              <button class="btn danger sm" id="tc-steal" ${!canSteal ? "disabled" : ""}>Attempt to Steal &amp; Roll Fate (${ic("i-fate", "#fff")})</button>
            </div>
          </div>
        </div>`;
      $("tc-visit").onclick = () => chooseTownIntent("visit");
      if ($("tc-steal")) $("tc-steal").onclick = () => chooseTownIntent("steal");
    } else if (S.phase === "stealResolve") {
      const sp = D.SPECIALS[S.pos];
      const gObj = D.GEAR_INFO[sp.gear];
      const total = S.fateDie + getCraft();
      const ok = total >= 5;
      const stHdr = S.isSetupTown
        ? `<div class="stage-top"><span><b>Setup · Stealing in ${sp.title}</b></span><span>Target: <b>${gObj.name}</b></span></div>`
        : hdr;
      box.innerHTML = `${stHdr}
        <div class="stage-body">
          <div class="fate-row">
            <div class="dc-row">
              <button class="btn-mini" id="ft-m" ${S.tonics < 1 || S.fateDie <= 1 ? "disabled" : ""}>−1${ic("i-flask", "#8b231a")}</button>
              <div class="fate-die-wrap">${dieSvg(S.fateDie)}<span>FATE</span></div>
              <button class="btn-mini" id="ft-p" ${S.tonics < 1 || S.fateDie >= 6 ? "disabled" : ""}>+1${ic("i-flask", "#8b231a")}</button>
            </div>
            <div class="fate-info">
              <div class="preview">
                Steal <b>${gObj.name}</b>: Fate(${S.fateDie}) + Craft(${getCraft()}) = <b>${total}</b> (need ≥ 5) →
                ${ok
                  ? `<span class="badge-pass">✓ CLEAN HEIST</span> Gain <b>${gObj.name}</b> + <b>1 Sin</b>`
                  : `<span class="badge-fail">✕ CAUGHT</span> Still gain <b>${gObj.name}</b>, suffer <b>+2 Sin, +1 Wound &amp; BANNED from ${sp.title}</b>`}
              </div>
            </div>
            <button class="btn ${ok ? "primary" : "danger"}" id="btn-st-go">Confirm Steal</button>
          </div>
        </div>`;
      $("ft-m").onclick = () => nudgeDie("fate", -1);
      $("ft-p").onclick = () => nudgeDie("fate", 1);
      $("btn-st-go").onclick = confirmSteal;
    } else if (S.phase === "rollFate") {
      box.innerHTML = `${hdr}
        <div class="stage-body center">
          <p class="hint">Phase 2: Position and Grow locked. Re-roll 1 die as the shared <b>Fate Die</b> to resolve <b>${hexLabel(S.pos)}</b>.</p>
          <button class="btn fate lg" id="btn-rollf">Roll Fate Die (${ic("i-fate", "#fff")})</button>
        </div>`;
      $("btn-rollf").onclick = rollFateDie;
    } else if (S.phase === "resolve") {
      const sp = D.SPECIALS[S.pos];
      const already = S.cleared.has(S.pos);
      const isOpen = !sp || sp.type === "mud" || already;
      const isForage = isOpen && S.fateDie <= 3;
      let preview = "", methodToggle = "";
      if (isOpen) {
        preview = S.fateDie >= 4
          ? `<span class="badge-pass">d66</span> Fate ${S.fateDie} (4–6) on open/cleared hex triggers a <b>Frontier Road Event</b>!`
          : `<span class="badge-pass">Forage</span> Fate ${S.fateDie} (1–3): Choose <b>+1 Herb</b> or <b>+1 Fresh Food</b> (or spend Tonics to reach 4+ for d66).`;
      } else if (sp.type === "deer") {
        const val = S.fateDie - getCraft(), ok = val <= 2;
        preview = `Fate(${S.fateDie}) − Craft(${getCraft()}) = <b>${val}</b> (need ≤ 2) → ${ok ? '<span class="badge-pass">✓</span> <b>2 Fresh + 1 Hide</b>' : '<span class="badge-fail">✕</span> <b>1 Fresh Food</b>'}`;
      } else if (sp.type === "herb") {
        const val = S.fateDie - getCraft(), ok = val <= 2;
        preview = `Fate(${S.fateDie}) − Craft(${getCraft()}) = <b>${val}</b> (need ≤ 2) → ${ok ? '<span class="badge-pass">✓</span> <b>3 Herbs</b>' : '<span class="badge-fail">✕</span> <b>1 Herb</b>'}`;
      } else if (sp.type === "chest") {
        const val = S.fateDie + getCraft(), ok = val >= 5;
        preview = `Fate(${S.fateDie}) + Craft(${getCraft()}) = <b>${val}</b> (need ≥ 5) → ${ok ? '<span class="badge-pass">✓</span> <b>1 Relic + 2g</b>' : '<span class="badge-fail">✕</span> <b>1 Relic + 1 Sin</b>'}`;
      } else if (sp.type === "camp") {
        const useS = S.resolveMethod === "alt";
        const stat = useS ? getSpeech() : getCombat(), val = S.fateDie + stat, ok = val >= sp.str;
        methodToggle = `<div class="toggle-row">
          <button class="btn sm ${!useS ? "primary" : ""}" id="m-pri">Fight (Combat ${getCombat() >= 0 ? "+" : ""}${getCombat()})</button>
          <button class="btn sm ${useS ? "primary" : ""}" id="m-alt">Parley (Speech ${getSpeech() >= 0 ? "+" : ""}${getSpeech()})</button>
        </div>`;
        preview = `Fate(${S.fateDie}) + ${useS ? "Speech" : "Combat"}(${stat}) = <b>${val}</b> (need ≥ ${sp.str}) → ${ok ? `<span class="badge-pass">✓</span> <b>Clear + Loot</b>` : `<span class="badge-fail">✕</span> <b>+1 Wound</b>`}`;
      } else if (sp.type === "keep") {
        const useC = S.resolveMethod === "alt";
        const stat = useC ? getCraft() : getCombat(), req = getKeepReq(), val = S.fateDie + stat, ok = val >= req;
        methodToggle = `<div class="toggle-row">
          <button class="btn sm ${!useC ? "primary" : ""}" id="m-pri">Assault (Combat +${getCombat()})</button>
          <button class="btn sm ${useC ? "primary" : ""}" id="m-alt">Sabotage (Craft +${getCraft()})</button>
        </div>`;
        preview = `Fate(${S.fateDie}) + ${useC ? "Craft" : "Combat"}(${stat}) = <b>${val}</b> (need ≥ ${req}) → ${ok ? `<span class="badge-pass">✓</span> <b>Clear Keep + 3g + 1 Tonic</b>` : `<span class="badge-fail">✕</span> <b>+1 Wound</b>`}`;
      }

      box.innerHTML = `${hdr}
        <div class="stage-body">
          <div class="fate-row">
            <div class="dc-row">
              <button class="btn-mini" id="ft-m" ${S.tonics < 1 || S.fateDie <= 1 ? "disabled" : ""}>−1${ic("i-flask", "#8b231a")}</button>
              <div class="fate-die-wrap">${dieSvg(S.fateDie)}<span>FATE</span></div>
              <button class="btn-mini" id="ft-p" ${S.tonics < 1 || S.fateDie >= 6 ? "disabled" : ""}>+1${ic("i-flask", "#8b231a")}</button>
            </div>
            <div class="fate-info">${methodToggle}<div class="preview">${preview}</div></div>
            ${isForage ? `
              <div class="btn-wrap">
                <button class="btn primary sm" id="btn-for-h">+1 Herb ${ic("i-leaf", "#fff")}</button>
                <button class="btn accent sm" id="btn-for-f">+1 Fresh ${ic("i-food", "#fff")}</button>
              </div>` : `<button class="btn primary" id="btn-res">Resolve</button>`}
          </div>
        </div>`;
      $("ft-m").onclick = () => nudgeDie("fate", -1);
      $("ft-p").onclick = () => nudgeDie("fate", 1);
      if ($("btn-res")) $("btn-res").onclick = () => resolveCurrentHex();
      if ($("btn-for-h")) $("btn-for-h").onclick = () => resolveCurrentHex("herb");
      if ($("btn-for-f")) $("btn-for-f").onclick = () => resolveCurrentHex("fresh");
      if ($("m-pri")) $("m-pri").onclick = () => { S.resolveMethod = "primary"; renderAll(); };
      if ($("m-alt")) $("m-alt").onclick = () => { S.resolveMethod = "alt"; renderAll(); };
    } else if (S.phase === "town") {
      const ts = S.townState;
      const hag = getHagglePass(), disc = getBuyDiscount(), sb = hasCol(4) ? 1 : 0;
      const gearId = D.SPECIALS[S.pos].gear;
      const gearObj = gearId ? D.GEAR_INFO[gearId] : null;
      const gearCost = Math.max(1, 5 - disc);
      const tonicCost = ts.settlement === "abbeyvale" ? 1 : Math.max(1, 2 - disc);
      const indCost = Math.max(1, 2 - disc);
      const turnIn = canTurnInQuestAt(ts.settlement, ts.isTown, hag);
      const townHdr = ts.isSetup
        ? `<div class="stage-top"><span><b>Setup · Visiting ${D.SPECIALS[S.pos].title}</b></span><span>Before Day 1 Morning</span></div>`
        : hdr;

      box.innerHTML = `${townHdr}
        <div class="stage-body town-box">
          <div class="town-top">
            <div class="dc-row">
              <button class="btn-mini" id="ft-m" ${S.tonics < 1 || S.fateDie <= 1 ? "disabled" : ""}>−1${ic("i-flask", "#8b231a")}</button>
              <div class="fate-die-wrap sm">${dieSvg(S.fateDie)}<span>FATE</span></div>
              <button class="btn-mini" id="ft-p" ${S.tonics < 1 || S.fateDie >= 6 ? "disabled" : ""}>+1${ic("i-flask", "#8b231a")}</button>
            </div>
            <div class="hag-pill ${hag || hasCol(5) ? "ok" : ""}">
              Haggle (${S.fateDie} + Speech ${getSpeech()} = ${S.fateDie + getSpeech()}): ${hag ? "<b>✓ −1g</b>" : "<b>✕ Full Price</b>"}${hasCol(5) ? " · <b>Col 6: −1g</b>" : ""}
            </div>
            <button class="btn primary" id="t-done">${ts.isSetup ? "Start Day 1 →" : "Finish Visit →"}</button>
          </div>
          <div class="town-grid">
            <div class="t-grp">
              <div class="t-hd">Sell &amp; Supplies</div>
              <div class="btn-wrap">
                <button class="btn sm" id="s-herb" ${S.herbs < 1 ? "disabled" : ""}>Sell Herb (+${1 + sb}g)</button>
                <button class="btn sm" id="s-hide" ${S.hides < 1 ? "disabled" : ""}>Sell Hide (+${3 + sb}g)</button>
                <button class="btn sm" id="s-rel" ${S.relics < 1 ? "disabled" : ""}>Sell Relic (+${5 + sb}g)</button>
                <button class="btn sm" id="b-dry" ${S.gold < 1 ? "disabled" : ""}>Buy Dried (1g)</button>
                <button class="btn sm" id="b-ton" ${S.gold < tonicCost ? "disabled" : ""}>Buy Tonic (${tonicCost}g)</button>
                ${ts.isTown ? `<button class="btn sm" id="t-bath" ${S.gold < 1 || (S.mud === 0 && S.wounds === 0) ? "disabled" : ""}>Bathhouse (1g: −Mud &amp; −1♥)</button>` : ""}
                ${ts.settlement === "abbeyvale" ? `<button class="btn sm" id="t-ind" ${S.gold < indCost || S.sin === 0 || ts.indulgencesCleared >= 2 ? "disabled" : ""}>Indulgence (${indCost}g: −1 Sin · ${ts.indulgencesCleared}/2)</button>` : ""}
              </div>
            </div>
            <div class="t-grp">
              <div class="t-hd">Signature Gear &amp; Quests</div>
              <div class="btn-wrap">
                ${gearObj && !S.gear.has(gearId) ? `
                  <button class="btn sm accent" id="b-gear" ${S.gold < gearCost ? "disabled" : ""}>Buy ${gearObj.name} (${gearCost}g)</button>
                ` : (gearObj ? `<span class="done-txt">✓ Own ${gearObj.name}</span>` : "")}
                ${S.quest && turnIn.ok ? `<button class="btn sm primary" id="q-turn">★ Turn In Quest #${S.quest.id}</button>` : ""}
                ${ts.isTown && !ts.isSetup && !ts.questRolled ? `<button class="btn sm" id="q-roll">Roll Town Quest (d66)</button>` : ""}
                ${ts.isTown && ts.isSetup ? `<span class="hint-sm">(Starting Quest already chosen — no extra Quest roll at Setup)</span>` : ""}
              </div>
              ${ts.rolledQuestId ? `<div class="q-offer"><b>#${ts.rolledQuestId} ${D.QUESTS[ts.rolledQuestId].title}</b> (+${D.QUESTS[ts.rolledQuestId].g}g${D.QUESTS[ts.rolledQuestId].t ? ` +${D.QUESTS[ts.rolledQuestId].t} Tonic` : ""}): ${D.QUESTS[ts.rolledQuestId].desc} <button class="btn sm primary" id="q-acc">${S.quest ? "Replace Active Quest" : "Accept Quest"}</button></div>` : ""}
            </div>
          </div>
        </div>`;
      $("ft-m").onclick = () => nudgeDie("fate", -1);
      $("ft-p").onclick = () => nudgeDie("fate", 1);
      $("t-done").onclick = () => townAction("done");
      $("s-herb").onclick = () => townAction("sell", "herbs");
      $("s-hide").onclick = () => townAction("sell", "hides");
      $("s-rel").onclick = () => townAction("sell", "relics");
      $("b-dry").onclick = () => townAction("buyDried");
      $("b-ton").onclick = () => townAction("buyTonic");
      if ($("t-bath")) $("t-bath").onclick = () => townAction("bath");
      if ($("t-ind")) $("t-ind").onclick = () => townAction("indulgence");
      if ($("b-gear")) $("b-gear").onclick = () => townAction("buyGear");
      if ($("q-roll")) $("q-roll").onclick = () => townAction("rollQuest");
      if ($("q-acc")) $("q-acc").onclick = () => townAction("acceptQuest");
      if ($("q-turn")) $("q-turn").onclick = () => townAction("turnInQuest");
    } else if (S.phase === "event") {
      const ev = D.EVENTS[S.eventState.id];
      const es = S.eventState;
      let inner = "";
      if (!es.choice) {
        inner = `<div class="ev-choices">
          <button class="btn ev-btn" id="ev-a" ${!canAffordCost(ev.A.cost) ? "disabled" : ""}><b>A:</b> ${ev.A.label}</button>
          <button class="btn ev-btn" id="ev-b" ${!canAffordCost(ev.B.cost) ? "disabled" : ""}><b>B:</b> ${ev.B.label}</button>
        </div>`;
      } else {
        const ch = ev[es.choice], ck = ch.check;
        const mod = ck.stat === "combat" ? getCombat() : (ck.stat === "speech" ? getSpeech() : (ck.stat === "craft" ? getCraft() : 0));
        const val = ck.dir === "ge" ? es.checkRoll + mod : es.checkRoll - mod;
        const ok = ck.dir === "ge" ? val >= ck.target : val <= ck.target;
        inner = `<div class="fate-row">
          <div class="dc-row">
            <button class="btn-mini" id="ec-m" ${S.tonics < 1 || es.checkRoll <= 1 ? "disabled" : ""}>−1${ic("i-flask", "#8b231a")}</button>
            ${dieSvg(es.checkRoll)}
            <button class="btn-mini" id="ec-p" ${S.tonics < 1 || es.checkRoll >= 6 ? "disabled" : ""}>+1${ic("i-flask", "#8b231a")}</button>
          </div>
          <div class="preview">Check: <b>${val}</b> (${ck.dir === "ge" ? "≥" : "≤"} ${ck.target}) → ${ok ? '<span class="badge-pass">✓ PASS</span>' : '<span class="badge-fail">✕ FAIL</span>'}</div>
          <button class="btn primary" id="ec-go">Confirm</button>
        </div>`;
      }
      box.innerHTML = `${hdr}<div class="stage-body"><div class="ev-title-bar">Road Event #${es.id} — ${ev.title}</div>${inner}</div>`;
      if ($("ev-a")) $("ev-a").onclick = () => pickEventChoice("A");
      if ($("ev-b")) $("ev-b").onclick = () => pickEventChoice("B");
      if ($("ec-m")) $("ec-m").onclick = () => nudgeDie("eventCheck", -1);
      if ($("ec-p")) $("ec-p").onclick = () => nudgeDie("eventCheck", 1);
      if ($("ec-go")) $("ec-go").onclick = resolveEventCheck;
    } else if (S.phase === "freeGrow") {
      const lockTxt = S.freeGrowRowLock !== null ? `in ${["Combat", "Speech", "Craft"][S.freeGrowRowLock]}` : "in any row";
      box.innerHTML = `${hdr}<div class="stage-body center"><p class="hint"><b>Bonus Grow!</b> Click <b>${S.freeGrowRemaining}</b> glowing open circle(s) ${lockTxt} in your Grow Ledger on the right →</p></div>`;
    } else if (S.phase === "freeMove") {
      box.innerHTML = `${hdr}<div class="stage-body center"><p class="hint"><b>Free Movement!</b> Click any highlighted hex within <b>${S.freeMoveRemaining}</b> hex(es) (no 2nd Fate roll).</p><button class="btn sm" id="fm-stay">Stay Here</button></div>`;
      $("fm-stay").onclick = stayPut;
    } else if (S.phase === "night") {
      let nHtml = "";
      if (S.nightStep === 0) {
        nHtml = `<p class="hint"><b>Night Upkeep (End of Day ${S.day}) — Step 1: Eat 1 Food</b></p>
          <div class="btn-wrap center">
            <button class="btn primary" id="n-f" ${S.fresh < 1 ? "disabled" : ""}>Eat 1 Fresh Food (${S.fresh})</button>
            <button class="btn" id="n-d" ${S.dried < 1 ? "disabled" : ""}>Eat 1 Dried Food (${S.dried})</button>
            ${S.fresh === 0 && S.dried === 0 ? `<button class="btn danger" id="n-s">No Food — Suffer +1 Wound</button>` : ""}
          </div>`;
      } else if (S.nightStep === 1) {
        nHtml = `<p class="hint"><b>Step 2: Dry &amp; Spoilage</b> — You have <b>${S.fresh} Fresh Food</b> remaining. Dry 2 Fresh → 1 Dried before the rest spoils.</p>
          <div class="btn-wrap center">
            <button class="btn" id="n-dry" ${S.fresh < 2 ? "disabled" : ""}>Dry 2 Fresh → 1 Dried</button>
            <button class="btn primary" id="n-sp">Continue (Spoil Remaining Fresh)</button>
          </div>`;
      } else {
        const sp = D.SPECIALS[S.pos], inTown = sp && sp.type === "town";
        nHtml = `<p class="hint"><b>Step 3: Sleep</b> — ${inTown ? `Ending Day ${S.day} inside <b>${sp.title}</b> (0 Mud).` : `Camping outdoors (+1 Mud).`}</p>
          <div class="btn-wrap center">
            ${inTown && S.wounds > 0 && S.gold >= 1 ? `<button class="btn primary" id="n-inn">Pay 1g at Inn (Heal 1 Wound)</button>` : ""}
            <button class="btn ${inTown && S.wounds > 0 && S.gold >= 1 ? "" : "primary"}" id="n-sl">${inTown ? "Sleep in Town (Free)" : "Camp Outdoors (+1 Mud)"}</button>
          </div>`;
      }
      box.innerHTML = `${hdr}<div class="stage-body center">${nHtml}</div>`;
      if ($("n-f")) $("n-f").onclick = () => nightEat("fresh");
      if ($("n-d")) $("n-d").onclick = () => nightEat("dried");
      if ($("n-s")) $("n-s").onclick = () => nightEat("starve");
      if ($("n-dry")) $("n-dry").onclick = convertDry;
      if ($("n-sp")) $("n-sp").onclick = nightSpoil;
      if ($("n-inn")) $("n-inn").onclick = () => nightSleep(true);
      if ($("n-sl")) $("n-sl").onclick = () => nightSleep(false);
    } else if (S.phase === "gameover") {
      let rank = "Frontier Exile";
      if (S.winner) {
        if (S.day <= 3) rank = "Champion of the March";
        else if (S.day === 4) rank = "Sworn Warden";
        else rank = "Reeve's Runner";
      }
      box.innerHTML = `${hdr}
        <div class="stage-body center">
          <div class="win-banner">${S.winner ? `★ VICTORY — ${rank} ★` : `Journey Ended — ${rank}`}</div>
          <p class="hint">Completed <b>${S.deeds.size} / 5 Deeds</b> · Day ${S.day} · <b>${S.gold}g</b> + <b>${S.tonics} Tonics</b> · ${S.sin} Sin · ${S.wounds} Wounds</p>
          <button class="btn primary" id="btn-again">Play Again</button>
        </div>`;
      $("btn-again").onclick = showOriginModal;
    }
  }

  function renderSheet() {
    // Days tracker
    let dHtml = "";
    for (let d = 1; d <= 5; d++) {
      let mne = "";
      ["M", "N", "E"].forEach((lbl, idx) => {
        const done = (d < S.day) || (d === S.day && idx < S.slot) || (S.phase === "gameover" && d === S.day && idx === S.slot);
        const cur = (d === S.day && idx === S.slot && S.phase !== "gameover");
        mne += `<span class="mne ${done ? "done" : ""} ${cur ? "cur" : ""}">${lbl}</span>`;
      });
      dHtml += `<div class="day-pill ${d === 5 ? "d5" : ""}"><div class="day-name">D${d}</div><div class="mne-row">${mne}</div></div>`;
    }
    $("days-track").innerHTML = dHtml;

    // Live Stats Pill Bar
    $("stat-bar").innerHTML = `
      <span class="st-pill" style="color:#8b231a;">${ic("i-swords")} Combat <b>+${getCombat()}</b></span>
      <span class="st-pill" style="color:#1f4568;">${ic("i-crown")} Speech <b>${getSpeech() >= 0 ? "+" : ""}${getSpeech()}</b></span>
      <span class="st-pill" style="color:#245432;">${ic("i-craft")} Craft <b>+${getCraft()}</b></span>
      <span class="st-pill" style="color:${canUseDailyDir() ? "#245432" : "#766451"};">±1 Dir D${S.day}: <b>${canUseDailyDir() ? "Ready" : "Used"}</b></span>
      ${S.gear.has("courser") ? `<span class="st-pill" style="color:#875e0f;">${ic("i-horse")} Courser <b>Up to 6</b></span>` : ""}
      ${hasCol(5) ? `<span class="st-pill" style="color:#1f4568;">${ic("i-coin")} Buy <b>−1g</b></span>` : ""}
    `;

    // Pouch Supplies
    $("val-gold").textContent = S.gold;
    $("pips-gold").innerHTML = renderPips(32, S.gold, S.goldSpent, { 5: 5, 10: 10, 15: 15, 20: 20, 25: 25, 30: 30 });
    $("pips-fresh").innerHTML = renderPips(8, S.fresh, S.freshSpent);
    $("pips-dried").innerHTML = renderPips(5, S.dried, S.driedSpent);
    $("pips-hides").innerHTML = renderPips(5, S.hides, S.hidesSpent);
    $("pips-herbs").innerHTML = renderPips(12, S.herbs, S.herbsSpent, { 5: 5, 10: 10 });
    $("pips-relics").innerHTML = renderPips(8, S.relics, S.relicsSpent);
    $("pips-tonics").innerHTML = renderPips(14, S.tonics, S.tonicsSpent, { 5: 5, 10: 10, 14: 14 });
    $("btn-dry").disabled = S.fresh < 2 || S.phase === "gameover";
    $("btn-brew").disabled = S.herbs < 2 || S.phase === "gameover";

    // Condition
    $("pips-mud").innerHTML = renderPips(10, S.mud, S.mudCleared, { 5: 5, 10: 10 });
    $("pips-wounds").innerHTML = renderPips(8, S.wounds, S.woundsCleared, { 4: 4, 8: 8 });
    $("pips-sin").innerHTML = renderPips(8, S.sin, S.sinCleared, { 4: 4, 8: 8 });

    // Interactive Grow Ledger
    const gEl = $("grow-grid");
    const rowMeta = [
      { name: "COMBAT", icon: "i-swords", col: "#8b231a" },
      { name: "SPEECH", icon: "i-crown", col: "#1f4568" },
      { name: "CRAFT", icon: "i-craft", col: "#245432" }
    ];
    let gHtml = "";
    rowMeta.forEach((rm, r) => {
      gHtml += `<div class="d-row-lbl" style="color:${rm.col};">${ic(rm.icon)} ${rm.name}</div>`;
      for (let c = 0; c < 6; c++) {
        if (c === 3) gHtml += `<div class="d-split"></div>`;
        const filled = S.grow[r][c];
        const clickable = (!filled && S.phase === "assign" && !S.growDone && c === getGrowDie() - 1)
          || (!filled && S.phase === "freeGrow" && (S.freeGrowRowLock === null || S.freeGrowRowLock === r));
        gHtml += `<button class="d-box ${filled ? "filled" : ""} ${clickable ? "clickable" : ""}" data-r="${r}" data-c="${c}">${c + 1}</button>`;
      }
      gHtml += `<div class="d-row-rew">+${rowBonus(r)}</div>`;
    });
    const colIcons = [
      `<span style="color:#8b231a;">+1${ic("i-swords")}</span>`,
      `<span style="color:#1f4568;">+1${ic("i-crown")}</span>`,
      `<span style="color:#245432;">+1${ic("i-craft")}</span>`,
      `<span style="color:#8b231a;">+2${ic("i-flask")}</span>`,
      `<span style="color:#875e0f;" title="Sell +1g">+1g</span>`,
      `<span style="color:#1f4568;" title="Buy −1g (2g+)">−1g</span>`
    ];
    gHtml += `<div class="d-col-hdr">↓ Col</div>`;
    for (let c = 0; c < 6; c++) {
      if (c === 3) gHtml += `<div></div>`;
      gHtml += `<div class="d-col-rew ${hasCol(c) ? "unlocked" : ""}">${colIcons[c]}</div>`;
    }
    gHtml += `<div class="d-col-hdr">Bonus</div>`;
    gEl.innerHTML = gHtml;
    gEl.querySelectorAll(".d-box.clickable").forEach(btn => {
      btn.onclick = () => clickGrowCircle(Number(btn.dataset.r), Number(btn.dataset.c));
    });

    // Armory Gear
    $("armory-list").innerHTML = Object.values(D.GEAR_INFO).map(g => {
      const owned = S.gear.has(g.id);
      const isBan = S.banned.has(g.townKey);
      let extra = "";
      if (g.id === "armor") {
        extra = `<span class="pip-row">${[1,2,3,4,5].map(d => `<span class="pip micro ${S.armorUsedDays.has(d) ? "spent" : (owned ? "gained" : "")}">${S.armorUsedDays.has(d) ? "X" : d}</span>`).join("")}</span>`;
      }
      return `<div class="gear-row ${owned ? "owned" : ""}">
        <span class="gear-left"><span class="chk-circle ${owned ? "done" : ""}">${owned ? "✓" : ""}</span>${ic(g.icon, g.color)} <b>${g.name}</b> <span class="gear-town">(${g.town}${isBan ? " · <b style='color:var(--crimson);'>BANNED</b>" : ""})</span></span>
        ${extra}
        <span class="gear-eff">${g.effect}</span>
      </div>`;
    }).join("");

    // Deeds
    const deedList = [
      { id: "conqueror", name: "Conqueror", req: `Keep ${S.keepCleared ? "●" : "○"} + Camps ${Math.min(2, S.camps)}/2` },
      { id: "charter", name: "Charter", req: S.charterDone ? "1 Quest Turned In ✓" : (S.quest ? `Active: #${S.quest.id} ${D.QUESTS[S.quest.id].title}` : "Accept & turn in 1 Quest") },
      { id: "master", name: "Master", req: `${[0,1,2].filter(r=>S.grow[r].every(Boolean)).length}/2 Rows or ${[0,1,2,3,4,5].filter(c=>hasCol(c)).length}/5 Cols` },
      { id: "armory", name: "Armory", req: `${S.gear.size}/4 Gear Owned` },
      { id: "wilds", name: "Wilds", req: `Hunts ${Math.min(2,S.hunts)}/2 · Herbs ${Math.min(2,S.herbSites)}/2 · Chests ${Math.min(2,S.chests)}/2` }
    ];
    $("deeds-list").innerHTML = deedList.map(d => {
      const done = S.deeds.has(d.id);
      return `<div class="deed-row ${done ? "done" : ""}">
        <span class="deed-left"><span class="deed-star ${done ? "done" : ""}">★</span><b>${d.name}</b></span>
        <span class="deed-req">${d.req}</span>
      </div>`;
    }).join("");

    // Active Quest Card
    if (S.quest) {
      const def = D.QUESTS[S.quest.id];
      $("active-quest-card").innerHTML = `<div class="aq-hd">Active Quest #${S.quest.id} — ${def.title} (+${def.g}g${def.t ? ` · +${def.t} Tonic` : ""})</div><div class="aq-desc">${def.desc}</div>`;
      $("active-quest-card").style.display = "block";
    } else {
      $("active-quest-card").style.display = "none";
    }

    // Chronicle Log
    $("log-list").innerHTML = S.log.map(line => `<div class="log-line">${line}</div>`).join("");
  }

  function renderAll() {
    renderMapOverlays();
    renderControls();
    renderSheet();
  }

  // ====== ORIGIN PICKER MODAL ======
  function showOriginModal() {
    const modal = $("origin-modal");
    modal.style.display = "flex";
    $("origin-cards").innerHTML = D.ORIGINS.map(o => `
      <div class="orig-card" data-id="${o.id}">
        <div class="oc-top"><b>${o.name}</b><span>${o.town}</span></div>
        <div class="oc-sum">${o.summary}</div>
        <div class="oc-fl">${o.flavor}</div>
        ${o.id === "herbalist" ? `
          <div class="herb-pick">
            <span>Starting Circle 1:</span>
            <button class="btn sm primary" data-hrow="2">Craft 1</button>
            <button class="btn sm" data-hrow="1">Speech 1</button>
            <button class="btn sm" data-hrow="0">Combat 1</button>
          </div>` : `<button class="btn primary sm" style="margin-top:8px;width:100%;">Start in ${o.town}</button>`}
      </div>`).join("");

    $("origin-cards").querySelectorAll(".orig-card").forEach(card => {
      const oid = card.dataset.id;
      if (oid === "herbalist") {
        card.querySelectorAll("[data-hrow]").forEach(btn => {
          btn.onclick = (e) => { e.stopPropagation(); startGame("herbalist", Number(btn.dataset.hrow)); };
        });
      } else {
        card.onclick = () => startGame(oid, 0);
      }
    });
  }

  function startGame(originId, hRow) {
    $("origin-modal").style.display = "none";
    S = newState(originId, hRow);
    renderAll();
  }

  // ====== BOOT ======
  window.addEventListener("DOMContentLoaded", () => {
    mapRefs = D.renderInteractiveMap($("march-map"), onHexClick, (k) => {
      if (S) { S.hoverKey = k; renderMapOverlays(); }
    });
    $("btn-dry").onclick = convertDry;
    $("btn-brew").onclick = convertBrew;
    $("btn-new").onclick = showOriginModal;
    showOriginModal();
  });
})();
