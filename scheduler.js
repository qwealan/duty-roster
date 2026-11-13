/**
 * Duty Roster Scheduler
 * Port of the Python scheduling logic used previously.
 */

const PROTECTED = new Set(['AL', 'ML', 'DE1', 'DE2', 'D5 (FW)', 'ss', 'HAOP', 'HAOA', 'AO']);

function isA(sh) {
  return sh === 'A' || sh === 'AO' || sh === 'HAOA';
}
function isP(sh) {
  return sh === 'P' || sh === 'HAOP';
}
function isN(sh) {
  return sh === 'N';
}
function isO(sh) {
  return sh === 'O' || sh === 'DO';
}
function isD(sh) {
  return sh === 'D' || sh === 'D5 (FW)';
}
function isLeave(sh) {
  return sh === 'AL' || sh === 'ML';
}

function countDay(shifts, dayIdx, nStaff) {
  const c = { A: 0, P: 0, N: 0, O: 0, D: 0, Leave: 0, Other: 0 };
  for (let s = 0; s < nStaff; s++) {
    const sh = shifts[s][dayIdx];
    if (sh == null || sh === '') continue;
    if (isA(sh)) c.A++;
    else if (isP(sh)) c.P++;
    else if (isN(sh)) c.N++;
    else if (isO(sh)) c.O++;
    else if (isD(sh)) c.D++;
    else if (isLeave(sh)) c.Leave++;
    else c.Other++;
  }
  return c;
}

/**
 * Main scheduler
 * @param {string[][]} originalShifts - 2D array [staff][day], null/empty = blank
 * @param {boolean[]} fuDays - true if that day is FU
 * @param {string[]} staffNames
 * @returns {string[][]} filled shifts
 */
