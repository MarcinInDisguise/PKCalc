// AI Move Scoring for Gen 4 Platinum Kaizo
// Implements the enemy trainer AI scoring logic from ai_doc.md
// Focuses on damaging moves only (status move support can be added later)

var AI_OHKO_MOVES = new Set(['guillotine', 'horndrill', 'fissure', 'sheercold']);
var AI_SELFDESTRUCT_MOVES = new Set(['selfdestruct', 'explosion']);
var AI_RECHARGE_MOVES = new Set(['hyperbeam', 'gigaimpact', 'blastburn', 'frenzyplant', 'hydrocannon', 'roaroftime', 'rockwrecker']);
var AI_FOCUSPUNCH_MOVES = new Set(['focuspunch']);
var AI_DRAIN_MOVES = new Set(['absorb', 'megadrain', 'gigadrain', 'leechlife', 'dreameater', 'drainpunch', 'hornleech', 'oblivionwing', 'paraboliccharge']);

// Moves scored as "Risky" by the Risky Flag
var AI_RISKY_MOVES = new Set([
    'selfdestruct', 'explosion', 'mirrormove', 'guillotine', 'horndrill', 'fissure', 'sheercold',
    'metronome', 'psywave', 'counter', 'mirrorcoat', 'metalburst', 'destinybond', 'swagger',
    'present', 'ancientpower', 'silverwind', 'ominouswind', 'bellydrum', 'focuspunch',
    'gyroball', 'acupressure', 'payback', 'mefirst', 'suckerpunch'
]);

// Moves scored as "Risky" by the DamagePriority Flag (attacking subset)
var AI_DAMAGE_PRIORITY_RISKY = new Set([
    'selfdestruct', 'explosion', 'dreameater', 'razorwind', 'skyattack', 'blastburn',
    'frenzyplant', 'gigaimpact', 'hydrocannon', 'hyperbeam', 'roaroftime', 'rockwrecker',
    'skullbash', 'focuspunch', 'superpower', 'flail', 'reversal', 'suckerpunch', 'headsmash'
]);

// Variable-power / flat-damage moves (DamagePriority flag)
var AI_VARIABLE_POWER = new Set([
    'hiddenpower', 'gyroball', 'naturalgift', 'judgment', 'frustration', 'return',
    'lowkick', 'grassknot', 'psywave', 'sonicboom', 'nightshade', 'seismictoss',
    'counter', 'mirrorcoat', 'endeavor', 'trumpcard', 'crushgrip', 'wringout',
    'punishment', 'magnitude', 'bide', 'superfang', 'dragonrage'
]);

function aiGetTypeEff(moveType, defenderTypes) {
    if (!typeChart || !moveType) return 1;
    var moveTypeKey = moveType.charAt(0).toUpperCase() + moveType.slice(1).toLowerCase();
    var row = typeChart[moveTypeKey];
    if (!row) return 1;
    var mult = 1;
    for (var i = 0; i < defenderTypes.length; i++) {
        var dt = defenderTypes[i];
        if (!dt || dt === '') continue;
        var dtKey = dt.charAt(0).toUpperCase() + dt.slice(1).toLowerCase();
        if (row[dtKey] !== undefined) mult *= row[dtKey];
    }
    return mult;
}

function aiHasAbility(pokemon, abilities) {
    if (!pokemon || !pokemon.ability) return false;
    var ab = pokemon.ability.toLowerCase().replace(/\s+/g, '');
    for (var i = 0; i < abilities.length; i++) {
        if (ab === abilities[i].toLowerCase().replace(/\s+/g, '')) return true;
    }
    return false;
}

function aiHasMoldBreaker(attacker) {
    return aiHasAbility(attacker, ['Mold Breaker']);
}

function aiIsHighCrit(moveData) {
    return moveData && moveData.effect &&
        moveData.effect.toLowerCase().indexOf('critical hit ratio') !== -1;
}

function aiGetAIFlags(trainerName) {
    if (!trainerName || typeof TRAINER_AI_FLAGS_PK === 'undefined') return null;
    var name = sanitizeTrainerName(trainerName);
    return TRAINER_AI_FLAGS_PK[name] || null;
}

