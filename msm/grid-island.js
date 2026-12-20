// Fixed square footprints from the MSM Wiki monster pages, grouped by side length.
const gridMonsterSizes = new Map();
for (const [size, ids] of Object.entries({
  1: [8, 11, 13, 17, 60, 71, 74, 86, 102, 103, 104, 105, 106, 107, 108, 149, 154, 199, 216, 222, 226, 232, 239, 272, 273, 284, 330, 332, 348, 351, 354, 362, 367, 385, 439, 451, 457, 476, 535, 580, 584, 591, 612, 617],
  2: [1, 2, 3, 4, 5, 6, 7, 9, 10, 12, 14, 16, 19, 21, 22, 24, 25, 26, 28, 30, 32, 33, 34, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 58, 59, 61, 62, 63, 64, 65, 68, 69, 70, 73, 75, 76, 78, 79, 81, 83, 85, 87, 88, 89, 90, 92, 93, 95, 97, 98, 99, 100, 101, 109, 111, 113, 115, 116, 117, 118, 119, 121, 122, 123, 124, 126, 127, 128, 129, 130, 131, 132, 133, 134, 135, 137, 140, 141, 142, 143, 144, 145, 146, 147, 148, 150, 152, 153, 155, 157, 158, 159, 160, 161, 162, 163, 164, 165, 167, 168, 169, 171, 172, 173, 174, 175, 176, 177, 178, 179, 180, 182, 185, 186, 187, 188, 189, 191, 192, 194, 195, 196, 197, 198, 200, 201, 202, 203, 204, 205, 206, 207, 209, 210, 212, 213, 214, 215, 217, 218, 221, 223, 224, 225, 228, 229, 230, 231, 233, 234, 235, 236, 238, 241, 242, 243, 244, 245, 247, 248, 249, 250, 252, 253, 254, 255, 256, 258, 259, 260, 261, 263, 264, 266, 267, 268, 269, 270, 271, 274, 276, 277, 279, 281, 283, 285, 288, 289, 290, 291, 292, 293, 296, 297, 298, 299, 300, 301, 302, 303, 305, 306, 307, 309, 312, 313, 316, 317, 318, 319, 322, 323, 324, 325, 326, 327, 331, 334, 335, 336, 337, 339, 340, 342, 343, 344, 346, 349, 352, 355, 356, 358, 359, 360, 361, 363, 370, 372, 373, 374, 375, 376, 377, 378, 379, 381, 382, 383, 384, 386, 387, 388, 390, 391, 392, 395, 397, 398, 399, 402, 403, 404, 405, 406, 407, 409, 410, 411, 412, 415, 416, 417, 418, 419, 420, 421, 424, 425, 426, 427, 428, 429, 430, 431, 432, 433, 434, 435, 437, 441, 442, 443, 444, 449, 450, 454, 455, 456, 458, 459, 460, 461, 463, 466, 468, 469, 470, 471, 472, 473, 477, 478, 479, 482, 483, 484, 485, 487, 488, 491, 492, 494, 496, 498, 499, 500, 502, 503, 505, 506, 510, 511, 512, 513, 514, 515, 516, 517, 519, 520, 521, 522, 523, 524, 526, 527, 528, 529, 530, 532, 534, 536, 537, 538, 540, 541, 542, 543, 546, 547, 548, 549, 550, 557, 558, 561, 563, 566, 567, 570, 571, 572, 576, 577, 578, 581, 582, 583, 585, 586, 587, 588, 590, 592, 593, 594, 595, 598, 601, 602, 603, 604, 605, 606, 610, 611, 613, 616, 618, 621],
  3: [15, 18, 20, 23, 27, 29, 31, 57, 66, 67, 72, 77, 80, 82, 84, 94, 96, 110, 112, 114, 120, 125, 136, 138, 139, 151, 156, 166, 170, 181, 183, 184, 190, 193, 208, 211, 219, 220, 227, 237, 240, 246, 251, 257, 262, 265, 275, 278, 280, 287, 294, 304, 308, 314, 315, 320, 321, 328, 329, 333, 338, 341, 345, 347, 350, 353, 357, 364, 365, 366, 368, 369, 380, 389, 393, 394, 396, 400, 401, 408, 413, 414, 422, 423, 436, 438, 440, 445, 446, 447, 448, 462, 467, 474, 475, 480, 481, 486, 490, 493, 495, 497, 504, 507, 508, 509, 518, 525, 531, 533, 539, 544, 545, 551, 552, 553, 554, 555, 556, 560, 562, 564, 565, 568, 569, 573, 574, 575, 579, 589, 596, 597, 599, 600, 607, 614, 615, 619, 620],
  4: [35, 91, 282, 286, 295, 310, 311, 371, 452, 453, 464, 465, 489, 501, 559, 608, 609],
})) for (const id of ids) gridMonsterSizes.set(id, Number(size));

