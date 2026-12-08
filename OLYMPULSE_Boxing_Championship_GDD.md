# OLYMPULSE --- REDDIT BOXING CHAMPIONSHIP

## Complete Game Design Document

**Format:** 8-boxer single-elimination championship\
**Matches:** 3 rounds each\
**Camera:** Hybrid broadcast + cinematic\
**Style:** Accessible arcade-simulation hybrid\
**Status:** Design proposal; asset compatibility and implementation
feasibility still require inspection.

## 1. Creative vision and inspirations

Build a premium-feeling 3D boxing championship with the accessible
sports-event structure of **London 2012**, modern boxing simulation
inspiration from **Undisputed**, and punch impact, reactions and
cinematic presentation inspiration from **Fight Night Champion**.

-   **London 2012:** Olympic-event structure, clear event flow,
    accessible controls, competition progression, readable scoring and
    medal ceremony.
-   **Undisputed:** footwork, distance management, punch variety,
    defensive actions, stamina, fighter styles and realistic ring
    presentation.
-   **Fight Night Champion:** punch responsiveness, impact,
    counterattacks, damage states, hit reactions and cinematic moments.
    It was released for Xbox 360 and PS3, not officially PC.

These are design references only. Do not copy proprietary assets, code,
animations or branding.

**Core direction:** realistic presentation with responsive, accessible
arcade-simulation gameplay. Do not attempt to reproduce the complexity
of a full boxing simulator.

## 2. Competition format --- championship

Use an eight-boxer single-elimination tournament: - Quarter-finals: 4
matches. - Semi-finals: 2 matches. - Grand final: 1 match. - Total: 7
matches. - Player selects one boxer; remaining fighters are
AI-controlled. - Defeated boxer is eliminated. - Two semi-final losers
receive bronze. - Final runner-up receives silver. - Final winner
receives gold and championship title. - No separate third-place match.

Between bouts, return to a tournament hub showing bracket, current
stage, selected boxer, previous results, next opponent,
nationality/flag, fighting style, attributes and progression.

## 3. Fighters and attributes

Use collected boxer models as the initial roster only after rig, quality
and animation compatibility checks.

Internal attributes (0--100): \| Attribute \| Effect \| \|---\|---\| \|
Power \| Damage from clean punches \| \| Speed \| Punch execution and
recovery \| \| Stamina \| Energy capacity \| \| Defence \| Blocking and
defensive recovery \| \| Footwork \| Movement and evasion \| \| Accuracy
\| Chance of clean contact \| \| Chin \| Resistance to knockdowns \|

Fighting archetypes: - **Power puncher:** high power, lower stamina
efficiency; closes distance and seeks heavy attacks. - **Speed boxer:**
quick combinations, jabs and footwork; stays mobile. -
**Counterpuncher:** strong defence; waits for missed attacks and
retaliates. - **Balanced boxer:** no major weakness.

No fighter should dominate every attribute. Fighting style should change
AI behaviour, not just statistics.

## 4. Match flow and three-round format

Each match: 1. Fighter introductions. 2. Both fighters enter ring. 3.
Referee preparation and glove touch. 4. Fighters return to corners. 5.
Round 1. 6. Bell and corner break; score summary and partial stamina
recovery. 7. Round 2. 8. Second break and score summary. 9. Round 3. 10.
Final bell or match-ending event. 11. Knockout, stoppage or judges'
decision. 12. Winner announcement. 13. Tournament hub or final medal
ceremony.

Recommended initial browser-game format: **three 90-second rounds**,
with short breaks. This is a game-design adaptation, not a claim about
official Olympic round duration.

Pause timer during knockdown counts, referee stoppages, round
transitions and match-ending sequences. Between rounds, recover stamina
partially, not fully; show round scores and a short tactical summary.

## 5. Controls and combat

### Proposed desktop controls

  Key       Action
  --------- ----------------------
  W A S D   Move
  J         Jab
  K         Cross
  L         Hook
  I         Uppercut
  Shift     Guard
  Q / E     Dodge left / right
  Space     Weave
  Ctrl      Heavy-punch modifier
  Esc       Pause

These are proposed OLYMPULSE bindings, not verified controls from
reference games.

### Proposed mobile controls

-   Left virtual joystick for movement.
-   Four large punch buttons on right.
-   Dedicated guard button.
-   Dedicated dodge/weave button.
-   Small pause button at top.
-   Large touch targets; avoid complicated swipe combinations.

### Punch types

  Punch          Purpose                         Trade-off
  -------------- ------------------------------- ------------------------------------
  Jab            Fast attack, distance control   Low damage
  Cross          Strong straight punch           More recovery
  Hook           Side attack                     Needs suitable range
  Uppercut       Close-range attack              Higher risk
  Body punch     Drains opponent stamina         Less immediate head damage
  Heavy attack   High impact                     High stamina cost, slower recovery