// Returns array of 4 scores (one per enemy move), or null if no AI data
function calculateAIScores(damageResults, p2, p1, p2field) {
    var flags = aiGetAIFlags(CURRENT_TRAINER);
    if (!flags) return null;

    // Gather max damages for all 4 p2 moves (needed by EvaluateAttack)
    var maxDmgs = damageResults[1].map(function(r, i) {
        return r.range()[1] * (p2.moves[i].hits || 1);
    });
    var highestDmg = Math.max.apply(null, maxDmgs);

    var p1CurHP = p1.originalCurHP;
    var p1MaxHP = p1.rawStats.hp;
    var p1HPPct = p1MaxHP > 0 ? p1CurHP / p1MaxHP : 1;

    var p2CurHP = p2.originalCurHP;
    var p2MaxHP = p2.rawStats.hp;
    var p2HPPct = p2MaxHP > 0 ? p2CurHP / p2MaxHP : 1;

    var p2Faster = p2.stats.spe > p1.stats.spe;
    var speedTie = p2.stats.spe === p1.stats.spe;

    var scores = [null, null, null, null];

    for (var i = 0; i < 4; i++) {
        var result = damageResults[1][i];
        var move = result.move;
        var moveId = toID(move.name);
        var moveData = (typeof MOVES !== 'undefined') ? (MOVES[moveId] || {}) : {};

        // Only score damaging moves in this phase
        if (move.category === 'Status') {
            scores[i] = null;
            continue;
        }

        var score = 100;
        var defTypes = p1.types;
        var typeEff = aiGetTypeEff(move.type, defTypes);
        var maxDmg = maxDmgs[i];
        var koesOnMax = maxDmg >= p1CurHP;

        // ============================================================
        // BASIC FLAG
        // ============================================================
        if (flags.Basic) {
            // Type immunity: -10
            if (typeEff === 0) {
                score -= 10;
            }

            // Ability immunity: -10 (if attacker lacks Mold Breaker)
            if (!aiHasMoldBreaker(p2)) {
                var defAb = p1.ability ? p1.ability.toLowerCase().replace(/\s+/g, '') : '';
                var mt = move.type ? move.type.toLowerCase() : '';
                var abilityImmune = false;

                if (mt === 'electric' && (defAb === 'voltabsorb' || defAb === 'motordrive')) abilityImmune = true;
                if (mt === 'water' && defAb === 'waterabsorb') abilityImmune = true;
                if (mt === 'fire' && defAb === 'flashfire') abilityImmune = true;
                if (mt === 'ground' && defAb === 'levitate') abilityImmune = true;
                if (moveData.flags && moveData.flags.indexOf('Sound') !== -1 && defAb === 'soundproof') abilityImmune = true;

                // Wonder Guard: immune to anything not SE
                if (defAb === 'wonderguard' && typeEff <= 1) abilityImmune = true;

                if (abilityImmune) score -= 10;
            }

            // OHKO moves: additional checks
            if (AI_OHKO_MOVES.has(moveId)) {
                if (!aiHasMoldBreaker(p2) && aiHasAbility(p1, ['Sturdy'])) score -= 10;
                if (p1.level > p2.level) score -= 10;
            }

            // Self-Destruct/Explosion
            if (AI_SELFDESTRUCT_MOVES.has(moveId)) {
                if (!aiHasMoldBreaker(p2) && aiHasAbility(p1, ['Damp'])) score -= 10;
            }
        }

        // ============================================================
        // EVALUATE ATTACK FLAG
        // ============================================================
        if (flags.EvaluateAttack) {
            // KO bonus
            if (koesOnMax) {
                if (AI_SELFDESTRUCT_MOVES.has(moveId)) {
                    // no bonus for self-destruct KO
                } else if (moveId === 'focuspunch' || moveId === 'suckerpunch' || moveId === 'futuresight' || moveId === 'doomdesire') {
                    score += Math.round(4 * 0.336); // ~33.6% chance of +4, expected ≈ 1
                } else if (move.priority >= 1) {
                    score += 6;
                } else {
                    score += 4;
                }
            }

            // Not the highest-damage move: -1
            if (maxDmg < highestDmg) score -= 1;

            // Self-Destruct/Focus Punch/Sucker Punch: ~80% chance -2 (expected -1.6 ≈ -2)
            if (AI_SELFDESTRUCT_MOVES.has(moveId) || moveId === 'focuspunch' || moveId === 'suckerpunch') {
                score -= 2; // rounded expected value
            }

            // Quad-effective: ~31.25% chance +2 (expected +0.625 ≈ +1)
            if (typeEff >= 4) score += 1;
        }

        // ============================================================
        // EXPERT FLAG
        // ============================================================
        if (flags.Expert) {
            // Draining attacks: if resist/immune → 80.5% chance -3
            if (move.drain) {
                if (typeEff < 1) score -= 2; // expected -2.415 ≈ -2
            }

            // Dream Eater special case
            if (moveId === 'dreameater') {
                if (p1.status !== 'slp') score -= 8; // doc says -8 for not asleep (before damage calc)
            }

            // High crit rate: SE → 50% +1; neutral → 25% +1
            if (aiIsHighCrit(moveData)) {
                if (typeEff > 1) score += 1;   // 50% → +0.5, rounded +1 when SE
                else if (typeEff === 1) score += 0; // 25% → too small to round, skip
            }

            // Recoil moves: if resist/immune → ignore; Rock Head/Magic Guard → +1
            if (move.recoil) {
                if (typeEff >= 1) {
                    if (aiHasAbility(p2, ['Rock Head', 'Magic Guard'])) score += 1;
                }
            }

            // Recharge-turn attacks
            if (AI_RECHARGE_MOVES.has(moveId)) {
                if (typeEff < 1) score -= 1;
                if (aiHasAbility(p2, ['Truant'])) score += 1; // 68.75% ≈ +1
                if (!p2Faster && !speedTie) {
                    if (p2HPPct >= 0.6) score -= 1;
                } else {
                    if (p2HPPct > 0.4) score -= 1;
                }
            }

            // Smelling Salts: +2 if target is paralyzed
            if (moveId === 'smellingsalts' && p1.status === 'par') score += 2;

            // Wake-Up Slap: +1 if target is asleep
            if (moveId === 'wakeupslap' && p1.status === 'slp') score += 1;

            // Brick Break: +1 if Reflect or Light Screen is up
            if (moveId === 'brickbreak') {
                var defField = result.field ? result.field.defenderSide : null;
                if (defField && (defField.isReflect || defField.isLightScreen)) score += 1;
            }

            // Blizzard: resist/immune → 80.5% chance -3; Hail → +1
            if (moveId === 'blizzard') {
                if (typeEff < 1) score -= 2; // expected -2.415
                if (result.field && result.field.weather === 'Hail') score += 1;
            }

            // Focus Punch: if resist/immune -1; behind Sub +5; asleep +1
            if (moveId === 'focuspunch') {
                if (typeEff < 1) score -= 1;
                if (p1.status === 'slp') score += 1;
            }

            // Super Fang: if target at ≤50% HP → -1
            if (moveId === 'superfang' && p1HPPct <= 0.5) score -= 1;

            // Close Combat: HP-based penalty
            if (moveId === 'closecombat') {
                if (!p2Faster && p2HPPct <= 0.8) score -= 1;
                if (p2Faster && p2HPPct <= 0.6) score -= 1;
            }

            // Sucker Punch: +1 75% chance → expected +0.75 ≈ +1
            if (moveId === 'suckerpunch') score += 1;

            // Wring Out / Crush Grip: if target resist/immune -1; if <50% HP -1
            if (moveId === 'wringout' || moveId === 'crushgrip') {
                if (typeEff < 1) score -= 1;
                if (p1HPPct < 0.5) score -= 1;
            }

            // Knock Off: if target HP ≥ 30% and not first turn → 29.7% +1 (skip, too small)

            // Brick Break already handled above

            // U-turn: if resist/immune -1
            if (moveId === 'uturn') {
                if (typeEff < 1) score -= 1;
            }
        }

        // ============================================================
        // RISKY FLAG
        // ============================================================
        if (flags.Risky) {
            if (AI_RISKY_MOVES.has(moveId)) score += 1; // 50% chance +2, expected +1
        }

        // ============================================================
        // DAMAGE PRIORITY FLAG
        // ============================================================
        if (flags.DamagePriority) {
            if (AI_VARIABLE_POWER.has(moveId) || AI_DAMAGE_PRIORITY_RISKY.has(moveId)) {
                score += 1; // ~61% chance +2, expected ~+1.22
            }
        }

        // ============================================================
        // CHECK HP FLAG (Phase 1 attacker HP — relevant for attacking moves)
        // ============================================================
        if (flags.CheckHP) {
            // Phase 2: target HP > 71% → no modifier applied (already checked implicitly)
            if (p1HPPct <= 0.7) {
                if (AI_SELFDESTRUCT_MOVES.has(moveId)) {
                    if (p1HPPct <= 0.3) score -= 2; // 80.5% chance -2 ≈ -2
                }
            }
        }

        scores[i] = Math.round(score);
    }

    return scores;
}

