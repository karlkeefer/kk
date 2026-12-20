// Each link on the page drives one effect ("mode") in the shader. Mode 0 is
// the idle drift that runs when no link is active.

export const Mode = {
  Idle: 0,
  HealthLearn: 1,
  BranchAndMerge: 2,
  Crazysauce: 3,
  KeefLeBeef: 4,
  TravelMap: 5,
  Email: 6,
} as const;

export type Mode = (typeof Mode)[keyof typeof Mode];
/** A mode a link can trigger: any but Idle. */
export type LinkMode = Exclude<Mode, typeof Mode.Idle>;

export const MODE_COUNT = Object.keys(Mode).length;

/** Link modes keyed by the `data-fx` attribute used in index.html. */
export const LINK_MODES: Readonly<Record<string, LinkMode>> = {
  'health-learn': Mode.HealthLearn,
  'branch-and-merge': Mode.BranchAndMerge,
  crazysauce: Mode.Crazysauce,
  'keef-le-beef': Mode.KeefLeBeef,
  'travel-map': Mode.TravelMap,
  email: Mode.Email,
};

export function linkMode(fx: string | undefined): LinkMode | undefined {
  // hasOwnProperty, not Object.hasOwn: the latter is missing before Safari 15.4.
  return fx !== undefined && Object.prototype.hasOwnProperty.call(LINK_MODES, fx) ? LINK_MODES[fx] : undefined;
}