function scheduleRoster(originalShifts, fuDays, staffNames) {
  const nStaff = originalShifts.length;
  const nDays = originalShifts[0].length;

  // Deep copy
  const shifts = originalShifts.map(row => row.map(v => (v == null || v === '') ? null : String(v).trim()));

  // 1. Enforce N → next day O (only if blank or already O)
  for (let s = 0; s < nStaff; s++) {
    for (let d = 0; d < nDays - 1; d++) {
      if (shifts[s][d] === 'N') {
        if (shifts[s][d + 1] == null || isO(shifts[s][d + 1])) {
          shifts[s][d + 1] = 'O';
        }
      }
    }
  }

  // Multiple improvement passes
  for (let iter = 0; iter < 10; iter++) {
    for (let d = 0; d < nDays; d++) {
      const isFu = !!fuDays[d];
      const c = countDay(shifts, d, nStaff);
      let needN = Math.max(0, 1 - c.N);
      let needD = Math.max(0, (isFu ? 1 : 0) - c.D);
      let needA = Math.max(0, 3 - c.A);
      let needP = Math.max(0, 2 - c.P);

      // Fill blanks first
      const blanks = [];
      for (let s = 0; s < nStaff; s++) {
        if (shifts[s][d] == null) blanks.push(s);
      }
      // shuffle
      for (let i = blanks.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [blanks[i], blanks[j]] = [blanks[j], blanks[i]];
      }

      for (const s of blanks) {
        let assigned = false;
        if (needN > 0) {
          const nextOk = (d === nDays - 1) ||
            shifts[s][d + 1] == null ||
            isO(shifts[s][d + 1]) ||
            isLeave(shifts[s][d + 1]);
          if (nextOk) {
            shifts[s][d] = 'N';
            if (d < nDays - 1 && shifts[s][d + 1] == null) shifts[s][d + 1] = 'O';
            needN--;
            assigned = true;
          }
        }
        if (!assigned && needD > 0) {
          shifts[s][d] = 'D';
          needD--;
          assigned = true;
        }
        if (!assigned && needA > 0) {
          shifts[s][d] = 'A';
          needA--;
          assigned = true;
        }
        if (!assigned && needP > 0) {
          shifts[s][d] = 'P';
          needP--;
          assigned = true;
        }
        if (!assigned) {
          shifts[s][d] = 'O';
        }
      }

      // If still short, convert some O (not forced by previous N)
      if (needN > 0 || needD > 0 || needA > 0 || needP > 0) {
        const candidates = [];
        for (let s = 0; s < nStaff; s++) {
          if (isO(shifts[s][d])) {
            if (d > 0 && shifts[s][d - 1] === 'N') continue;
            candidates.push(s);
          }
        }
        for (let i = candidates.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
        }

        for (const s of candidates) {
          if (needN > 0) {
            const nextOk = (d === nDays - 1) ||
              shifts[s][d + 1] == null ||
              isO(shifts[s][d + 1]) ||
              isLeave(shifts[s][d + 1]);
            if (nextOk) {
              shifts[s][d] = 'N';
              if (d < nDays - 1 && shifts[s][d + 1] == null) shifts[s][d + 1] = 'O';
              needN--;
              continue;
            }
          }
          if (needD > 0) {
            shifts[s][d] = 'D';
            needD--;
            continue;
          }
          if (needA > 0) {
            shifts[s][d] = 'A';
            needA--;
            continue;
          }
          if (needP > 0) {
            shifts[s][d] = 'P';
            needP--;
            continue;
          }
        }
      }
    }
  }

  // Final fix pass: convert excess A to P or vice-versa if still short
  for (let d = 0; d < nDays; d++) {
    const isFu = !!fuDays[d];
    let c = countDay(shifts, d, nStaff);
    // Need more P?
    while (c.P < 2 && c.A > 3) {
      for (let s = 0; s < nStaff; s++) {
        if (isA(shifts[s][d]) && !PROTECTED.has(shifts[s][d])) {
          shifts[s][d] = 'P';
          c.A--;
          c.P++;
          break;
        }
      }
      if (c.P >= 2 || c.A <= 3) break;
    }
    // Need more A?
    while (c.A < 3 && c.P > 2) {
      for (let s = 0; s < nStaff; s++) {
        if (isP(shifts[s][d]) && !PROTECTED.has(shifts[s][d])) {
          shifts[s][d] = 'A';
          c.P--;
          c.A++;
          break;
        }
      }
      if (c.A >= 3 || c.P <= 2) break;
    }
    // Still short N? try convert O
    c = countDay(shifts, d, nStaff);
    if (c.N < 1) {
      for (let s = 0; s < nStaff; s++) {
        if (isO(shifts[s][d]) && (d === 0 || shifts[s][d - 1] !== 'N')) {
          const nextOk = (d === nDays - 1) || isO(shifts[s][d + 1]) || isLeave(shifts[s][d + 1]) || shifts[s][d + 1] == null;
          if (nextOk) {
            shifts[s][d] = 'N';
            if (d < nDays - 1 && shifts[s][d + 1] == null) shifts[s][d + 1] = 'O';
            break;
          }
        }
      }
    }
    // Still short D on FU?
    c = countDay(shifts, d, nStaff);
    if (isFu && c.D < 1) {
      for (let s = 0; s < nStaff; s++) {
        if (isO(shifts[s][d]) && (d === 0 || shifts[s][d - 1] !== 'N')) {
          shifts[s][d] = 'D';
          break;
        }
      }
    }
  }

  // Final N→O enforcement (repair)
  for (let s = 0; s < nStaff; s++) {
    for (let d = 0; d < nDays - 1; d++) {
      if (shifts[s][d] === 'N' && !isO(shifts[s][d + 1]) && !isLeave(shifts[s][d + 1])) {
        // try move the conflicting next shift to someone else
        const nextVal = shifts[s][d + 1];
        let moved = false;
        for (let s2 = 0; s2 < nStaff; s2++) {
          if (s2 !== s && isO(shifts[s2][d + 1]) && (d + 1 === 0 || shifts[s2][d] !== 'N')) {
            shifts[s2][d + 1] = nextVal;
            shifts[s][d + 1] = 'O';
            moved = true;
            break;
          }
        }
        if (!moved && !PROTECTED.has(nextVal)) {
          // last resort: change this person's N to A and find another N
          shifts[s][d] = 'A';
          for (let s2 = 0; s2 < nStaff; s2++) {
            if (isO(shifts[s2][d]) && (d === 0 || shifts[s2][d - 1] !== 'N')) {
              const nextOk = (d === nDays - 1) || isO(shifts[s2][d + 1]) || isLeave(shifts[s2][d + 1]) || shifts[s2][d + 1] == null;
              if (nextOk) {
                shifts[s2][d] = 'N';
                if (d < nDays - 1 && shifts[s2][d + 1] == null) shifts[s2][d + 1] = 'O';
                break;
              }
            }
          }
        }
      }
    }
  }

  return shifts;
}

/**
 * Compute coverage summary for UI
 */
function getCoverageSummary(shifts, fuDays) {
  const nStaff = shifts.length;
  const nDays = shifts[0].length;
  const summary = [];
  let totalShort = 0;
  for (let d = 0; d < nDays; d++) {
    const c = countDay(shifts, d, nStaff);
    const isFu = !!fuDays[d];
    const shortA = Math.max(0, 3 - c.A);
    const shortP = Math.max(0, 2 - c.P);
    const shortN = Math.max(0, 1 - c.N);
    const shortD = Math.max(0, (isFu ? 1 : 0) - c.D);
    const short = shortA + shortP + shortN + shortD;
    totalShort += short;
    summary.push({ day: d, ...c, isFu, short, shortA, shortP, shortN, shortD });
  }
  return { summary, totalShort };
}