function displayAIScores(scores) {
    if (!scores) {
        for (var i = 1; i <= 4; i++) {
            $('#resultAIScoreR' + i).text('').removeClass('ai-score-best ai-score-good ai-score-bad ai-score-immune');
        }
        return;
    }

    // Find the highest score among damaging moves (null = status, skip)
    var maxScore = null;
    for (var i = 0; i < scores.length; i++) {
        if (scores[i] !== null && (maxScore === null || scores[i] > maxScore)) {
            maxScore = scores[i];
        }
    }

    for (var i = 0; i < scores.length; i++) {
        var el = $('#resultAIScoreR' + (i + 1));
        var s = scores[i];

        el.removeClass('ai-score-best ai-score-good ai-score-bad ai-score-immune');

        if (s === null) {
            el.text('—');
            continue;
        }

        var delta = s - 100;
        var label = s === 100 ? '100' : (delta > 0 ? '+' + delta : '' + delta) + ' (' + s + ')';

        el.text(label);

        if (s === maxScore && maxScore !== null) {
            el.addClass('ai-score-best');
        } else if (s <= 90) {
            el.addClass('ai-score-immune');
        } else if (s < 100) {
            el.addClass('ai-score-bad');
        } else if (s > 100) {
            el.addClass('ai-score-good');
        }
    }
}