Example combinations: Jab--Cross; Jab--Cross--Hook; Jab--Body Cross;
Hook--Uppercut; Body Jab--Head Hook. Build combinations from individual
animations and transitions where possible.

### Combat states

Idle/fighting stance; moving; punch startup; punch active; punch
recovery; guarding; dodging; weaving; hit reaction; staggered;
knockdown; getting up; exhausted; victory/defeat.

The state machine must prevent impossible simultaneous actions. Use
startup, active and recovery phases. Input buffering may improve
responsiveness, but actions must respect recovery and stamina.

## 6. Hit detection, collision and reactions

Do not apply damage just because a punch button was pressed. Register a
punch only when the glove reaches a valid target during its active
window.

Each punch needs: - Start position attached to boxer rig. - Moving glove
collision volume. - Active attack window. - Target zone. - Hit
reaction. - Recovery period.

Target zones: \| Target \| Result \| \|---\|---\| \| Head \| Scoring
hit; possible stagger \| \| Body \| Scoring hit; stamina impact \| \|
Guard \| Blocked or partially absorbed \| \| Arms \| Glancing contact;
reduced scoring \| \| No contact \| Miss; stamina cost \|

Rules: 1. No glove passing through the opponent without contact. 2. One
swing cannot register multiple hits. 3. Punch must be in range. 4. Guard
intercepts attacks where appropriate. 5. No damage through ring ropes.
6. Keep both fighters within ring boundary. 7. Resolve simultaneous
punches fairly. 8. No attacks while knocked down or recovering.

Use capsule/sphere collision volumes initially rather than expensive
per-triangle collision.

Suggested internal damage model:
`Damage = PunchPower × ContactQuality × CharacterMultiplier × TargetZoneMultiplier × GuardReduction`

Judges' scoring must be separate from damage. A hard punch is not
automatically a better sporting point than a clean scoring punch.

Reactions: small head snap, body recoil, head-and-shoulder stagger,
heavy stagger backwards, loss of balance, knockdown. Most hits should
have small believable reactions; reserve dramatic reactions for heavy
clean hits.

## 7. Stamina, condition and knockdowns

Keep stamina and accumulated damage/condition separate.

Stamina: - Movement consumes a small amount. - Punching consumes energy;
heavy attacks cost more. - Guarding while absorbing attacks and dodging
consume energy. - Resting/defensive movement allows gradual recovery. -
Between-round recovery restores only a portion.

At low stamina: slower punches, longer recovery, weaker footwork and
defensive reactions, visible/audible heavy breathing.

Knockdown sequence: 1. Qualifying hit causes stagger/knockdown. 2. Play
knockdown animation. 3. Opponent cannot attack. 4. Referee approaches.
5. Count begins. 6. Boxer attempts recovery. 7. If boxer rises, referee
assesses readiness. 8. If unable to recover, match ends.

Use collected count recordings where appropriate. Count timing must be
consistent. Knockdowns should depend on accumulated damage, heavy clean
hits, low stamina and controlled probability---not random chance or a
lucky early punch.

## 8. Scoring and decisions

Use a simplified 10-point-must system with three virtual judges: - Round
winner gets 10. - Other boxer gets 9. - Wider margin for dominant rounds
where chosen rules permit. - Knockdowns influence scoring. - Final
decision derives from judges' scorecards.

Judging factors: - Clean punches landed: very high. - Effective attacks:
high. - Defence/avoidance: medium. - Ring control: medium. - Effective
aggression: medium.

Do not reward a large number of inaccurate punches. Possible results:
unanimous, split or majority decision. Show a proper final scorecard.

## 9. AI opponents and difficulty

Distinct styles: - **Pressure fighter:** advances, throws combinations,
traps player near ropes. - **Counterpuncher:** guards, waits for misses,
retaliates. - **Mobile boxer:** circles, jabs, changes distance, avoids
exchanges. - **Power puncher:** fewer, stronger attacks, seeks heavy
hooks/crosses.

AI considers distance, stamina, condition, player's recent attack
pattern, guard state, ring position, remaining time and scorecard.

Difficulty: \| Setting \| Behaviour \| \|---\|---\| \| Easy \| Slow
reactions, fewer combinations, weak defence \| \| Normal \| Balanced
attacks and defence \| \| Hard \| Counters repeated attacks, uses
footwork \| \| Expert \| Better positioning, stamina management and
tactical adaptation \|

Change reaction delay, decision quality, accuracy and defensive
probability. Do not secretly give AI extra damage/health or let it read
input instantly.

## 10. Hybrid camera

