// The shapes of everything a world is made of: lessons, tickets (levels), checkpoints.
import type { HostSpec, ModuleName, Playbook, Role } from '../engine/model.ts';
import type { Org, JobTemplate, Workflow, Scenario, LinkType, NodeResult } from '../engine/controller.ts';

/** What a host (or every host a pattern matches) must look like for the ticket to be done. */
export type Goal =
  | { kind: 'pkg'; where: string; name: string; present?: boolean }
  | { kind: 'svc'; where: string; name: string; running?: boolean; enabled?: boolean }
  | { kind: 'file'; where: string; path: string; contains?: string; perHost?: boolean }
  | { kind: 'dir'; where: string; path: string }
  | { kind: 'user'; where: string; name: string; group?: string }
  | { kind: 'firewall'; where: string; service: string }
  | { kind: 'pinged'; where: string }
  | { kind: 'restarts'; where: string; name: string; max: number; min?: number }
  | { kind: 'group'; host: string; groups: string[] };

/** A card in the tray: one module, and the choices the player may set on it. */
export interface Card {
  module: ModuleName;
  /** Plain words on the card, e.g. "Install a package". */
  label: string;
  /** Each option and its choices. The first choice is selected when the card is placed. */
  args: Record<string, string[]>;
  name?: string[];
  become?: boolean;
  when?: string[];
  loop?: string[][];
  notify?: string[];
  /** Put it in the tray this many times at most (default: unlimited). */
  max?: number;
}

export interface PlayChoices {
  hosts: string[];
  become?: boolean;
  vars?: Record<string, string[]>;
  gatherFacts?: boolean;
  roles?: string[];
}

export interface CoachStep { text: string; target?: string; expect?: 'next' | 'add' | 'set' | 'run' | 'move' | 'assign' | 'link' | 'fix' | 'bet'; }

interface Base {
  id: string;
  world: number;
  title: string;
  /** Who sent the ticket. */
  team: string;
  /** The ticket in plain words: what they want, not how. */
  ticket: string;
  /** The idea this ticket teaches, shown after it is solved. */
  aha: string;
  /** Terms this ticket uses that must have been taught. */
  terms?: string[];
  coach?: CoachStep[];
  hints?: string[];
  /** A question asked once the run is right; it must be answered to finish (test what you saw). */
  after?: Question;
}

/** Sort hosts into groups, then ping them all. */
export interface InventoryLevel extends Base {
  kind: 'inventory';
  hosts: HostSpec[];
  groups: string[];
  goals: Goal[];
  /** The ping pattern used when the button is pressed. */
  ping: string;
  /** Patterns the player may aim the beam with; the right one hits the same hosts as `ping`. */
  aim?: string[];
  solution: Record<string, string[]>;
}

/** One task, run ad hoc against a pattern. */
export interface AdhocLevel extends Base {
  kind: 'adhoc';
  hosts: HostSpec[];
  patterns: string[];
  cards: Card[];
  goals: Goal[];
  solution: { pattern: string; task: Playbook[0]['tasks'][0] };
  /** The ticket expects a failure on the first try (a planned lesson). */
  plannedFail?: boolean;
  /** After a run that works, a power flicker restarts every host: services not enabled stop. */
  event?: 'flicker';
}

/** Build a playbook. */
export interface PlaybookLevel extends Base {
  kind: 'playbook';
  hosts: HostSpec[];
  plays: PlayChoices[];
  cards: Card[];
  handlerCards?: Card[];
  /** Tasks already in the playbook when the level opens (for "fix it" tickets). */
  start?: Playbook;
  goals: Goal[];
  solution: Playbook;
  /** Fewest tasks for three stars. */
  par: number;
  files?: Record<string, string>;
  templates?: Record<string, string>;
  groupVars?: Record<string, Record<string, string>>;
  /** group_vars the player sets: group -> variable -> choices. */
  groupVarChoices?: Record<string, Record<string, string[]>>;
  roles?: Record<string, Role>;
  /** Second run must be all green (default true). */
  idempotent?: boolean;
  /** Offer the Check (dry run) switch. */
  checkMode?: boolean;
  /** The ticket is only done when a second run changes nothing. */
  requireIdempotent?: boolean;
  /** The ticket is only done in check mode (nothing may change). */
  requireCheck?: boolean;
  event?: 'flicker';
}

/** Fill in a job template from the controller's objects, then launch it. */
export interface TemplateLevel extends Base {
  kind: 'template';
  hosts: HostSpec[];
  org: Org;
  /** Which fields the player sets, and which are fixed. */
  fields: (keyof JobTemplate)[];
  start: JobTemplate;
  goals: Goal[];
  solution: JobTemplate;
  /** Answers given in the survey at launch. */
  answers?: Record<string, string>;
}

/** Link workflow nodes and choose each link's type; it must end right in every scenario. */
export interface WorkflowLevel extends Base {
  kind: 'workflow';
  nodes: Workflow['nodes'];
  /** Links already drawn when the level opens. */
  start: Workflow['links'];
  scenarios: (Scenario & { expect: Partial<Record<string, NodeResult>>; status?: 'successful' | 'failed' })[];
  solution: Workflow['links'];
  /** Node ids whose convergence the player may switch. */
  convergible?: string[];
  solutionConvergence?: Record<string, 'any' | 'all'>;
  linkTypes?: LinkType[];
  /** [a, b]: whenever both run, a must run before b. */
  order?: [string, string][];
}

/** The prologue: log in to each host by hand and pick the right action from its menu. */
export interface ManualLevel extends Base {
  kind: 'manual';
  hosts: HostSpec[];
  /** The right action: what it is called in the menu, and the service it starts. */
  fix: { label: string; svc: string };
  /** Wrong actions in the menu. */
  decoys: string[];
  /** What every host must look like at the end (the fix applied everywhere). */
  goals: Goal[];
  /** Seconds before the ferry docks (no limit if absent). */
  seconds?: number;
  /** Too many hosts to do by hand: the clock stops after `seconds` and the level ends in a win. */
  overwhelm?: boolean;
}

/** A quick round-based challenge: pick the right answer for each request, against the clock. */
export interface DrillLevel extends Base {
  kind: 'drill';
  hosts: HostSpec[];
  seconds: number;
  rounds: { ask: string; options: string[]; answer: number; why: string; pattern?: boolean }[];
}

export type Level = InventoryLevel | AdhocLevel | PlaybookLevel | TemplateLevel | WorkflowLevel | ManualLevel | DrillLevel;

/** A short, interactive tour that teaches words before they are used. */
export interface LessonStep { term?: string; text: string; focus?: string; yaml?: string }
export interface Lesson { world: number; title: string; steps: LessonStep[]; hosts: HostSpec[] }

export interface Question { q: string; choices: string[]; answer: number; why: string; yaml?: string; term?: string }
export interface Checkpoint { world: number; questions: Question[]; /** The no-hints ticket at the end. */ final: string; pass: number }

export interface World { n: number; name: string; night: string; tagline: string; team: string; learn: string[]; canNow: string[] }
