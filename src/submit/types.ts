import { LanguageKind, LanguagePreferences } from './languages';
import { Handoff, SubmitJob } from './protocol';

export interface SubmitSettings {
  // Click the site's Submit button once everything is filled in
  autoSubmit: boolean;
  prefs: LanguagePreferences;
}

// How the content script talks to the background script (or to a test harness)
export interface Bridge {
  getJob(handoff: Handoff): Promise<SubmitJob | null>;
  // Tells CP Editor the code is being submitted. Returns false if it was already used.
  finish(handoff: Handoff): Promise<boolean>;
  // Runs pageWorld(op, payload) inside the page
  page(op: string, payload: any): Promise<any>;
}

export interface SubmitContext {
  job: SubmitJob;
  handoff: Handoff;
  kind: LanguageKind;
  // The code to submit (after markers / function-style trimming)
  source: string;
  settings: SubmitSettings;
  bridge: Bridge;
}

export interface Outcome {
  status: 'submitted' | 'filled' | 'navigating' | 'failed';
  message: string;
}

export interface LanguageStep {
  // A normal <select>
  select?: string;
  // Radio buttons; the label text next to each is matched
  radio?: string;
  // A custom dropdown: click `trigger`, then pick from the elements `options` returns
  custom?: {
    trigger: string | (() => HTMLElement | null);
    options: string | (() => Element[]);
    // Returns true if the language is already selected, to skip opening the dropdown
    alreadySelected?: (ctx: SubmitContext) => boolean;
  };
  // The site works the language out itself (for example from the file name)
  none?: boolean;
  // Runs after the language is chosen (for a second select such as CSES's version box)
  after?: (ctx: SubmitContext) => Promise<boolean>;
}

export interface EditorStep {
  // <input type="file"> to put the code into, instead of a code editor
  file?: string;
  fileName?: (ctx: SubmitContext) => string;
  prefer?: 'monaco' | 'ace' | 'cm5' | 'cm6' | 'textarea';
  scope?: string;
  alsoTextarea?: string;
  textarea?: string;
}

export interface SiteSpec {
  // Wait until an element matching this exists before starting (default: a code editor or file input)
  ready?: string;
  prepare?: (ctx: SubmitContext) => Promise<void>;
  language?: LanguageStep;
  editor?: EditorStep;
  // Selector for the submit button (default: the one Submit button next to the editor)
  submit?: string | (() => HTMLElement | null);
}

export interface SiteDefinition {
  name: string;
  // Content-script match patterns
  matches: string[];
  test(url: URL): boolean;
  // The site runs your class/function with its own main() (LeetCode-style)
  functionStyle?: boolean;
  // URL of the page with the submit form, or null if this page already has it
  submitPage?(url: URL, ctx: SubmitContext): string | null;
  spec?: SiteSpec;
  // Fully custom flow (used for sites with a JSON submit endpoint)
  run?(ctx: SubmitContext): Promise<Outcome>;
}