Three modes: - **Broadcast (main):** elevated ringside, both boxers and
ring boundaries visible, smooth tracking, slight zoom as distance
closes. Use for roughly 85--90% of active gameplay. - **Cinematic:**
introductions, glove touch, round start, knockdown, referee count,
winner announcement and celebrations. - **Replay:** sparingly for major
knockout, dramatic final-round counter or decisive combination; brief
slow-motion and close angle, then return to broadcast.

Camera must never interfere with gameplay input, collision detection or
game state. Camera is presentation, not combat logic.

## 11. Animation system

Use collected Rokoko and KinemIQ animations only after compatibility
checks.

  Category       Needed animations
  -------------- --------------------------------------------
  Idle           Fighting stance, warm-up, exhausted idle
  Movement       Forward, backward, circling, shuffle
  Punching       Jab, cross, hook, uppercut, body punches
  Defence        High/low block, parry, dodge, weave
  Reactions      Head hit, body hit, stagger, heavy stagger
  Knockdown      Stumble, fall, lying on canvas
  Recovery       Standing up, balance recovery
  Referee        Approach, count, stop fight
  Presentation   Entrance, glove touch, victory, defeat

Transitions: idle to movement; movement to punch; punch to recovery; hit
interrupts normal movement; heavy reaction overrides normal actions;
knockdown overrides combat; get-up returns to stance; victory/defeat
only after decision. Blend rather than hard-cut where possible.

Check bone hierarchy/naming, bind pose, scale, root motion, duration,
foot sliding and glove alignment. Do not assume all FBX clips retarget
to all boxer models.

## 12. Audio design

Use the existing 73-file collection as an initial library, subject to
listening review and approval. Audio is event-driven: play when a real
gameplay event occurs.

Layers: 1. Arena ambience: crowd bed, applause, cheers, booing. 2.
Boxing action: punch impacts, blocks, movement, footwork, vocals. 3.
Announcements: fight, count, final round, winner, defeat. 4.
Presentation: UI, victory sting, medal fanfare, tournament progression.

Rules: - Punch sound triggers on actual glove contact, not animation
start. - Randomly select appropriate variants. - Slightly vary
volume/pitch within safe limits. - Prevent identical sounds overlapping
excessively. - Use spatial/stereo positioning where practical. - Lower
crowd during announcements; raise intensity during exciting moments. -
Menu sounds quieter than fight sounds. - Provide master, music, effects
and crowd volume controls. - Avoid continuous fight music; reserve music
for walkouts and ceremonies.

  Event            Sound
  ---------------- ---------------------------
  Fight begins     Fight call + bell
  Jab connects     Light jab impact
  Heavy cross      Heavy cross impact
  Hook             Left/right hook variation
  Uppercut         Uppercut impact
  Guard            High/body block
  Dodge            Footwork
  Heavy hit        Impact + occasional vocal
  Knockdown        Body fall + crowd gasp
  Count            Count 1--10
  Round ends       Bell + crowd
  Winner           Winner announcement
  Victory          Victory sting + applause
  Medal ceremony   Short fanfare excerpt

## 13. HUD and scoreboard

Top: red/blue fighter names, flags and condition; round; timer; progress
indicator.

Bottom: both stamina bars, brief combat feedback and mobile controls
when applicable.

Notifications: CLEAN HIT, BLOCKED, COUNTER!, HEAVY HIT, KNOCKDOWN, ROUND
OVER. Avoid excessive pop-ups.

Between rounds: round scores, judges' totals, clean punches landed,
attempts, accuracy, knockdowns and stamina/condition summary.

Final: all three judges' scores and official result.

## 14. Walkouts, celebrations and medal ceremony

Fighter entrance: 1. Arena lights dim. 2. Entrance lighting activates.
3. Crowd anticipation rises. 4. Fighter name and flag appear. 5. Boxer
walks through entrance. 6. Camera follows toward ring. 7. Boxer climbs
into ring. 8. Face-off begins.

Celebrations: - Knockout: dramatic victory pose. - Points decision:
referee raises winner's arm. - Championship victory: arms raised and
crowd cheering. - Defeat: exhausted/disappointed reaction. - Close
decision: restrained reaction.

Medal ceremony: - Bronze medalists. - Silver medalist. - Gold
champion. - Actual 3D boxer characters on podium. - Flags and
championship branding. - Crowd applause, victory fanfare and final
champion screen.

Generated presentation images are visual references, not actual game
assets or 3D models.

## 15. Ring and environment

Visual identity: - Matte black canvas. - Deep red ropes. - Red and blue
corners. - Black posts. - Dark arena. - Warm gold highlights. - Reddit
orange branding. - Subtle OLYMPULSE identity.

Ropes react slightly to contact; fighters cannot pass through ropes;
referee stays clear of active combat; crowd combines animated and static
models; lighting changes between entrance, combat and ceremony. Use
instancing and varied spectator groups rather than fully animating every
spectator.