// Base bed costs by monster ID. Castle and monster tables from the MSM Wiki.
const monsterBeds = new Map();
for (const [beds, ids] of Object.entries({
  0: [92, 93, 94, 95, 96, 98, 100, 102, 103, 104, 105, 106, 107, 108, 109, 112, 114, 117, 120, 122, 125, 129, 133, 136, 138, 139, 141, 142, 143, 144, 145, 146, 147, 156, 158, 167, 171, 175, 330, 343, 344, 345, 346, 347, 348, 352, 354, 356, 360, 362, 363, 365, 366, 367, 373, 374, 380, 386, 389, 390, 393, 398, 400, 402, 409, 410, 414, 415, 423, 424, 428, 429, 437, 442, 480, 491, 492, 493, 494, 495, 505, 508, 519, 536, 544, 545, 552, 562, 574, 575, 584, 585, 588, 589, 591, 592, 605, 612, 613, 615, 617, 618, 619],
  1: [1, 2, 3, 8, 16, 30, 32, 34, 38, 85, 86, 87, 88, 89, 90, 91, 111, 119, 123, 131, 132, 134, 140, 148, 150, 152, 154, 155, 169, 174, 179, 194, 201, 212, 215, 217, 232, 248, 258, 260, 261, 270, 284, 285, 289, 292, 298, 301, 303, 305, 306, 351, 358, 361, 372, 382, 385, 388, 391, 397, 403, 412, 419, 427, 432, 439, 443, 535, 550, 561, 578, 587, 604, 614],
  2: [4, 5, 6, 9, 10, 11, 17, 18, 19, 24, 33, 39, 60, 63, 64, 68, 69, 72, 73, 74, 75, 81, 127, 149, 159, 160, 161, 162, 172, 173, 177, 180, 182, 184, 185, 186, 195, 196, 202, 203, 204, 209, 210, 216, 218, 219, 220, 228, 229, 233, 234, 235, 244, 250, 252, 255, 262, 263, 265, 266, 269, 273, 274, 276, 277, 283, 290, 293, 312, 315, 322, 331, 340, 401, 406, 411, 417, 420, 426, 446, 449, 457, 468, 469, 471, 473, 482, 483, 484, 496, 506, 507, 513, 516, 517, 520, 528, 532, 543, 569, 572, 616, 620],
  3: [7, 12, 13, 14, 20, 21, 22, 25, 26, 28, 46, 47, 48, 49, 50, 51, 52, 61, 62, 65, 66, 70, 71, 76, 78, 79, 83, 153, 157, 163, 164, 165, 168, 176, 178, 183, 187, 188, 189, 191, 192, 197, 198, 199, 200, 205, 206, 207, 213, 214, 221, 222, 223, 224, 226, 230, 231, 236, 237, 238, 239, 241, 242, 243, 245, 247, 249, 251, 253, 254, 256, 264, 267, 268, 271, 272, 275, 279, 280, 288, 299, 302, 313, 314, 318, 320, 323, 327, 332, 335, 341, 368, 369, 381, 384, 399, 405, 418, 430, 431, 433, 438, 440, 441, 450, 451, 458, 459, 460, 461, 462, 466, 474, 476, 486, 490, 498, 500, 503, 510, 511, 514, 521, 548, 558, 580, 593, 594, 595, 598, 603, 606, 607, 610, 611],
  4: [15, 23, 27, 29, 31, 67, 77, 80, 82, 84, 151, 166, 170, 181, 190, 193, 208, 211, 225, 227, 240, 246, 257, 278, 287, 291, 294, 297, 300, 304, 308, 316, 317, 319, 321, 324, 325, 326, 329, 334, 337, 339, 342, 350, 353, 357, 359, 364, 370, 448, 455, 463, 470, 472, 478, 479, 481, 485, 487, 488, 497, 502, 504, 509, 512, 515, 518, 525, 529, 530, 533, 534, 537, 538, 542, 546, 547, 549, 557, 563, 568, 571, 576, 577, 581, 582, 583, 586, 600, 601, 602],
  5: [36, 37, 40, 44, 54, 97, 99, 113, 115, 116, 259, 281, 296, 307, 309, 328, 333, 336, 338, 349, 387, 413, 425, 447, 454, 467, 499, 540, 551, 556, 560, 566, 570],
  6: [35, 531, 539, 554, 555, 564, 565, 596, 597],
  8: [608, 609],
  10: [41, 42, 43, 45, 53, 55, 56, 57, 58, 59, 101, 110, 118, 121, 124, 126, 128, 130, 135, 137, 282, 286, 295, 310, 311, 355, 371, 383, 392, 404, 416, 434, 444, 453, 456, 464, 465, 475, 477, 489, 501, 559],
  15: [375, 376, 377, 378, 379, 394, 395, 407, 421, 435, 522, 523, 524, 526, 527, 541, 567, 573, 590, 621],
  20: [396, 408, 422, 436, 445, 553, 579, 599],
  25: [452],
 })) for (const id of ids) monsterBeds.set(id, Number(beds));

