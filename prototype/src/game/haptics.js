// Tiered haptics (pure table). The game asks for an ACTION; the platform plays its TIER.
// iOS: see PORTING-iOS.md "Haptics" (UISelectionFeedbackGenerator / UIImpactFeedbackGenerator / UINotificationFeedbackGenerator,
// later Core Haptics). Browser: navigator.vibrate patterns (ms), only where supported. Settings "haptics" turns all of it off.
export const HAPTIC_TIERS = {
  selection: { web: [4], ios: 'selection' },                       // very light tick: UI taps, toggles
  light: { web: [7], ios: 'impact.light' },                        // small confirmations: stage-up, a coin tick
  soft: { web: [10], ios: 'impact.soft' },                         // water, gentle contact
  rigid: { web: [14], ios: 'impact.rigid@0.7' },                   // dig: short and solid
  medium: { web: [18], ios: 'impact.medium' },                     // the harvest pop
  success: { web: [10, 50, 16], ios: 'notification.success' },     // unlock, purchase
  warning: { web: [8, 40, 8], ios: 'notification.warning' },       // can't afford / not allowed
};
export const HAPTIC_ACTIONS = {
  tap: 'selection', open: 'selection', select: 'selection',
  plant: 'rigid', dig: 'rigid', pat: 'light', sprout: 'light',
  water: 'soft', stage: 'light', ripe: 'light',
  grip: 'soft',          // pull stage 1: hands close on the stem
  pop: 'medium',         // pull stage 2: it comes out of the soil
  coin: 'light',         // a string of very light ticks while coins land
  basket: 'soft', unlock: 'success', purchase: 'success', error: 'warning', cat: 'selection',
  cast: 'soft',           // line leaves the rod
  bite: 'rigid',          // sharp nibble cue (layered with a light tick in game)
  reel: 'medium',         // fish comes up
  fishCatch: 'success',   // landed — same family as unlock, slightly rarer
  fishMiss: 'light',      // soft miss, not a warning sting
  chop: 'rigid',          // knife tap
  stir: 'soft',           // pan toss
  plate: 'medium',        // dish lands
  cookDone: 'success',    // meal finished
  decorPlace: 'medium',   // prop pops into the yard
};
export const hapticTier = action => HAPTIC_ACTIONS[action] || 'light';