## 16. Tournament progression and rewards

After each match show result, round scores, punch statistics,
knockdowns, eliminated opponent, next opponent and updated bracket.

Progression: - Quarter-final win → semi-final. - Semi-final win →
final. - Final win → title and gold medal. - Completion → statistics and
champion profile.

Optional future cosmetic rewards: outfits, gloves, entrance effects,
banners and alternate celebrations. Cosmetics must not affect combat
balance.

## 17. Technical architecture

Keep systems independent. Combat logic decides what happens; camera,
animation, audio and UI respond to events.

  Module              Responsibility
  ------------------- ------------------------
  TournamentManager   Bracket/progression
  MatchManager        Match lifecycle/winner
  BoxingController    Player input/movement
  CombatEngine        Punches/defence
  HitDetection        Contact/hit quality
  BoxerAI             Opponent decisions
  StaminaSystem       Energy/exhaustion
  DamageSystem        Condition/knockdowns
  ScoringSystem       Judges/scorecards
  AnimationManager    States/transitions
  CameraManager       Broadcast/cinematic
  AudioManager        Playback/mixing
  UIManager           HUD/results/tournament

``` mermaid
flowchart TD
    A[Boxing Game Manager] --> B[Tournament Manager]
    A --> C[Match Manager]
    A --> D[Presentation Manager]
    C --> E[Combat Engine]
    C --> F[Scoring System]
    C --> G[Round and Timer System]
    E --> H[Player Controller]
    E --> I[Opponent AI]
    E --> J[Hit Detection and Collision]
    E --> K[Stamina and Damage]
    H --> L[Animation State Machine]
    I --> L
    J --> M[Hit Reactions]
    L --> N[3D Character Models]
    D --> O[Hybrid Camera]
    D --> P[HUD and Scoreboard]
    D --> Q[Audio Manager]
    D --> R[Walkout and Ceremony]
```

Performance priorities: - Simplified collision shapes. - Limit
simultaneous audio sources. - Reuse animation clips and crowd models via
instancing. - Lightweight AI. - Avoid unnecessary real-time physics. -
LOD models where practical. - Avoid rendering unseen arena details. -
Pool frequently created effects. - Test memory and frame rate on
lower-end hardware.

## 18. Development roadmap

**Stage 1 --- Playable prototype:** two boxers, movement, four punches,
guard/dodge/weave, hit detection, stamina, camera.

**Stage 2 --- Combat:** combinations, animation transitions, hit
reactions, AI, stagger, knockdowns, recovery and referee count.

**Stage 3 --- Match rules:** three rounds, timer, breaks, judges,
scoring, knockout, stoppage and decisions.

**Stage 4 --- Tournament:** eight-boxer bracket, fighter selection, AI
bouts, progression, elimination and final.

**Stage 5 --- Presentation:** arena, crowd, walkouts, referee,
scoreboard, audio, victory/defeat and medal ceremony.

**Stage 6 --- Testing:** desktop/mobile controls, performance, animation
compatibility, audio balance, tournament and edge cases.

Build boxing mechanics before entrances and ceremonies.

## 19. Completion checklist

-   [ ] Four punch types work.
-   [ ] Punches register only on valid contact.
-   [ ] Blocking and dodging work.
-   [ ] Fighters move without clipping.
-   [ ] Stamina affects combat.
-   [ ] Hit reactions match attacks.
-   [ ] Knockdowns and recovery work.
-   [ ] Referee count works.
-   [ ] Three rounds finish correctly.
-   [ ] Judges produce consistent scorecards.
-   [ ] AI styles are distinct.
-   [ ] Tournament advances correctly.
-   [ ] Camera never interferes with gameplay.
-   [ ] Audio plays at correct moments.
-   [ ] Desktop and mobile controls work.
-   [ ] Podium uses actual 3D boxer models.
-   [ ] No significant frame drops or memory problems.

## 20. Final direction and immediate next step

Three defining qualities: 1. **Physical combat:** punches have weight,
defence matters and fighters react convincingly. 2. **Broadcast
presentation:** hybrid camera, introductions, scorecards and ceremonies
make matches important. 3. **Tournament stakes:** progression from first
quarter-final to championship final.

Before implementation, inspect existing OLYMPULSE code and boxing asset
folders. Produce a compatibility and implementation plan verifying: -
Boxer model rigs. - Animation retargeting. - Stadium complexity. -
Referee suitability. - Audio files and licences. - Existing project
architecture. - Browser performance implications.

Do not modify code or integrate assets until the inspection has been
reviewed and approved.

**Document status:** Design proposal. Asset compatibility, final
controls, balancing, feasibility and implementation details require
validation.