function castleTiers(i) {
  if ([6, 9, 10, 16, 22, 29, 34, 35, 38, 39, 41].includes(i)) return [];
  const base = [4, 10, 18, 28, 40, 60, 90];
  switch (i) {
    case 7: return [20, 45, 80, 125, 175, 265, 400, 500, 625, 780];
    case 8: return base;
    case 25: return [...base, 120];
    case 26: return [...base, 170, 260, 360];
    case 27: return [10, 15, 18, 28, 40, 85, 120, 200];
    case 28: return [100, 150, 225, 325, 450, 600];
    case 36:
    case 37: return [8, 16, 32, 64, 128, 256];
    case 40: return [5, 10, 18, 28, 40];
    default: return [...base, 120, 150, 180];
  }
}

function gridBedCost(m, i) {
  if (i === 7 && m[4] === "Wubbox")
    return {Common: 15, Rare: 1, Epic: 25}[m[6]];
  return monsterBeds.get(m[0]);
}

// Both Carnival modes draw from the same castle. A paired monster
// consumes one base cost on each side, while an unpaired one counts once.
function castleIsland(i) {
  return i === 37 ? 36 : i;
}
function bedBudget(i, scenario) {
  const tiers = castleTiers(i);
  if (!tiers.length) return null;
  const tier = state.progress["building." + castleIsland(i) + ".castle"] ?? tiers.length - 1;
  const total = tiers[tier];
  const roster = gridRoster(i, scenario);
  if (i === 36 || i === 37) roster.push(...gridRoster(73 - i, scenario));
  const used = roster.reduce((sum, m) => sum + gridBedCost(m, i), 0);
  return {tier, total, used, free: total - used};
}

function castleControl(i) {
  const b = bedBudget(i, "owned");
  if (!b) return "";
  const tiers = castleTiers(i);
  const step = (delta, text, icon) => {
    const next = b.tier + delta;
    return `<button data-building="castle" data-on="${castleIsland(i)}" value="${next}" aria-label="${text}" ${tiers[next] ? "" : "disabled"}>${icon}</button>`;
  };
  return `<div class="building-row castle-row">
    <span>Castle <small>${b.used} / ${b.total} beds used by collection${i === 36 || i === 37 ? " across both modes" : ""}</small></span>
    <div>${step(-1, "Lower castle tier", "&minus;")}<strong>Tier ${b.tier + 1} / ${tiers.length}</strong>${step(1, "Raise castle tier", "+")}</div>
  </div>`;
}

// [key, label, footprint, maximum, count already reserved in the island mask]
function islandBuildings(i) {
  const rows = [];
  const add = (key, label, size, max = 1, reserved = 0, initial = reserved) =>
    rows.push({ key, label, size, max, reserved, initial });
  const breeding = structureIslands.includes(i);
  if (breeding) {
    const pair = i === 36 || i === 37;
    add("breed", "Breeding", 4, maxStructures(i), pair ? 0 : 1);
    add("nursery", "Nursery", 4, maxStructures(i), pair ? 0 : 1);
    if (pair) {
      add("centri", "Centri-Fugue", 4);
      return rows;
    }
  } else if (i === 26) {
    add("crucible", "Crucible", 4, 1, 0, 1);
    add("nursery", "Nursery", 4, 2, 1);
  } else if (i === 28) {
    add("attune", "Attunement", 4, 1, 1);
    add("synth", "Synthesizer", 4, 1, 1);
  } else if (i !== 10 && i !== 16) return rows;
  if (i !== 16) add("storage", "Storage Shed", 4);
  if (i !== 10 && i !== 16) {
    add("hotel", "Hotel", 3);
    add("tree", "Unity Tree", 3);
    if (![7, 24, 26, 28].includes(i)) add("bakery", "Bakery", 3, 5);
    if (![25, 26, 27, 40].includes(i)) add("mine", "Mine", 3);
    if (breeding) add("torch", "Wishing Torch", 1, 10);
  }
  add("fuzer", "Fuzer", 3);
  if (i !== 16) {
    add("studio", "Recording Studio", 3);
    add("time", "Time Machine", 2);
  }
  return rows;
}

function islandCounts(i) {
  const lanes = structureIslands.includes(i) ? planOptions(state, model).lanes[i] || 0 : 0;
  return islandBuildings(i).map(r => ({
    ...r,
    count: r.key === "breed" ? lanes :
      (state.progress[`building.${i}.${r.key}`] ?? r.initial),
  }));
}

function islandControls(i) {
  const boosts = (catalog.boosts.find(b => b[0] === i) || []).slice(1);
  const rows = islandCounts(i);
  if (!rows.length && !boosts.some(Boolean)) return "";
  return `<div class="building-controls">
    ${castleControl(i)}
    ${rows.map(r => `<div class="building-row"><span>${r.label} <small>${r.size}&times;${r.size}</small></span>
      <div class="building-scale" role="group" aria-label="${r.label} count" style="--steps:${r.max+1};--pick:${r.count}">
        <i aria-hidden="true"></i>
        ${Array.from({length:r.max+1}, (_, n) =>
          `<button type="button" data-building="${r.key}" data-on="${i}" value="${n}" aria-label="${r.label} ${n}" aria-pressed="${n===r.count}">${n}</button>`).join("")}
      </div></div>`).join("")}
    ${boosts.some(Boolean) ? `<div class="building-boosts">${boosts.map((ok,j) =>
      ok ? `<label>${tick(`boost.${i}.${j}`, true, boostNames[j])}${boostNames[j]}</label>` : "").join("")}</div>` : ""}
    ${rows.some(r => r.reserved) ? "<small>The first building on each reserved pad uses no extra tiles.</small>" : ""}
  </div>`;
}

function gridRoster(i, scenario) {
  if (scenario === "max") return [];
  return catalog.slots.filter(([m, id]) => id === i &&
    (scenario === "full" || state.progress[`owned.${m}.${id}`]))
    .map(([m]) => monsters[m])
    .filter(m => m[4] !== "Coloss-Eye" && !(i === 9 && m[4] === "Kayna"));
}
